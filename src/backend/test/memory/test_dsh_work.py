"""F004: long-term memory in the desktop "Work" mode (spec AC-01 to AC-15).

The desktop Work mode is a local Harness agent whose model calls reach the
platform through ``/api/v1/dsh/*``. F004 reuses F132 as is: the main session's
chat requests carry the resident block and the memory related to the round's
question, each finished round (question + final answer) is recorded, and the
rounds are consolidated with the deep-research rules once the conversation is
quiet. These tests cover the memory side; ``test/dsh/test_work_memory.py``
covers the request plumbing.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlmodel import select

from bisheng.memory.domain.models.memory_dsh_round import MemoryDshRound
from bisheng.memory.domain.models.memory_item import MemoryItem
from bisheng.memory.domain.models.memory_user_setting import MemoryUserSetting
from bisheng.memory.domain.ports import SCENE_DSH_WORK, SCENES
from bisheng.memory.domain.repositories import _db
from bisheng.memory.domain.repositories.dsh_round_repository import DshRoundRepository
from bisheng.memory.domain.services import metrics as m
from bisheng.memory.domain.services.consolidation_dsh import DshWorkRoundConsolidation
from bisheng.memory.domain.services.dsh_work import (
    DSH_MEMORY_HEADER,
    DshWorkMemory,
    compose_block,
    pick_question,
)
from bisheng.memory.domain.services.resident import RELATED_HEADER, RESIDENT_HEADER, ResidentService
from bisheng.memory.domain.services.search import SearchService
from bisheng.user.domain.models.user import User
from test.memory.conftest import TENANT_A, USER_1, USER_2, counter

CONV = "dsh-conv-1"
LONG_AGO = datetime.now() - timedelta(hours=10)


def _user(memory_db, user_id=USER_1, enabled=True):
    with memory_db.session() as s:
        if s.get(User, user_id) is None:
            s.add(User(user_id=user_id, user_name=f"u{user_id}", password="x"))
        if not enabled:
            s.add(MemoryUserSetting(tenant_id=TENANT_A, user_id=user_id, enabled=False))
        s.commit()


def _ctx(audit=None, **kw):
    base = {"conversation_id": CONV, "request_kind": "chat", "session_origin": "main", "message_sources": None}
    base.update(kw)
    return SimpleNamespace(**base)


@pytest.fixture
def resident(kv):
    return ResidentService(kv=kv, metrics=m.MemoryMetrics(kv))


@pytest.fixture
def search(index, details, kv):
    return SearchService(index=index, details=details, metrics=m.MemoryMetrics(kv))


@pytest.fixture
def work(kv, resident, search):
    return DshWorkMemory(kv=kv, resident=resident, search=search)


def _turns(*pairs):
    return [{"role": role, "text": text} for role, text in pairs]


# ---- scene -------------------------------------------------------------------------


def test_scene_constant_fits_columns_and_is_a_scene():
    """AC-12: the new scene is a regular scene and fits String(16) columns."""
    assert SCENE_DSH_WORK == "dsh_work"
    assert SCENE_DSH_WORK in SCENES
    assert len(SCENE_DSH_WORK) <= 16


# ---- question ----------------------------------------------------------------------


def test_question_prefers_the_last_user_sourced_message():
    """Design decision 4: with sources, the round's question is the last message sourced from the user."""
    turns = _turns(("system", "sys"), ("user", "旧问题"), ("assistant", "答"), ("user", "上下文快照"), ("user", "新问题"))
    sources = {"items": [{"message_index": 1, "sources": [{"kind": "user"}]},
                         {"message_index": 3, "sources": [{"kind": "runtime-context", "form": "snapshot"}]},
                         {"message_index": 4, "sources": [{"kind": "user"}]}], "truncated": False}
    assert pick_question(turns, sources) == "新问题"


def test_question_skips_tool_image_flush_without_sources():
    """Design decision 4 fallback: a user message right after a tool result is the tool's image flush."""
    turns = _turns(("user", "帮我整理报表"), ("assistant", ""), ("tool", "结果"), ("user", "[image]"))
    assert pick_question(turns, None) == "帮我整理报表"


