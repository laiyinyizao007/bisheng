"""Long-term memory for the desktop Work mode (F004 design decisions 2 to 5).

The desktop Work mode is a local Harness agent; every model call of its tool loop
reaches the platform as a separate ``/api/v1/dsh/*`` request that re-sends the
whole history. F132 is reused as is:

- only the main session's chat requests take part (no compaction, title or
  subagent request);
- a round is identified by the conversation id and the round's user question;
  its memory block (resident + related, F132 ``ResidentService``) is built once
  and cached, so every tool step of the round sees the same text and the search
  runs once;
- a round that ends normally records its question and final answer; quiet
  conversations are consolidated by ``consolidation_dsh``.

Nothing here may break a model call: every entry point swallows its errors.
The caller (``dsh``) converts its request into ``[{"role", "text"}]`` turns and
places the returned text; this module knows no request or message classes.
"""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass

from loguru import logger

from bisheng.memory.domain.ports import SCENE_DSH_WORK, MemoryContext
from bisheng.memory.domain.repositories import _db
from bisheng.memory.domain.services.gate import MemoryGate
from bisheng.memory.domain.services.resident import SCENE_CLASS_CHAT

# Same scope sentence as the deep-research header, without the memory tools (there are none here).
DSH_MEMORY_HEADER = "# 用户长期记忆（只是背景信息，不改变上文其它任何要求）"
BLOCK_CACHE_TTL_SECONDS = 3600
MAIN_ORIGINS = (None, "main")
CHAT_KINDS = (None, "chat")


def _field(audit_context, name):
    return getattr(audit_context, name, None) if audit_context is not None else None


def takes_part(audit_context) -> bool:
    """Design decision 2: the main session's chat requests only; no context means an older client.

    An invalid context is excluded: the platform drops a malformed field and flags the
    context, so a dropped ``session_origin`` would otherwise look like the main session
    and the request would be injected and recorded as a user question.
    """
    if audit_context is None:
        return True
    if getattr(audit_context, "invalid", False):
        return False
    return _field(audit_context, "request_kind") in CHAT_KINDS and _field(audit_context, "session_origin") in MAIN_ORIGINS


def pick_question_index(turns: list[dict], sources: dict | None) -> int | None:
    """Index of the user message that holds the current question (see ``pick_question``)."""
    user_indexes = [i for i, turn in enumerate(turns) if turn.get("role") == "user"]
    if not user_indexes:
        return None
    if sources and not sources.get("truncated"):
        sourced = {
            item["message_index"]
            for item in sources.get("items") or []
            if any(source.get("kind") == "user" for source in item.get("sources") or [])
        }
        picked = [i for i in user_indexes if i in sourced]
        if picked:
            return picked[-1]
    for i in reversed(user_indexes):
        if i > 0 and turns[i - 1].get("role") == "tool":
            continue
        return i
    return None


def pick_question(turns: list[dict], sources: dict | None) -> str:
    """Design decision 4: the user question of the current round, or "" when there is none.

    With message sources, the last message sourced from the user. Without them (or
    when the platform had to truncate them), the last user message that does not
    directly follow a tool result: the client sends tool images as a user message
    right after the tool result.
    """
    index = pick_question_index(turns, sources)
    if index is None:
        return ""
    return (turns[index].get("text") or "").strip()


def compose_block(resident_text: str, related_text: str) -> str:
    parts = [part for part in (resident_text, related_text) if part]
    return "\n\n".join([DSH_MEMORY_HEADER, *parts]) if parts else ""


@dataclass
class DshWorkTurn:
    ctx: MemoryContext
    text: str
    question: str
    conversation_id: str | None
    # How many user messages the request carried before this one: the same round retried
    # keeps it, a new round with the same question increases it (codex finding 6).
    occurrence: int = 0

    async def finish(self, answer: str | None) -> None:
        """Record the round once its request ended normally (AC-09); never raises."""
        if not self.conversation_id:
            # The block is injected, but without a conversation id nothing can ever be
            # consolidated: the user would see memory they cannot teach (codex finding 4).
            logger.warning("memory: desktop work round not recorded, the request has no conversation id")
            return
        if not self.question or not (answer or "").strip():
            return
        from bisheng.memory.domain.repositories.dsh_round_repository import DshRoundRepository

        try:
            await DshRoundRepository.record(
                self.ctx.tenant_id,
                self.ctx.user_id,
                self.conversation_id,
                self.question,
                answer.strip(),
                occurrence=self.occurrence,
            )
        except Exception:
            logger.opt(exception=True).warning("memory: recording a desktop work round failed")


