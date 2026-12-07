"""memory_dsh_round: finished rounds of the desktop Work mode, waiting for consolidation (F004).

The desktop Work mode has no ``MessageSession`` / ``ChatMessage`` rows: its model
calls reach the platform through ``/api/v1/dsh/*`` with a client conversation id.
Each finished main-session round keeps its question and final answer here until
the conversation is quiet; consolidation deletes the rows in the same
transaction that applies the resulting operations, so no plain text is retained.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

from sqlalchemy import Column, DateTime, Index, Integer, String, Text, text
from sqlmodel import Field

from bisheng.common.models.base import SQLModelSerializable

MAX_QUESTION_CHARS = 2000
MAX_ANSWER_CHARS = 8000


class MemoryDshRound(SQLModelSerializable, table=True):
    __tablename__ = "memory_dsh_round"
    __table_args__ = (
        Index("idx_memory_dsh_round_user", "tenant_id", "user_id"),
        Index("idx_memory_dsh_round_key", "tenant_id", "user_id", "round_key"),
    )

    id: Optional[int] = Field(default=None, primary_key=True)
    tenant_id: int = Field(sa_column=Column(Integer, nullable=False))
    user_id: int = Field(sa_column=Column(Integer, nullable=False))
    conversation_id: str = Field(sa_column=Column(String(256), nullable=False))
    # sha256 of conversation id + question: a retried round overwrites its row (AC-13).
    round_key: str = Field(sa_column=Column(String(64), nullable=False))
    question: str = Field(sa_column=Column(Text, nullable=False))
    answer: str = Field(sa_column=Column(Text, nullable=False))
    create_time: Optional[datetime] = Field(
        default=None, sa_column=Column(DateTime, nullable=False, server_default=text("CURRENT_TIMESTAMP"))
    )
