"""Consolidation of desktop Work rounds (F004 design decision 6).

A ``Consolidator`` extra step, modelled on ``LinsightRoundConsolidation``. Rounds
are grouped by conversation; a conversation is consolidated once its latest
round is older than the F132 quiet period (the daily path waits for a quiet
session the same way). Its rounds go through the same content function as the
other scenes, with the deep-research instructions (question + final answer);
the rows are deleted in the transaction that applies the operations, so no
round text is kept. Memory switched off: the rounds are dropped, never
consolidated (F132 AC-41).
"""

from __future__ import annotations

from collections import OrderedDict
from dataclasses import replace
from datetime import datetime, timedelta

from loguru import logger

from bisheng.memory.domain.config import aget_memory_config
from bisheng.memory.domain.ports import SCENE_DSH_WORK
from bisheng.memory.domain.repositories import _db
from bisheng.memory.domain.repositories.dsh_round_repository import PAGE_SIZE, DshRoundRepository
from bisheng.memory.domain.repositories.setting_repository import SettingRepository
from bisheng.memory.domain.services.consolidation_content import MAX_MESSAGE_CHARS, MAX_TOTAL_CHARS
from bisheng.memory.domain.services.consolidator import LockLost
from bisheng.memory.domain.services.gate import MemoryGate


def round_messages(rows) -> list[tuple[str, str]]:
    """Question/answer pairs in order, newest rounds kept when the total is over the bound.

    Every message is cut at ``MAX_MESSAGE_CHARS`` like the daily path does, and the budget
    counts the text that is really sent (codex finding 9).
    """
    pairs, used = [], 0
    for row in reversed(rows):
        question = row.question[:MAX_MESSAGE_CHARS]
        answer = row.answer[:MAX_MESSAGE_CHARS]
        size = len(question) + len(answer)
        if pairs and used + size > MAX_TOTAL_CHARS:
            break
        answer = answer[: max(0, MAX_TOTAL_CHARS - used - len(question))]
        pairs.append((question, answer))
        used += len(question) + len(answer)
    messages = []
    for question, answer in reversed(pairs):
        messages += [("用户", question), ("系统", answer)]
    return [(role, text) for role, text in messages if text]


class DshWorkRoundConsolidation:
    """``Consolidator`` extra step: ``await step(tenant_id, user_id)``."""

    def __init__(self, service, content):
        self.service = service
        self.content = content

    async def __call__(self, tenant_id: int, user_id: int, now: datetime | None = None, keep_lock=None) -> None:
        now = now or datetime.now()
        quiet = timedelta(minutes=(await aget_memory_config()).quiet_minutes)
        rows = await DshRoundRepository.pending_for_user(tenant_id, user_id, limit=PAGE_SIZE)
        if not rows:
            return
        groups: OrderedDict[str, list] = OrderedDict()
        for row in rows:
            groups.setdefault(row.conversation_id, []).append(row)
        # A conversation's rounds can span pages: its newest round decides whether it is quiet.
        latest = await DshRoundRepository.latest_round_time(tenant_id, user_id, list(groups))
        ctx = await MemoryGate.resolve_user(tenant_id, user_id, SCENE_DSH_WORK)
        first_error: Exception | None = None
        for group in groups.values():
            newest = latest.get(group[0].conversation_id) or max(r.create_time for r in group)
            if newest > now - quiet:
                continue  # the conversation is still active
            try:
                await self._one(tenant_id, user_id, ctx, group, keep_lock)
            except LockLost:
                raise
            except Exception as exc:
                logger.opt(exception=exc).warning("memory: desktop work consolidation failed user={}", user_id)
                first_error = first_error or exc
        if first_error is not None:
            raise first_error

    async def _one(self, tenant_id, user_id, ctx, group, keep_lock=None) -> None:
        ids = [r.id for r in group]
        if ctx is None:
            # Memory off or user deleted: these rounds are never consolidated.
            await DshRoundRepository.delete_ids(tenant_id, user_id, ids)
            return
        ctx = replace(ctx, chat_id=None, turn_id=None, extra={})
        messages = round_messages(group)
        ops = await self.content.from_messages(ctx, messages) if messages else []
        if keep_lock:
            await keep_lock()
        async with _db.async_session() as s:
            # Fewer rows than read: the user cleared memory, or another run took them meanwhile.
            if (await s.exec(DshRoundRepository.delete_ids_stmt(tenant_id, user_id, ids))).rowcount != len(ids):
                await s.rollback()
                return
            new_items = await self.service.apply_operations(s, ctx, ops)
            if new_items or any(op.get("op") == "pin" for op in ops):
                await SettingRepository.bump_rev(s, ctx)
            await s.commit()
        await self.service.after_auto_commit(ctx, new_items)
