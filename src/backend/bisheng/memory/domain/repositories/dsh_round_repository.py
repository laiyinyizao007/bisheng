"""Rounds of the desktop Work mode (F004 design decisions 5 and 6).

Every query filters tenant and user explicitly; cross-tenant enumeration (due
users) runs inside the scan's ``bypass_tenant_filter()``.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timedelta

from sqlalchemy import delete, func
from sqlmodel import select

from bisheng.memory.domain.models.memory_dsh_round import MAX_ANSWER_CHARS, MAX_QUESTION_CHARS, MemoryDshRound
from bisheng.memory.domain.repositories import _db

R = MemoryDshRound
# Rounds are read and deleted page by page: one row holds up to 10 KB of text, and the
# delete statement binds one placeholder per id (SQLite 999, MySQL/DM8 65535).
PAGE_SIZE = 500


def round_key(conversation_id: str, question: str, occurrence: int = 0) -> str:
    """Identity of a round: the conversation, the question and how many user messages came before it.

    The occurrence keeps a question asked twice in one conversation apart, while a retry of
    the same round (the client re-sends the same history) keeps its identity (codex finding 6).
    """
    return hashlib.sha256(f"{conversation_id}\x00{occurrence}\x00{question}".encode("utf-8")).hexdigest()


class DshRoundRepository:

    @classmethod
    async def record(
        cls,
        tenant_id: int,
        user_id: int,
        conversation_id: str,
        question: str,
        answer: str,
        now: datetime | None = None,
        occurrence: int = 0,
    ) -> None:
        """Insert a round, or overwrite the answer of the same round (client retry, AC-13).

        A retry keeps the original ``create_time``: the conversation's age decides when it is
        consolidated, and a retry must not keep it active forever (codex finding 6).
        """
        question = question[:MAX_QUESTION_CHARS]
        answer = answer[:MAX_ANSWER_CHARS]
        key = round_key(conversation_id, question, occurrence)
        now = now or datetime.now()
        async with _db.async_session() as s:
            row = (
                await s.exec(select(R).where(R.tenant_id == tenant_id, R.user_id == user_id, R.round_key == key))
            ).first()
            if row is None:
                s.add(
                    R(
                        tenant_id=tenant_id,
                        user_id=user_id,
                        conversation_id=conversation_id,
                        round_key=key,
                        question=question,
                        answer=answer,
                        create_time=now,
                    )
                )
            else:
                row.answer = answer
                s.add(row)
            await s.commit()

    @classmethod
    async def list_due_users(cls, now: datetime, quiet: timedelta) -> list[tuple[int, int]]:
        """(tenant_id, user_id) with at least one conversation whose latest round is older than ``quiet``."""
        stmt = (
            select(R.tenant_id, R.user_id)
            .group_by(R.tenant_id, R.user_id, R.conversation_id)
            .having(func.max(R.create_time) <= now - quiet)
        )
        async with _db.async_session() as s:
            return sorted({(int(t), int(u)) for t, u in (await s.exec(stmt)).all()})

    @classmethod
    async def pending_for_user(cls, tenant_id: int, user_id: int, limit: int = PAGE_SIZE) -> list[MemoryDshRound]:
        """One page of pending rounds; the rows are deleted in the same transaction as the operations."""
        stmt = (
            select(R)
            .where(R.tenant_id == tenant_id, R.user_id == user_id)
            .order_by(R.id.asc())
            .limit(limit)
        )
        async with _db.async_session() as s:
            return list((await s.exec(stmt)).all())

    @classmethod
    async def latest_round_time(cls, tenant_id: int, user_id: int, conversation_ids: list[str]) -> dict[str, datetime]:
        """Newest round per conversation: a conversation is quiet when its latest round is old."""
        if not conversation_ids:
            return {}
        stmt = (
            select(R.conversation_id, func.max(R.create_time))
            .where(R.tenant_id == tenant_id, R.user_id == user_id, R.conversation_id.in_(conversation_ids))
            .group_by(R.conversation_id)
        )
        async with _db.async_session() as s:
            return {c: t for c, t in (await s.exec(stmt)).all() if t is not None}

    @staticmethod
    def delete_ids_stmt(tenant_id: int, user_id: int, ids: list[int]):
        return delete(R).where(R.tenant_id == tenant_id, R.user_id == user_id, R.id.in_(ids))

    @classmethod
    async def delete_ids(cls, tenant_id: int, user_id: int, ids: list[int]) -> int:
        if not ids:
            return 0
        async with _db.async_session() as s:
            n = (await s.exec(cls.delete_ids_stmt(tenant_id, user_id, ids))).rowcount
            await s.commit()
        return n

    @staticmethod
    def delete_user_stmt(tenant_id: int, user_id: int):
        return delete(R).where(R.tenant_id == tenant_id, R.user_id == user_id)

    @classmethod
    async def purge_older_than(cls, before: datetime) -> int:
        """Delete rounds older than ``before``: they hold plain question and answer text.

        Rounds waiting for consolidation are deleted by the consolidation itself; this sweep
        is the safety net for rows no consolidation will ever take (memory off, a failing
        model, auto consolidation disabled) (codex finding 7).
        """
        async with _db.async_session() as s:
            n = (await s.exec(delete(R).where(R.create_time < before))).rowcount
            await s.commit()
        return n

    @classmethod
    async def delete_user(cls, tenant_id: int, user_id: int, session=None) -> None:
        if session is not None:
            await session.exec(cls.delete_user_stmt(tenant_id, user_id))
            return
        async with _db.async_session() as s:
            await s.exec(cls.delete_user_stmt(tenant_id, user_id))
            await s.commit()
