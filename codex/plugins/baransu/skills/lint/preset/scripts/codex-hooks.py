import collections
import json
import os
import re
import shutil
import subprocess
import sys
import threading

WAITS = {
    "modified": "baransu 的內容跟上次核准時不一樣（多半是更新過），核准已經失效",
    "untrusted": "還沒有核准過",
}
APPROVE = "請使用者在終端機執行 codex，在 Hooks need review 選 Trust all and continue；codex exec 不會問，核准也只能由使用者做"
NO_MODEL = {
    "modelProvider": "none",
    "config": {"model_providers.none": {"name": "none", "base_url": "http://127.0.0.1:0", "request_max_retries": 0, "stream_max_retries": 0}},
}
OPENED = ("item/started", "turn/completed", "error")
FAILED = re.compile(r"^hook: (\w+) Failed", re.M)


def give_up(codex):
    print("過了 60 秒還沒查完：Codex 或它的 hook 沒有回應", flush=True)
    try:
        if os.name == "nt":
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(codex.pid)], capture_output=True, timeout=10)
    finally:
        codex.kill()
        os._exit(1)


def send(codex, **message):
    codex.stdin.write(json.dumps(message) + "\n")
    codex.stdin.flush()


def read(codex):
    line = next(codex.stdout, None)
    if line is None:
        raise SystemExit("codex app-server 中途結束，沒有查完")
    return json.loads(line)


def ask(codex, heard, number, method, params):
    send(codex, id=number, method=method, params=params)
    while True:
        message = read(codex)
        if message.get("id") == number and "method" not in message:
            if "error" in message:
                raise SystemExit(f"Codex 答不出 {method}：{message['error']['message']}")
            return message["result"]
        heard.append(message)


def opening(codex, heard, ours):
    thread = ask(codex, heard, 3, "thread/start", {"cwd": os.getcwd(), "sandbox": "read-only", "approvalPolicy": "never", "ephemeral": True, **NO_MODEL})
    ask(codex, heard, 4, "turn/start", {"threadId": thread["thread"]["id"], "input": [{"type": "text", "text": "ok", "text_elements": []}]})
    while not any(message.get("method") in OPENED for message in heard):
        heard.append(read(codex))
    source = ours[0]["sourcePath"]
    runs = [message["params"]["run"] for message in heard if message.get("method") == "hook/completed"]
    runs = [run for run in runs if run["sourcePath"] == source]
    due = {hook["eventName"] for hook in ours if hook["enabled"]} & {"sessionStart", "userPromptSubmit"}
    missed = due - {run["eventName"] for run in runs}
    lines = []
    if missed:
        lines.append(f"hook 核准有效，但 Codex 開了新對話卻沒有跑：{'、'.join(sorted(missed))}")
        lines += [f"Codex 的原文：{message['params']['error']['message']}" for message in heard if message.get("method") == "error"]
    if any(run["status"] != "completed" for run in runs):
        lines.append(f"hook 核准有效，但跑起來有問題（登記在 {source}）。Codex 的原文：")
        said = {}
        for run in runs:
            texts = [entry["text"] for entry in run["entries"] if entry["kind"] in ("error", "warning")]
            for text in texts or ([] if run["status"] == "completed" else ["沒有寫原因"]):
                said.setdefault(text, {})[run["eventName"]] = True
        lines += [f"{'、'.join(events)}：{text}" for text, events in said.items()]
    return lines


def report(codex, output):
    heard = []
    ask(codex, heard, 1, "initialize", {"clientInfo": {"name": "baransu_lint", "title": None, "version": "1"}, "capabilities": None})
    send(codex, method="initialized")
    answer = ask(codex, heard, 2, "hooks/list", {"cwds": [os.getcwd()]})["data"][0]
    ours = [hook for hook in answer["hooks"] if (hook["pluginId"] or "").startswith("baransu@")]
    if not ours:
        said = [*answer["warnings"], *(error["message"] for error in answer["errors"])]
        return ["Codex 裡沒有 baransu 的 hook：外掛沒裝、整個被關掉，或是 Codex 讀不懂設定", *(f"Codex 的原文：{text}" for text in said)]
    lines = []
    with open(ours[0]["sourcePath"], encoding="utf-8") as file:
        registered = json.load(file)["hooks"]
    known = collections.Counter(hook["eventName"].lower() for hook in ours)
    lost = [event for event, groups in registered.items() if known[event.lower()] < sum(len(group["hooks"]) for group in groups)]
    if lost:
        lines.append(f"登記在 {'、'.join(lost)} 底下的 hook，Codex 沒有全部認得，少掉的不會跑")
    off = [hook["eventName"] for hook in ours if not hook["enabled"]]
    if off:
        lines.append(f"{len(ours)} 個 hook 有 {len(off)} 個被關掉了：{'、'.join(off)}；要開回來，請使用者在 codex 輸入 /hooks")
    waiting = [hook for hook in answer["hooks"] if hook["enabled"] and hook["trustStatus"] in WAITS]
    states = [hook["trustStatus"] for hook in waiting if hook in ours]
    if states:
        lines += [f"{len(ours)} 個 hook 有 {states.count(state)} 個不會跑：{why}" for state, why in WAITS.items() if state in states]
        lines.append(APPROVE)
        if len(waiting) > len(states):
            lines.append(f"等核准的還有 {len(waiting) - len(states)} 個不是 baransu 的 hook，Trust all 會一起核准，先選 Review hooks 看過")
        return lines
    failed = sorted(set(FAILED.findall(output or "")))
    if output is not None and not failed:
        return lines
    broken = opening(codex, heard, ours)
    if failed and not broken:
        lines.append(f"剛才的輸出裡有 hook 失敗：{'、'.join(failed)}。重跑一次開場沒有再發生，Codex 也沒有印是哪個 hook、為什麼")
    return lines + broken


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
    program = shutil.which("codex")
    if not program:
        print("PATH 上沒有 codex，沒有檢查")
        return 0
    codex = subprocess.Popen([program, "app-server"], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, encoding="utf-8")
    limit = threading.Timer(60, give_up, [codex])
    limit.daemon = True
    limit.start()
    lines = report(codex, os.environ.get("LINT_TEXT"))
    codex.stdin.close()
    codex.wait()
    limit.cancel()
    for line in lines:
        print(line)
    return 1 if lines else 0


sys.exit(main())