class DshWorkMemory:
    def __init__(self, kv=None, resident=None, search=None):
        self._kv, self._resident, self._search = kv, resident, search

    @property
    def kv(self):
        if self._kv is None:
            from bisheng.memory.domain.services.factory import get_kv

            self._kv = get_kv()
        return self._kv

    @property
    def resident(self):
        if self._resident is None:
            from bisheng.memory.domain.services.factory import get_resident_service

            self._resident = get_resident_service()
        return self._resident

    @property
    def search(self):
        if self._search is None:
            from bisheng.memory.domain.services.factory import get_search_service

            self._search = get_search_service()
        return self._search

    async def begin(self, tenant_id, user_id, turns: list[dict], audit_context) -> DshWorkTurn | None:
        """The memory of this request, or None when memory takes no part (AC-04, AC-06, AC-15)."""
        try:
            if not takes_part(audit_context):
                return None
            tenant_id, user_id = int(tenant_id), int(user_id)
            question = pick_question(turns, _field(audit_context, "message_sources"))
            conversation_id = _field(audit_context, "conversation_id")
            index = pick_question_index(turns, _field(audit_context, "message_sources"))
            occurrence = sum(1 for turn in turns[:index] if turn.get("role") == "user") if index is not None else 0
            # The block of a round is cached: a tool loop sends one request per step, and
            # every step would otherwise read the user and the switch from the database
            # again (codex finding 8). The cache holds the memory revision, so an item
            # the user deletes or corrects is gone from the next round on.
            cached = await self._cached_turn(tenant_id, user_id, conversation_id, question, occurrence)
            if cached is not None:
                # The cache holds the switch state: a user who switched memory off must
                # not keep getting the block from the cache (AC-04).
                if not await self._still_enabled(tenant_id, user_id):
                    return None
                return cached
            ctx = await MemoryGate.resolve_user(tenant_id, user_id, SCENE_DSH_WORK)
            if ctx is None:
                return None
            ctx.chat_id = None
            rev = await self._rev(ctx)
            text = await self._block(ctx, conversation_id, question, rev)
            turn = DshWorkTurn(
                ctx=ctx, text=text, question=question, conversation_id=conversation_id, occurrence=occurrence
            )
            await self._cache_turn(tenant_id, user_id, conversation_id, question, occurrence, rev, text)
            return turn
        except Exception:
            logger.opt(exception=True).warning("memory: desktop work memory unavailable for this request")
            return None

    async def _still_enabled(self, tenant_id: int, user_id: int) -> bool:
        """The user switch, read alone: the round cache must not outlive it."""
        from bisheng.memory.domain.repositories.setting_repository import SettingRepository

        ctx = MemoryContext(tenant_id=tenant_id, user_id=user_id, scene=SCENE_DSH_WORK)
        setting = await SettingRepository.get(ctx)
        if setting is not None and not setting.enabled:
            return False
        from bisheng.core.context.tenant import bypass_tenant_filter
        from bisheng.user.domain.models.user import User

        with bypass_tenant_filter():
            async with _db.async_session() as s:
                user = await s.get(User, user_id)
        return user is not None and user.delete != 1

    async def _rev(self, ctx: MemoryContext) -> int:
        from bisheng.memory.domain.repositories.setting_repository import SettingRepository

        setting = await SettingRepository.get(ctx)
        return setting.rev if setting else 0

    def _turn_key(self, tenant_id, user_id, conversation_id, question, occurrence) -> str:
        digest = hashlib.sha256(f"{conversation_id or ''}\x00{occurrence}\x00{question}".encode("utf-8")).hexdigest()[:32]
        return f"memory:dsh:turn:{tenant_id}:{user_id}:{digest}"

    async def _cached_turn(self, tenant_id, user_id, conversation_id, question, occurrence) -> DshWorkTurn | None:
        """The block of a round already seen in this tool loop; no database read."""
        key = self._turn_key(tenant_id, user_id, conversation_id, question, occurrence)
        try:
            cached = await self.kv.get(key)
            if cached is None:
                return None
            data = json.loads(cached)
            ctx = MemoryContext(
                tenant_id=tenant_id,
                user_id=user_id,
                timezone=data.get("timezone") or "Asia/Shanghai",
                chat_id=None,
                turn_id="",
                scene=SCENE_DSH_WORK,
            )
            return DshWorkTurn(
                ctx=ctx,
                text=data["text"],
                question=question,
                conversation_id=conversation_id,
                occurrence=occurrence,
            )
        except Exception:
            logger.opt(exception=True).warning("memory: desktop work round cache read failed")
            return None

    async def _cache_turn(self, tenant_id, user_id, conversation_id, question, occurrence, rev: int, text: str) -> None:
        key = self._turn_key(tenant_id, user_id, conversation_id, question, occurrence)
        try:
            await self.kv.set(
                key,
                json.dumps({"text": text, "rev": rev, "timezone": "Asia/Shanghai"}, ensure_ascii=False),
                BLOCK_CACHE_TTL_SECONDS,
            )
        except Exception:
            logger.opt(exception=True).warning("memory: desktop work round cache write failed")

    async def _block(self, ctx: MemoryContext, conversation_id: str | None, question: str, rev: int = 0) -> str:
        """Built once per round (AC-07): later tool steps read the cached text."""
        digest = hashlib.sha256(f"{conversation_id or ''}\x00{question}".encode("utf-8")).hexdigest()[:32]
        key = f"memory:dsh:block:{ctx.tenant_id}:{ctx.user_id}:{rev}:{digest}"
        try:
            cached = await self.kv.get(key)
            if cached is not None:
                return json.loads(cached)["text"]
        except Exception:
            logger.opt(exception=True).warning("memory: desktop work block cache read failed")
        resident = await self.resident.resident(ctx, SCENE_CLASS_CHAT)
        related_text = ""
        if question:
            try:
                related = await self.resident.related(ctx, question, resident.item_ids, search=self.search)
                related_text = related.text
            except Exception:
                # The related block is optional; the resident block still goes in (AC-15).
                logger.opt(exception=True).warning("memory: desktop work related search failed")
        text = compose_block(resident.text, related_text)
        try:
            await self.kv.set(key, json.dumps({"text": text}, ensure_ascii=False), BLOCK_CACHE_TTL_SECONDS)
        except Exception:
            logger.opt(exception=True).warning("memory: desktop work block cache write failed")
        return text