def test_question_ignores_truncated_sources():
    """Codex finding 1: the platform keeps only the first 128 source items; the last user index in it is stale."""
    turns = _turns(("user", "旧问题"), ("assistant", "答"), ("user", "新问题"))
    sources = {"items": [{"message_index": 0, "sources": [{"kind": "user"}]}], "truncated": True}
    assert pick_question(turns, sources) == "新问题"


def test_question_empty_when_no_user_text():
    assert pick_question(_turns(("system", "sys")), None) == ""
    assert pick_question(_turns(("user", "   ")), None) == ""


# ---- block ---------------------------------------------------------------------------


def test_compose_block_empty_when_nothing_to_inject():
    """AC-03: no resident and no related memory -> no block at all."""
    assert compose_block("", "") == ""


def test_compose_block_has_header_and_no_tool_guide():
    text = compose_block(f"{RESIDENT_HEADER}\n- [偏好] 简洁", f"{RELATED_HEADER}\n- [经验] 先查口径")
    assert text.startswith(DSH_MEMORY_HEADER)
    assert "memory_search" not in text and "memory_write" not in text
    assert "简洁" in text and "先查口径" in text


# ---- begin: eligibility, content, cache ----------------------------------------------


async def test_ac01_main_chat_request_gets_resident_and_related(memory_db, service, work, make_ctx):
    """AC-01, AC-02: resident facts/preferences plus memory related to the round's question."""
    _user(memory_db)
    owner = make_ctx(scene=SCENE_DSH_WORK)
    await service.write(owner, "remember", content="用户偏好简洁的中文回答", type="preference")
    await service.write(owner, "remember", content="季度报表要先核对口径", type="experience")

    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "帮我做季度报表")), _ctx())

    assert turn is not None
    assert "简洁的中文回答" in turn.text
    assert "核对口径" in turn.text
    assert turn.question == "帮我做季度报表"


@pytest.mark.parametrize(
    "audit",
    [
        {"request_kind": "compaction"},
        {"request_kind": "session-title"},
        {"session_origin": "subagent", "parent_conversation_id": "p"},
    ],
)
async def test_ac06_non_main_chat_requests_get_nothing(memory_db, service, work, make_ctx, audit):
    """AC-06: compaction, title and subagent requests are neither injected nor recorded."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    assert await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx(**audit)) is None


async def test_invalid_audit_context_takes_no_part(memory_db, service, work, make_ctx):
    """Codex finding 3: a malformed request_kind/session_origin is dropped and flagged invalid; such a
    request must not be treated as the main session's chat request."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    assert await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx(request_kind="bogus", invalid=True)) is None
    # The platform drops an invalid field and flags the context invalid: the dropped
    # session_origin then looks like "main" unless the flag is checked.
    assert (
        await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx(session_origin=None, invalid=True))
        is None
    )


async def test_missing_audit_context_counts_as_main_chat(memory_db, service, work, make_ctx):
    """Older clients send no audit context: treated as the main session's chat request."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    assert await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), None) is not None


async def test_ac04_memory_off_gets_nothing(memory_db, service, work, make_ctx):
    """AC-04: the user switch off means no injection and no round."""
    _user(memory_db, enabled=False)
    assert await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx()) is None


async def test_ac04_switch_off_after_the_first_step_stops_the_block(memory_db, service, work, make_ctx):
    """The round cache must not keep injecting after the user switched memory off."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    history = _turns(("user", "问题"))
    first = await work.begin(TENANT_A, USER_1, history, _ctx())
    assert first.text

    with memory_db.session() as s:
        row = s.exec(
            select(MemoryUserSetting).where(
                MemoryUserSetting.tenant_id == TENANT_A, MemoryUserSetting.user_id == USER_1
            )
        ).first()
        if row is None:
            s.add(MemoryUserSetting(tenant_id=TENANT_A, user_id=USER_1, enabled=False))
        else:
            row.enabled = False
        s.commit()
    assert await work.begin(TENANT_A, USER_1, history, _ctx()) is None


async def test_ac03_no_memory_means_no_text(memory_db, work):
    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx())
    assert turn is not None and turn.text == ""


