"""F004: request plumbing of the desktop Work memory (spec AC-01, AC-04, AC-06 to AC-09, AC-15).

The memory itself is tested in ``test/memory/test_dsh_work.py``; here a fake
memory stands in, and the tests check where the block goes (appended to the
first system message of what is sent upstream, never into the audited request),
which rounds are recorded and that memory failures never fail a model call.
"""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from types import SimpleNamespace

import pytest
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, SystemMessage

from bisheng.dsh.domain.schemas.chat import ChatCapabilities, DshChatRequest
from bisheng.dsh.domain.schemas.responses import DshResponsesRequest
from bisheng.dsh.domain.services.access import DshPrincipal
from bisheng.dsh.domain.services.model import DshModelService
from bisheng.dsh.domain.services.work_memory import inject, request_turns, responses_answer


def principal():
    return DshPrincipal(tenant_id="2", user_id="20", session_id="session")


def chat(messages, stream=False):
    return DshChatRequest(model="bisheng:42", messages=messages, stream=stream)


# ---- turns ---------------------------------------------------------------------------


def test_chat_turns_keep_roles_and_text():
    request = chat(
        [
            {"role": "system", "content": "sys"},
            {"role": "user", "content": [{"type": "text", "text": "看图"}, {"type": "image_url", "image_url": {"url": "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg=="}}]},
            {"role": "assistant", "content": None, "tool_calls": [{"id": "c1", "type": "function", "function": {"name": "f", "arguments": "{}"}}]},
            {"role": "tool", "content": "r", "tool_call_id": "c1"},
        ]
    )
    assert request_turns(request) == [
        {"role": "system", "text": "sys"},
        {"role": "user", "text": "看图"},
        {"role": "assistant", "text": ""},
        {"role": "tool", "text": "r"},
    ]


def test_responses_turns_map_calls_to_assistant_and_tool():
    request = DshResponsesRequest(
        model="bisheng:42",
        input=[
            {"type": "message", "role": "developer", "content": "sys"},
            {"type": "message", "role": "user", "content": [{"type": "input_text", "text": "问题"}]},
            {"type": "function_call", "call_id": "c1", "name": "f", "arguments": "{}"},
            {"type": "function_call_output", "call_id": "c1", "output": "r"},
        ],
    )
    assert [t["role"] for t in request_turns(request)] == ["developer", "user", "assistant", "tool"]
    assert request_turns(request)[1]["text"] == "问题"


# ---- inject --------------------------------------------------------------------------


def test_chat_block_appended_to_first_system_message():
    """Design decision 1: one system message stays one; the client prompt prefix is unchanged."""
    execution = SimpleNamespace(messages=[SystemMessage(content="客户端提示词"), HumanMessage(content="hi")])
    inject(execution, "MEM", native=False)
    assert isinstance(execution.messages[0], SystemMessage)
    assert execution.messages[0].content == "客户端提示词\n\nMEM"
    assert len(execution.messages) == 2


def test_chat_block_inserted_when_no_system_message():
    execution = SimpleNamespace(messages=[HumanMessage(content="hi")])
    inject(execution, "MEM", native=False)
    assert isinstance(execution.messages[0], SystemMessage) and execution.messages[0].content == "MEM"


def test_responses_block_appended_or_inserted():
    execution = SimpleNamespace(parameters={"input": [{"type": "message", "role": "developer", "content": "sys"}]})
    inject(execution, "MEM", native=True)
    assert execution.parameters["input"] == [{"type": "message", "role": "developer", "content": "sys\n\nMEM"}]

    parts = [{"type": "input_text", "text": "sys"}]
    execution = SimpleNamespace(parameters={"input": [{"type": "message", "role": "system", "content": parts}]})
    inject(execution, "MEM", native=True)
    assert execution.parameters["input"][0]["content"][-1] == {"type": "input_text", "text": "MEM"}
    assert parts == [{"type": "input_text", "text": "sys"}]  # the request's own data is not mutated

    execution = SimpleNamespace(parameters={"input": [{"type": "message", "role": "user", "content": "hi"}]})
    inject(execution, "MEM", native=True)
    assert execution.parameters["input"][0] == {"type": "message", "role": "system", "content": "MEM"}


def test_empty_block_changes_nothing():
    messages = [HumanMessage(content="hi")]
    execution = SimpleNamespace(messages=messages)
    inject(execution, "", native=False)
    assert execution.messages is messages


# ---- answers -------------------------------------------------------------------------


def test_responses_answer_only_for_completed_text():
    message = {"type": "message", "role": "assistant", "content": [{"type": "output_text", "text": "完成"}]}
    assert responses_answer({"status": "completed", "output": [message]}) == "完成"
    call = {"type": "function_call", "call_id": "c", "name": "f", "arguments": "{}"}
    assert responses_answer({"status": "completed", "output": [message, call]}) is None
    assert responses_answer({"status": "incomplete", "output": [message]}) is None


# ---- service integration -----------------------------------------------------------------


