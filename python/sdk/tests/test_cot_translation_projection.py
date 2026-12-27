"""Raw Session event projection paired with owning runtime and recorded-session tests."""
from __future__ import annotations

import json
import sys
from pathlib import Path
import pytest

from deepseek_harness import DeepSeekHarness


EXPECTED = Path(__file__).parent / "expected"


@pytest.mark.parametrize("fixture", [
    "cot-translation-projection.json", "team-mode-projection.json", "input-prediction-projection.json",
    "memory-extraction-projection.json", "target-admission-projection.json", "session-environment-projection.json",
    "queue-resume-projection.json", "compaction-effort-projection.json",
])
def test_session_records_retain_raw_events_and_original_main_response(tmp_path: Path, fixture: str) -> None:
    expected = json.loads((EXPECTED / fixture).read_text(encoding="utf-8"))
    event_types = {event["type"] for event in expected["auditEvents"]}
    script = tmp_path / "audit_runtime.py"
    script.write_text(
        """
import json
import os
import sys

def notify(method, params):
    print(json.dumps({"jsonrpc": "2.0", "method": method, "params": params}), flush=True)

for line in sys.stdin:
    message = json.loads(line)
    if message["method"] == "initialize":
        result = {"serverInfo": {"name": "audit-fixture"}}
    elif message["method"] == "session/query":
        session_id = message["params"]["sessionId"]
        notify("session.event", {"sessionId": session_id, "event": {
            "type": "agent/inbox/spliced", "seq": 0, "time": 0,
            "data": {"target": "next-turn", "start": 0, "inserted": [{"id": "fake-user-0"}]}}})
        notify("session.status", {"sessionId": session_id, "status": "running"})
        print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": {"kind": "prompt", "messageId": "fake-user-0"}}), flush=True)
        notify("session.event", {"sessionId": session_id, "event": {"type": "turn/start", "seq": 1, "time": 0, "data": {"turn": 0}}})
        events = json.loads(os.environ["AUDIT_EVENTS"])
        before = [event for event in events if event["type"] in ("environment/change", "user/message")]
        for event in before:
            notify("session.event", {"sessionId": session_id, "event": event})
        notify("session.event", {"sessionId": session_id, "event": {"type": "assistant/message", "seq": 2 + len(before), "time": 0,
            "data": {"message": {"role": "assistant", "content": [{"type": "text", "text": os.environ["MAIN_RESPONSE"]}]}}}})
        for event in events[len(before):]:
            notify("session.event", {"sessionId": session_id, "event": event})
        notify("session.event", {"sessionId": session_id, "event": {"type": "turn/end", "seq": 3 + len(events), "time": 0,
            "data": {"turn": 0, "reason": {"kind": "completed"}}}})
        notify("session.status", {"sessionId": session_id, "status": "idle"})
        continue
    elif message["method"] == "shutdown":
        print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": {}}), flush=True)
        break
    else:
        raise RuntimeError("Unexpected protocol method")
    print(json.dumps({"jsonrpc": "2.0", "id": message["id"], "result": result}), flush=True)
""".strip(), encoding="utf-8",
    )
    with DeepSeekHarness(
        _launch_args=(sys.executable, str(script)), cwd=str(tmp_path),
        env={"MAIN_RESPONSE": expected["finalResponse"], "AUDIT_EVENTS": json.dumps(expected["auditEvents"])},
    ) as harness:
        result = harness.run([{"type": "text", "text": "Keep the original response."}], session_id="sdk-audit")
    audit_notifications = [notification for notification in result.notifications
                           if notification.method == "session.event"
                           and notification.payload["event"]["type"] in event_types]
    assert all(notification.payload["sessionId"] == result.session_id for notification in audit_notifications)
    projection = {
        "finalResponse": result.final_response,
        "auditEvents": [event for event in result.events if event["type"] in event_types],
        "auditNotifications": [{"method": notification.method, "event": notification.payload["event"]}
                               for notification in audit_notifications],
        "assistantTexts": [block["text"] for event in result.events if event["type"] == "assistant/message"
                           for block in event["data"]["message"]["content"] if block["type"] == "text"],
    }
    assert projection == expected
    if "user/message" in event_types:
        resumed, = projection["auditEvents"]
        enqueued = [item["id"] for event in result.events if event["type"] == "agent/inbox/spliced"
                    for item in event["data"]["inserted"]]
        assert enqueued == [resumed["data"]["id"]]
        assert resumed["surfaceOp"] == "append"
        return
    assert len(projection["auditEvents"]) == (1 if "environment/change" in event_types else 2)
    if "compaction/summary" in event_types:
        earlier, later = projection["auditEvents"]
        assert "reasoningEffort" not in earlier["data"]
        assert later["data"]["reasoningEffort"] == "max"
    for event in projection["auditEvents"]:
        assert "surfaceOp" not in event
        assert "sourceEventSeqs" not in event