async def test_ac07_one_search_per_round(memory_db, service, work, make_ctx, index, kv):
    """AC-07: every tool step of a round re-sends the history; the block is built once."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="季度报表要先核对口径", type="experience")
    history = _turns(("user", "帮我做季度报表"))

    first = await work.begin(TENANT_A, USER_1, history, _ctx())
    searches = len(index.filters)
    injected = await counter(kv, TENANT_A, m.INJECTED)
    step = await work.begin(TENANT_A, USER_1, history + _turns(("assistant", ""), ("tool", "r")), _ctx())

    assert step.text == first.text
    assert len(index.filters) == searches
    assert await counter(kv, TENANT_A, m.INJECTED) == injected

    await work.begin(TENANT_A, USER_1, history + _turns(("assistant", "好"), ("user", "再做年报")), _ctx())
    assert len(index.filters) > searches  # a new question is a new round


async def test_ac07_repeat_step_does_not_query_the_database_again(memory_db, service, work, make_ctx, monkeypatch):
    """Codex finding 8: every tool step must not re-read the user and the switch."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    history = _turns(("user", "帮我做季度报表"))
    await work.begin(TENANT_A, USER_1, history, _ctx())

    calls = []
    from bisheng.memory.domain.services.gate import MemoryGate

    original = MemoryGate.resolve_user

    async def counted(*args, **kwargs):
        calls.append(args)
        return await original(*args, **kwargs)

    monkeypatch.setattr(MemoryGate, "resolve_user", counted)
    await work.begin(TENANT_A, USER_1, history + _turns(("assistant", ""), ("tool", "r")), _ctx())
    assert calls == []


async def test_ac15_related_search_failure_keeps_resident(memory_db, service, work, make_ctx, index):
    """AC-15: a failing search leaves the related block out, the resident block stays."""
    _user(memory_db)
    await service.write(make_ctx(), "remember", content="用户偏好简洁", type="preference")
    index.keyword_down = index.vector_down = True
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx())
    assert "用户偏好简洁" in turn.text


async def test_ac15_begin_never_raises(memory_db, work, monkeypatch):
    async def boom(*a, **k):
        raise RuntimeError("db down")

    monkeypatch.setattr("bisheng.memory.domain.services.dsh_work.MemoryGate.resolve_user", boom)
    assert await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx()) is None


# ---- rounds ------------------------------------------------------------------------


async def _rounds(**where):
    async with _db.async_session() as s:
        rows = (await s.exec(select(MemoryDshRound).order_by(MemoryDshRound.id))).all()
    return [r for r in rows if all(getattr(r, k) == v for k, v in where.items())]


async def test_ac09_finished_round_is_recorded(memory_db, work):
    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "帮我做季度报表")), _ctx())
    await turn.finish("已完成，按口径 A 汇总")
    [row] = await _rounds()
    assert (row.tenant_id, row.user_id, row.conversation_id) == (TENANT_A, USER_1, CONV)
    assert (row.question, row.answer) == ("帮我做季度报表", "已完成，按口径 A 汇总")


async def test_ac13_replayed_round_is_not_duplicated(memory_db, work):
    _user(memory_db)
    for answer in ("第一次回答", "重试后的回答"):
        turn = await work.begin(TENANT_A, USER_1, _turns(("user", "同一个问题")), _ctx())
        await turn.finish(answer)
    [row] = await _rounds()
    assert row.answer == "重试后的回答"


async def test_ac13_retry_keeps_the_original_time(memory_db, work):
    """Codex finding 6: a retry that refreshes create_time keeps the conversation active forever."""
    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "同一个问题")), _ctx())
    await turn.finish("回答")
    [first] = await _rounds()
    created = first.create_time

    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "同一个问题")), _ctx())
    await turn.finish("重试后的回答")
    [second] = await _rounds()
    assert second.create_time == created


async def test_same_question_twice_keeps_both_rounds(memory_db, work):
    """Codex finding 6: the same question asked twice in one conversation must not overwrite the first round.

    The client re-sends the whole history, so the second ask carries the first round's answer.
    """
    _user(memory_db)
    history = _turns(("user", "同一个问题"))
    turn = await work.begin(TENANT_A, USER_1, history, _ctx())
    await turn.finish("第一次回答")
    turn = await work.begin(TENANT_A, USER_1, history + _turns(("assistant", "第一次回答"), ("user", "同一个问题")), _ctx())
    await turn.finish("第二次回答")
    rows = await _rounds()
    assert len(rows) == 2
    assert sorted(r.answer for r in rows) == ["第一次回答", "第二次回答"]


