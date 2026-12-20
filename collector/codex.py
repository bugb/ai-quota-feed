"""Read the codex quota with the `account/rateLimits/read` call of `codex app-server`."""
import json
import os
import select
import shutil
import subprocess
import time

WINDOWS = {300: "5h", 10080: "week"}


def binary():
    return os.environ.get("CODEX_BIN") or shutil.which("codex") or os.path.expanduser("~/.local/bin/codex")


def parse(result):
    limits = result["rateLimits"]
    rows = []
    for key in ("primary", "secondary"):
        bucket = limits.get(key)
        if not bucket:
            continue
        window = WINDOWS.get(bucket.get("windowDurationMins"))
        if window is None:
            continue
        resets = bucket.get("resetsAt")
        rows.append({
            "tool": "codex",
            "group": "",
            "window": window,
            "left": max(0, min(100, round(100 - bucket["usedPercent"]))),
            "resets": resets * 1000 if resets else None,
        })
    if not rows:
        raise RuntimeError("no quota rows")
    return rows


def _messages(stream, deadline):
    """Yield JSON lines from a binary pipe until the deadline or the end."""
    buffer = b""
    while (wait := deadline - time.monotonic()) > 0:
        if not select.select([stream], [], [], wait)[0]:
            break
        chunk = os.read(stream.fileno(), 65536)
        if not chunk:
            raise RuntimeError("app-server stopped (is codex logged in?)")
        *lines, buffer = (buffer + chunk).split(b"\n")
        for line in lines:
            yield json.loads(line)
    raise TimeoutError("app-server did not answer")


def read(timeout=60):
    proc = subprocess.Popen(
        [binary(), "app-server"], stdin=subprocess.PIPE,
        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
    )
    try:
        messages = _messages(proc.stdout, time.monotonic() + timeout)

        def send(message):
            proc.stdin.write(json.dumps(message).encode() + b"\n")
            proc.stdin.flush()

        def answer(request_id):
            for message in messages:
                if message.get("id") == request_id and "method" not in message:
                    if "error" in message:
                        raise RuntimeError("app-server returned an error (is codex logged in?)")
                    return message["result"]

        send({"id": 1, "method": "initialize",
              "params": {"clientInfo": {"name": "ai-quota-feed", "version": "1"}}})
        answer(1)
        send({"method": "initialized"})
        send({"id": 2, "method": "account/rateLimits/read"})
        return parse(answer(2))
    finally:
        proc.kill()
        proc.wait()