class FakeTurn:
    def __init__(self, text):
        self.text = text
        self.answers = []

    async def finish(self, answer):
        self.answers.append(answer)


class FakeMemory:
    def __init__(self, text="MEM", fail=False):
        self.turn = FakeTurn(text)
        self.fail = fail
        self.calls = []

    async def begin(self, tenant_id, user_id, turns, audit_context):
        self.calls.append((tenant_id, user_id, turns, audit_context))
        if self.fail:
            raise RuntimeError("memory down")
        return self.turn


class LLM:
    def __init__(self, finish="stop"):
        self.seen = []
        self.finish = finish

    async def ainvoke(self, messages, **kwargs):
        self.seen.append(messages)
        return AIMessage(content="ok", response_metadata={"finish_reason": "stop"})

    async def astream(self, messages, **kwargs):
        self.seen.append(messages)
        yield AIMessageChunk(content="first ")
        if self.finish == "tool_calls":
            yield AIMessageChunk(
                content="",
                tool_call_chunks=[{"index": 0, "id": "c1", "name": "f", "args": "{}"}],
                response_metadata={"finish_reason": "tool_calls"},
            )
        else:
            yield AIMessageChunk(content="last", response_metadata={"finish_reason": "stop"})


def service(llm, memory):
    model = SimpleNamespace(id=42, name="m", model_name="p", create_time=datetime(2026, 9, 9), config={})

    async def load_model(model_id):
        return model, SimpleNamespace(name="OpenAI", type="openai")

    async def visible(user_id):
        return [42]

    return DshModelService(
        policy_reader=None,
        visible_models_reader=visible,
        model_loader=load_model,
        llm_builder=lambda *args: llm,
        capabilities_for=lambda *args: ChatCapabilities(),
        usage=None,
        now=lambda: datetime(2026, 9, 9, tzinfo=UTC),
        billing_enabled=False,
        work_memory=memory,
    )


async def _drain(stream):
    frames = [frame async for frame in stream]
    await stream.aclose()
    await asyncio.sleep(0)  # let the background round write run
    return frames


async def test_ac01_ac08_upstream_gets_block_audit_input_does_not():
    llm, memory = LLM(), FakeMemory()
    captured = {}
    svc = service(llm, memory)

    async def audit_factory(principal, request, request_id, started, model, server, audit_context):
        captured["request"] = request
        return None

    svc.audit_factory = audit_factory
    request = chat([{"role": "system", "content": "sys"}, {"role": "user", "content": "问题"}])

    result = await svc.complete(principal(), request, audit_context=SimpleNamespace(request_kind="chat"))
    await asyncio.sleep(0)

    assert llm.seen[0][0].content == "sys\n\nMEM"
    assert captured["request"].messages[0].content == "sys"  # the audited request is untouched
    assert memory.calls[0][:2] == ("2", "20")
    assert memory.calls[0][2][1] == {"role": "user", "text": "问题"}
    assert result["choices"][0]["message"]["content"] == "ok"
    assert memory.turn.answers == ["ok"]


async def test_ac09_stream_ending_with_stop_records_the_round():
    llm, memory = LLM(), FakeMemory()
    stream = await service(llm, memory).complete(principal(), chat([{"role": "user", "content": "问题"}], stream=True))
    await _drain(stream)
    assert memory.turn.answers == ["first last"]


async def test_ac09_stream_ending_with_tool_calls_records_nothing():
    llm, memory = LLM(finish="tool_calls"), FakeMemory()
    request = DshChatRequest(
        model="bisheng:42",
        messages=[{"role": "user", "content": "问题"}],
        stream=True,
        tools=[{"type": "function", "function": {"name": "f", "parameters": {"type": "object"}}}],
    )

    class ToolLLM(LLM):
        def bind_tools(self, *args, **kwargs):
            return self

    llm = ToolLLM(finish="tool_calls")
    stream = await service(llm, memory).complete(principal(), request)
    await _drain(stream)
    assert memory.turn.answers == []


async def test_ac04_no_turn_means_unchanged_request():
    llm, memory = LLM(), FakeMemory()
    memory.turn = None

    class NoMemory(FakeMemory):
        async def begin(self, *args):
            return None

    await service(llm, NoMemory()).complete(principal(), chat([{"role": "user", "content": "问题"}]))
    assert [type(m) for m in llm.seen[0]] == [HumanMessage]


async def test_ac15_memory_failure_never_fails_the_call():
    llm = LLM()
    result = await service(llm, FakeMemory(fail=True)).complete(principal(), chat([{"role": "user", "content": "问题"}]))
    assert result["choices"][0]["message"]["content"] == "ok"
    assert [type(m) for m in llm.seen[0]] == [HumanMessage]


async def test_without_work_memory_the_service_is_unchanged():
    llm = LLM()
    await service(llm, None).complete(principal(), chat([{"role": "user", "content": "问题"}]))
    assert [type(m) for m in llm.seen[0]] == [HumanMessage]