async def test_missing_conversation_id_is_logged(memory_db, work):
    """Codex finding 4: without a conversation id nothing is ever consolidated; the case is silent today."""
    from loguru import logger

    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx(conversation_id=None))
    messages = []
    handler_id = logger.add(lambda message: messages.append(str(message)))
    try:
        await turn.finish("答")
    finally:
        logger.remove(handler_id)
    assert any("conversation" in message.lower() for message in messages)


async def test_no_round_without_conversation_or_question(memory_db, work):
    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "问题")), _ctx(conversation_id=None))
    await turn.finish("答")
    turn = await work.begin(TENANT_A, USER_1, _turns(("system", "s")), _ctx())
    await turn.finish("答")
    assert await _rounds() == []


async def test_round_text_is_bounded(memory_db, work):
    _user(memory_db)
    turn = await work.begin(TENANT_A, USER_1, _turns(("user", "问" * 5000)), _ctx())
    await turn.finish("答" * 20000)
    [row] = await _rounds()
    assert len(row.question) <= 2000 and len(row.answer) <= 8000


# ---- consolidation ---------------------------------------------------------------------


class FakeContent:
    def __init__(self):
        self.seen = []
        self.ctxs = []

    async def from_messages(self, ctx, messages):
        self.ctxs.append(ctx)
        self.seen.append(list(messages))
        return [{"op": "add", "content": f"用户做过：{messages[0][1]}", "type": "experience"}]


async def _add_round(conversation_id=CONV, question="问题", answer="回答", created=LONG_AGO, user_id=USER_1):
    await DshRoundRepository.record(TENANT_A, user_id, conversation_id, question, answer, now=created)


async def _items():
    async with _db.async_session() as s:
        return list((await s.exec(select(MemoryItem))).all())


async def test_ac10_long_answers_are_cut_like_the_daily_path(memory_db, service):
    """Codex finding 9: every message is cut at MAX_MESSAGE_CHARS, and the budget counts what is sent."""
    from bisheng.memory.domain.services.consolidation_content import MAX_MESSAGE_CHARS
    from bisheng.memory.domain.services.consolidation_dsh import round_messages

    rows = [SimpleNamespace(question="问" * 100, answer="答" * 5000, create_time=LONG_AGO)]
    messages = round_messages(rows)
    assert all(len(text) <= MAX_MESSAGE_CHARS for _, text in messages)


async def test_ac11_quiet_conversation_is_consolidated_and_rounds_removed(memory_db, service):
    """AC-10, AC-11, AC-12: a quiet conversation's rounds become items; rounds are gone afterwards."""
    _user(memory_db)
    await _add_round(question="做季度报表", answer="按口径 A")
    await _add_round(question="再做年报", answer="按口径 B")
    content = FakeContent()

    await DshWorkRoundConsolidation(service=service, content=content)(TENANT_A, USER_1)

    assert content.seen == [[("用户", "做季度报表"), ("系统", "按口径 A"), ("用户", "再做年报"), ("系统", "按口径 B")]]
    assert content.ctxs[0].scene == SCENE_DSH_WORK and not content.ctxs[0].chat_id
    [item] = await _items()
    assert item.source_scene == SCENE_DSH_WORK and item.source_chat_id is None
    assert await _rounds() == []


async def test_ac11_pending_rounds_are_read_in_pages(memory_db, service):
    """Codex finding 2: a long conversation must not load every pending round at once."""
    from bisheng.memory.domain.repositories.dsh_round_repository import DshRoundRepository

    seen = []
    original = DshRoundRepository.pending_for_user

    async def spy(tenant_id, user_id, limit=None):
        rows = await original(tenant_id, user_id, limit=limit)
        seen.append(len(rows))
        return rows

    for i in range(5):
        await _add_round(question=f"问题{i}")
    DshRoundRepository.pending_for_user = spy
    try:
        await DshWorkRoundConsolidation(service=service, content=FakeContent())(TENANT_A, USER_1)
    finally:
        DshRoundRepository.pending_for_user = original
    assert seen and max(seen) <= 500  # never more than one page at a time


async def test_ac11_active_conversation_waits(memory_db, service):
    _user(memory_db)
    await _add_round(question="旧", created=LONG_AGO)
    await _add_round(question="新", created=datetime.now())
    content = FakeContent()
    await DshWorkRoundConsolidation(service=service, content=content)(TENANT_A, USER_1)
    assert content.seen == [] and len(await _rounds()) == 2


