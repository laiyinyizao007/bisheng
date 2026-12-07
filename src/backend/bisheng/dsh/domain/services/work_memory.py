"""Request plumbing of the desktop Work memory (F004 design decisions 1, 4 and 5).

``bisheng.memory.domain.services.dsh_work`` decides what memory a request gets;
this module converts DSH requests into ``[{"role", "text"}]`` turns, places the
block in what is sent upstream and reads the final answer of a finished round.

The block only changes the prepared execution (``execution.messages`` for Chat,
``execution.parameters["input"]`` for Responses): the audited request and the
``message_sources`` indexes validated against it stay as the client sent them.
It is appended to the first system message, because some private-deployment
chat templates accept a single leading system message only; without one, a
system message is inserted first.
"""

from __future__ import annotations

import asyncio
import copy

from langchain_core.messages import SystemMessage
from loguru import logger

from bisheng.dsh.domain.schemas.responses import DshResponsesRequest

_background: set[asyncio.Task] = set()


def _text(content) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(
            getattr(part, "text", None) or (part.get("text") if isinstance(part, dict) else None) or ""
            for part in content
            if (getattr(part, "type", None) or (part.get("type") if isinstance(part, dict) else None))
            in {"text", "input_text", "output_text"}
        )
    return ""


def request_turns(request) -> list[dict]:
    if isinstance(request, DshResponsesRequest):
        turns = []
        for item in request.input:
            if item.type == "message":
                turns.append({"role": item.role, "text": _text(item.content)})
            elif item.type == "function_call":
                turns.append({"role": "assistant", "text": ""})
            elif item.type == "function_call_output":
                turns.append({"role": "tool", "text": _text(item.output)})
            else:
                turns.append({"role": item.type, "text": ""})
        return turns
    return [{"role": message.role, "text": _text(message.content)} for message in request.messages]


def inject(execution, text: str, *, native: bool) -> None:
    if not text:
        return
    if native:
        items = list(execution.parameters.get("input") or [])
        for index, item in enumerate(items):
            if isinstance(item, dict) and item.get("type", "message") == "message" and item.get("role") in {"system", "developer"}:
                merged = dict(item)
                if isinstance(item.get("content"), list):
                    merged["content"] = [*copy.deepcopy(item["content"]), {"type": "input_text", "text": text}]
                else:
                    merged["content"] = f"{item.get('content') or ''}\n\n{text}"
                items[index] = merged
                break
        else:
            items.insert(0, {"type": "message", "role": "system", "content": text})
        execution.parameters["input"] = items
        return
    messages = list(execution.messages)
    for index, message in enumerate(messages):
        if isinstance(message, SystemMessage):
            content = message.content
            if isinstance(content, list):
                content = [*content, {"type": "text", "text": text}]
            else:
                content = f"{content}\n\n{text}"
            messages[index] = SystemMessage(content=content, additional_kwargs=dict(message.additional_kwargs))
            break
    else:
        messages.insert(0, SystemMessage(content=text))
    execution.messages = messages


def responses_answer(response: dict) -> str | None:
    """Final text of a completed Responses turn; None when it ended with a function call."""
    if not isinstance(response, dict) or response.get("status") != "completed":
        return None
    output = response.get("output") or []
    if any(isinstance(item, dict) and item.get("type") == "function_call" for item in output):
        return None
    return "".join(
        _text(item.get("content")) for item in output if isinstance(item, dict) and item.get("type") == "message"
    )


async def begin(work_memory, principal, request, audit_context, execution, native: bool):
    """Memory of this request placed into ``execution``; None when it takes no part. Never raises."""
    if work_memory is None:
        return None
    try:
        turn = await work_memory.begin(principal.tenant_id, principal.user_id, request_turns(request), audit_context)
        if turn is not None:
            inject(execution, turn.text, native=native)
        return turn
    except Exception:
        logger.opt(exception=True).warning("DSH work memory skipped for this request")
        return None


def finish(turn, answer: str | None) -> None:
    """Record the finished round in the background; the response never waits for it."""
    if turn is None or not answer:
        return
    try:
        task = asyncio.get_running_loop().create_task(turn.finish(answer))
    except Exception:
        logger.opt(exception=True).warning("DSH work memory round not recorded")
        return
    _background.add(task)
    task.add_done_callback(_background.discard)