async def test_ac04_memory_off_drops_rounds_without_items(memory_db, service):
    _user(memory_db, enabled=False)
    await _add_round()
    content = FakeContent()
    await DshWorkRoundConsolidation(service=service, content=content)(TENANT_A, USER_1)
    assert content.seen == [] and await _items() == [] and await _rounds() == []


async def test_results_dropped_when_rounds_vanish_meanwhile(memory_db, service):
    """AC-14: rounds deleted while the model was answering (memory cleared) -> nothing written."""
    _user(memory_db)
    await _add_round()

    class ClearingContent(FakeContent):
        async def from_messages(self, ctx, messages):
            await DshRoundRepository.delete_user(TENANT_A, USER_1)
            return await super().from_messages(ctx, messages)

    await DshWorkRoundConsolidation(service=service, content=ClearingContent())(TENANT_A, USER_1)
    assert await _items() == []


async def test_rounds_older_than_the_retention_are_purged(memory_db):
    """Codex finding 7: the round rows hold plain question and answer text and need a retention rule."""
    from bisheng.memory.domain.repositories.dsh_round_repository import DshRoundRepository

    _user(memory_db)
    await _add_round(question="旧的一轮", created=datetime.now() - timedelta(days=30))
    await _add_round(question="新的一轮", created=datetime.now())
    removed = await DshRoundRepository.purge_older_than(datetime.now() - timedelta(days=7))
    assert removed == 1
    assert [r.question for r in await _rounds()] == ["新的一轮"]


async def test_ac14_clear_deletes_rounds(memory_db, service, make_ctx):
    _user(memory_db)
    await _add_round()
    await _add_round(user_id=USER_2)
    await service.clear(make_ctx())
    assert [r.user_id for r in await _rounds()] == [USER_2]


async def test_quiet_conversations_make_their_user_due(memory_db):
    from bisheng.memory.domain.services.activity import MemoryActivity

    _user(memory_db)
    await _add_round(conversation_id="quiet", created=LONG_AGO)
    await _add_round(conversation_id="busy", created=datetime.now(), user_id=USER_2)
    due = await MemoryActivity.due_users(datetime.now(), timedelta(hours=8), timedelta(minutes=10))
    assert (TENANT_A, USER_1) in due and (TENANT_A, USER_2) not in due


def test_consolidator_runs_the_desktop_step(monkeypatch, kv):
    from bisheng.memory.domain.services import factory

    for name in ("get_memory_llm", "get_memory_service", "get_metrics"):
        monkeypatch.setattr(factory, name, lambda: SimpleNamespace())
    monkeypatch.setattr(factory, "get_kv", lambda: kv)
    factory.reset()
    try:
        names = {type(step).__name__ for step in factory.get_consolidator().extra_steps}
    finally:
        factory.reset()
    assert "DshWorkRoundConsolidation" in names


async def test_dsh_work_uses_its_own_consolidation_rules(memory_db, llm, make_ctx):
    """Codex finding 5: the desktop Work scene is not a deep-research task; it gets its own instructions."""
    from bisheng.memory.domain.services.consolidation_content import ConsolidationContent
    from bisheng.memory.domain.services.consolidation_prompt import DSH_WORK_INSTRUCTIONS, LINSIGHT_INSTRUCTIONS

    await ConsolidationContent(llm).from_messages(make_ctx(scene=SCENE_DSH_WORK), [("用户", "q"), ("系统", "a")])
    assert DSH_WORK_INSTRUCTIONS.strip()[:40] in llm.prompts[0]
    assert LINSIGHT_INSTRUCTIONS.strip()[:40] not in llm.prompts[0]


async def test_chat_scene_keeps_the_chat_instructions(memory_db, llm, make_ctx):
    from bisheng.memory.domain.services.consolidation_content import ConsolidationContent
    from bisheng.memory.domain.services.consolidation_prompt import CHAT_INSTRUCTIONS

    await ConsolidationContent(llm).from_messages(make_ctx(scene="daily"), [("用户", "q"), ("系统", "a")])
    assert CHAT_INSTRUCTIONS.strip()[:40] in llm.prompts[0]
