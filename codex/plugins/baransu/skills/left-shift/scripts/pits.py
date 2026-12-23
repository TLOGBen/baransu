import argparse
import builtins
import collections
import datetime as dt
import functools
import glob
import importlib.util
import json
import math
import os
import re
import sys
import tempfile
import traceback
from multiprocessing import Pool

ROOT = os.path.join(os.path.expanduser("~"), ".claude", "projects")
EXPERIMENT_MARKS = ("AppData-Local-Temp", "--abl-r")
EXPERIMENT_STARTS = ("-tmp", "-private-tmp", "-var-folders", "-private-var-folders")
SHELLS = ("Bash", "PowerShell")
EDITORS = ("Edit", "Write", "MultiEdit", "NotebookEdit")
LONGEST_LOSS = 600
FIVE_MINUTES = 300
HELD_LONGER_THAN = 310
NAME_WORDS = 8
ASKED = "asked-and-waited"
FRONT_WAIT = "front-wait"
DECLINED = "user-declined"
ONLY_THE_USER_ENDS_IT = (ASKED, DECLINED)
REFUSED_WITHOUT_A_CHECK = (
    "auto-mode-denied", "removal-needs-approval", "blocked-sleep", "command-needs-approval", "write-needs-approval",
    "outside-the-working-folders",
)
FEWEST_CLEAN = 30
LUCK = 0.05 - 1e-9
SAMPLES = 10
SAMPLE_WIDTH = 160
LONG_PATH = re.compile(r"(?:\b[A-Za-z]:)?(?:[\\/]+[^\\/\s\"';|&<>()]+){3,}")

CHECK_ID = re.compile(r"guard\.py \[(\w+)\]|[✖⏸] ([a-z][a-z0-9-]+)：")
QUESTION_AT_END = re.compile(r"[?？]\s*[\"'」』）)*_`]*\s*$|[?？][^?？\n]{0,60}$")
MACHINE_TAGS = re.compile(
    r"<(system-reminder|task-notification|command-message|command-name|command-args|local-command-stdout"
    r"|local-command-stderr|local-command-caveat|side-sessions-event|ci-monitor-event|pasted_content)[^>]*>.*?</\1>",
    re.S,
)
FIRST_TIME = re.compile(rb'"timestamp":"([^"]+)"')
WORKTREE = re.compile(r"--(?:claude-)?worktrees-.*")

FIXED_NAMES = (
    (re.compile(r"The user doesn't want to"), DECLINED),
    (re.compile(r"denied by the Claude Code auto mode|auto mode classifier gave no verdict"), "auto-mode-denied"),
    (re.compile(r"This command would remove a"), "removal-needs-approval"),
    (re.compile(r"Blocked: sleep"), "blocked-sleep"),
    (re.compile(r"^(?:This|A|\w+) [^\n]{0,200}?(?:requires? approval|can't be checked before it runs|cannot be resolved statically)"
                r"|^This command changes directory before running"), "command-needs-approval"),
    (re.compile(r"^Claude requested permissions to "), "write-needs-approval"),
    (re.compile(r"was blocked\. For security, Claude Code may only"), "outside-the-working-folders"),
    (re.compile(r"Node\.js v[\d.]+ is not installed"), "node-version-is-not-installed"),
)
MISSING_TOOL = re.compile(
    r"([\w.+-]+): (?:command )?not found\b(?!: )"
    r"|command not found: ([\w.+-]+)"
    r"|([\w.+-]+) is not installed"
    r"|['\"‘]?([\w.+-]+)['\"’]? is not recognized as"
    r"|The term ['\"]([\w.+-]+)['\"] is not recognized"
    r"|No module named ['\"]([\w-]+)"
)
LOOKS_LIKE_ERROR = re.compile(
    r"error|exception|not found|no such|cannot|can't|could ?n[o']t|unable|denied|not recognized|not installed"
    r"|unexpected|invalid|failed|time[d ]? ?out|unknown|missing|refused|not exist|blocked|modified since"
    r"|not been read|exceeds|too large|must be|unterminated|^fatal|not in|interrupted",
    re.I,
)
SHELL_ERROR = re.compile(
    r"^(?:\S+ )?(?:error|fatal|\w*Error|\w*Exception)\b(?:\[\w+\])?:|no such file or directory|permission denied"
    r"|: (?:command )?not found|not recognized as|is not installed|unexpected EOF|syntax error|parse error"
    r"|unknown (?:option|command|revision)|unrecognized (?:option|argument)|invalid option|cannot access"
    r"|cannot find (?:module|path)|failed to connect|connection refused|needed a single revision"
    r"|^Error calling tool|tool call (?:was )?interrupted|^npm (?:ERR!|error)|error TS\d+",
    re.I,
)
PYTHON_ENDING = re.compile(r"^(?:\w+\.)*\w*(?:Error|Exception|Interrupt)\b")
VARIABLE_PARTS = re.compile(r"`[^`]*`|\"[^\"]*\"|(?<![A-Za-z])'[^']*'|\S*[\\/]\S*|\x1b\[[\d;]*m|<[^>]*>")
PLAIN_WORD = re.compile(r"[A-Za-z]+(?:'[a-z]+)?")

PUBLIC_TOOLS = frozenset(
    "awk bash bun cargo cat cd chmod choco cmake cmp convert cp curl deno diff docker dotnet du es ffmpeg ffprobe find "
    "gcc gh git go grep head identify java javac jq ln ls lua magick make mkdir mv mvn mypy node npm npx nvm openssl "
    "pandoc pdfinfo pdftoppm pdftotext perl pip pip3 pnpm podman psql pwsh pytest python python3 rg rm rsync ruby ruff "
    "rustc scoop sed sqlite3 ssh stat tail tar tee tesseract touch tr tree tsc tsx unzip uv uvx wc wget which winget "
    "wsl xargs xxd yarn yq zip zsh beautifulsoup4 bs4 cv2 docx fitz lxml matplotlib numpy openpyxl pandas PIL "
    "playwright pptx pydantic pypdf PyPDF2 requests scipy yaml".split()
)
KNOWN_ERRORS = frozenset(n.lower() for n in dir(builtins) if n.endswith("Error")) | frozenset(
    "referenceerror rangeerror jsondecodeerror inputvalidationerror calledprocesserror timeoutexpired "
    "securityerror".split()
)
ERROR_WORDS = frozenset(
    "access allowed already api argument arguments array attached attribute available blocked browser busy by bytes call "
    "called calling cannot can't changed codec command connect connection could couldn't daemon decode denied "
    "destroyed device did directory does doesn't element elements empty encode ended enough eof error exceeded exceeds "
    "execute execution exist exists exited expected expression failed fatal fetch fetched file files find found frame "
    "function glob has hidden hook identifier illegal index input installed interrupted invalid is iterable json key "
    "limit literal local locator matching maximum missing mode modified module multibyte multiple "
    "must navigation no not nothing null numeric object open operation option outside page parse patch path "
    "pattern permission position private process properties protocol range read reading recognized refused regex "
    "rejected remove removed replace repository required requires resolved resource result revision roots run same "
    "schema scheme screenshot sequence server session since single size stale startup strict string such "
    "supported syntax system tab target timed timeout token tokens tool type unable undefined unexpected unknown "
    "unpack unreadable unrecognized unsupported unterminated url validation value values violation write yet "
    "zero".split()
)
TOO_LITTLE = frozenset("error failed fatal is no not has did file command call tool by".split())


def moment(text):
    return dt.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() if text else None


def day_of(seconds):
    return dt.datetime.fromtimestamp(seconds).date()


def is_experiment(path):
    project = os.path.relpath(path, ROOT).split(os.sep)[0]
    temp = re.sub(r"[^A-Za-z0-9]", "-", os.path.realpath(tempfile.gettempdir()))
    return (
        project.lower().startswith(temp.lower())
        or any(mark in project for mark in EXPERIMENT_MARKS)
        or any(project == start or project.startswith(start + "-") for start in EXPERIMENT_STARTS)
    )


def is_helper(agent):
    return "subagents" in agent.split(os.sep)


def result_text(content):
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text", "") for b in content or [] if isinstance(b, dict))


def missing_tool_name(line):
    found = MISSING_TOOL.search(line)
    if not found:
        return None
    tool = next(g for g in found.groups() if g)
    tool = re.sub(r"\.(exe|cmd|bat)$", "", tool)
    if tool in PUBLIC_TOOLS:
        return f"{tool}-is-not-installed"
    if "module named" in found.group(0):
        return "python-module-is-not-installed"
    if "command not found" in found.group(0) or "not recognized" in found.group(0):
        return "command-not-found"
    return None


def fixed_words(line):
    words = []
    for piece in VARIABLE_PARTS.sub(" ", line).split():
        bare = piece.strip("()[]{}:;,.!?*'\"-")
        if not PLAIN_WORD.fullmatch(bare):
            continue
        word = bare.lower()
        if word.endswith(("error", "exception")) and word not in KNOWN_ERRORS:
            word = "error"
        if (word in ERROR_WORDS or word in KNOWN_ERRORS or bare in PUBLIC_TOOLS) and word not in words:
            words.append(word)
    return words[:NAME_WORDS]


def line_at(text, place):
    return text[text.rfind("\n", 0, place) + 1 :].split("\n", 1)[0]


def name_and_line(text, from_shell):
    for shape, name in FIXED_NAMES:
        found = shape.search(text[:600])
        if found:
            return name, line_at(text, found.start())
    lines = [l.strip() for l in text.replace("<tool_use_error>", "").splitlines() if 3 < len(l) < 600]
    if any(l.startswith("Traceback (most recent call last)") for l in lines):
        lines = [l for l in reversed(lines) if PYTHON_ENDING.match(l)] or lines
    shape = SHELL_ERROR if from_shell else LOOKS_LIKE_ERROR
    for line in lines:
        if not (shape.search(line) or PYTHON_ENDING.match(line)):
            continue
        tool = missing_tool_name(line)
        if tool:
            return tool, line
        words = fixed_words(line)
        if any(w in KNOWN_ERRORS for w in words) or len([w for w in words if w not in TOO_LITTLE]) >= 2:
            return "-".join(w.replace("'", "") for w in words), line
    return None, ""


def checks_and_lines(text):
    found = {}
    for match in CHECK_ID.finditer(text[:3000]):
        found.setdefault(match.group(1) or match.group(2), line_at(text, match.start()))
    return found


def names_meant_by(asked):
    asked = asked.strip().strip("`")
    names = [asked, *checks_and_lines(asked), name_and_line(asked, True)[0], name_and_line(asked, False)[0]]
    return [n for n in dict.fromkeys(names) if n]


class Talk:
    def __init__(self):
        self.last = None
        self.text = ""
        self.closing_box = False
        self.woken_by_machine = False
        self.open_dialogs = {}
        self.entries = collections.Counter()
        self.typed = []
        self.stops = []
        self.senders_known = False

    def assistant(self, record, blocks):
        self.last = moment(record["timestamp"])
        if self.woken_by_machine:
            self.forget_the_turn()
        for b in blocks:
            if b.get("type") == "text" and b.get("text", "").strip():
                self.text = b["text"].strip()
            if b.get("type") == "tool_use":
                given = b.get("input") or {}
                if b.get("name") == "AskUserQuestion":
                    self.open_dialogs[b["id"]] = self.last, dialog_text(given) or self.text
                if str(b.get("name")).endswith("wrap_up"):
                    self.closing_box = bool(given.get("ask"))

    def forget_the_turn(self):
        self.text, self.closing_box, self.woken_by_machine = "", False, False

    def user(self, record, content):
        sender = record.get("turnOrigin")
        self.senders_known |= sender is not None
        if sender not in (None, "human"):
            self.woken_by_machine = True
            return
        if record.get("isMeta"):
            return
        now = moment(record["timestamp"])
        results = [b for b in content if isinstance(b, dict) and b.get("type") == "tool_result"] if isinstance(content, list) else []
        for b in results:
            if b.get("tool_use_id") in self.open_dialogs:
                self.dialog_closed(b, now)
        raw = result_text(content)
        if results or "Request interrupted by user" in raw:
            return
        typed = MACHINE_TAGS.sub(" ", raw).strip()
        if not typed or typed.startswith(("Base directory for this skill", "## Lint")):
            return
        self.entries[record.get("entrypoint")] += 1
        self.typed.append((now, sender))
        if self.last and self.text and now > self.last:
            if self.closing_box or QUESTION_AT_END.search(self.text[-400:]):
                self.stops.append((self.last, now - self.last, self.text, sender))
        self.forget_the_turn()

    def dialog_closed(self, result, now):
        asked, text = self.open_dialogs.pop(result["tool_use_id"])
        if result.get("is_error") and name_and_line(result_text(result.get("content")), False)[0] != DECLINED:
            return
        self.stops.append((asked, now - asked, text, "human"))
        self.forget_the_turn()

    def with_a_person(self):
        if self.senders_known:
            typed = [at for at, sender in self.typed if sender == "human"]
            return (typed, [s[:3] for s in self.stops if s[3] == "human"]) if typed else None
        by_program = "sdk" in str(self.entries.most_common(1)[0][0]) and len(self.typed) <= 2 if self.typed else False
        return None if by_program else ([at for at, _ in self.typed], [s[:3] for s in self.stops])


def dialog_text(given):
    questions = given.get("questions")
    return " ".join(str(q.get("question", "")) for q in questions if isinstance(q, dict)) if isinstance(questions, list) else ""


def family_of(tool):
    return "shell" if tool in SHELLS else "edit" if tool in EDITORS else str(tool)


def new_call(block, at):
    given = block.get("input") or {}
    return {
        "id": block["id"],
        "tool": block.get("name"),
        "input": given,
        "target": str(given.get("command") or given.get("file_path") or ""),
        "at": at,
        "done": None,
        "failed": False,
        "behind": bool(given.get("run_in_background")),
        "pits": {},
        "refused": False,
    }


def take_result(call, block, at):
    call["done"] = at
    call["failed"] = bool(block.get("is_error"))
    if not call["failed"]:
        return
    text = result_text(block.get("content"))
    if "guard.py [" in text[:600] or "tool_use_error>lint" in text[:600]:
        call["pits"] = checks_and_lines(text)
        call["refused"] = bool(call["pits"])
    if not call["pits"]:
        name, line = name_and_line(text[:20000], call["tool"] in SHELLS)
        call["pits"] = {name: line} if name else {}


def reads_pdf(call):
    return call["tool"] == "Read" and call["target"].lower().endswith(".pdf")


def seconds_lost(calls, k):
    call = calls[k]
    if not call["done"]:
        return 0
    ran = call["done"] - call["at"]
    if reads_pdf(call):
        file = call["target"].replace("\\", "/").rsplit("/", 1)[-1][:12]
        for later in calls[k + 1 : k + 60]:
            if file in later["target"] and not later["failed"] and later["done"]:
                return max(ran, min(later["done"] - call["at"], LONGEST_LOSS))
    for later in calls[k + 1 : k + 12]:
        if later["at"] >= call["done"]:
            return max(ran, min(later["at"] - call["at"], LONGEST_LOSS))
    return ran


def never_ran(call):
    return call["refused"] or any(name in (DECLINED, *REFUSED_WITHOUT_A_CHECK) for name in call["pits"])


def what_was_called(call):
    return call["target"] or f"{call['tool']} {json.dumps(call['input'], ensure_ascii=False)}"


def sent_again(calls, k):
    def sent(call):
        return call["tool"], {name: value for name, value in call["input"].items() if name != "description"}

    return any(sent(later) == sent(calls[k]) for later in calls[k + 1 :])


def read_transcript(path):
    calls, spoke, first, talk = {}, [], None, Talk()
    is_main = os.path.dirname(os.path.dirname(path)) == ROOT
    with open(path, "rb") as fh:
        for line in fh:
            if first is None:
                found = FIRST_TIME.search(line)
                first = moment(found.group(1).decode()) if found else None
            if b'"type":"assistant"' not in line and b'"type":"user"' not in line:
                continue
            try:
                record = json.loads(line)
            except ValueError:
                continue
            kind, stamp = record.get("type"), record.get("timestamp")
            if kind not in ("assistant", "user") or not stamp:
                continue
            if kind == "assistant":
                spoke.append(moment(stamp))
            content = (record.get("message") or {}).get("content")
            blocks = [b for b in content if isinstance(b, dict)] if isinstance(content, list) else []
            if is_main and not record.get("isSidechain"):
                if kind == "user":
                    talk.user(record, content)
                elif not record.get("isMeta"):
                    talk.assistant(record, blocks)
            for block in blocks:
                if kind == "assistant" and block.get("type") == "tool_use" and block.get("id") not in calls:
                    calls[block["id"]] = new_call(block, moment(stamp))
                elif block.get("type") == "tool_result" and block.get("tool_use_id") in calls:
                    call = calls[block["tool_use_id"]]
                    if call["done"] is None:
                        take_result(call, block, moment(stamp))
    return first, spoke, list(calls.values()), talk.with_a_person() if is_main else None


def read_for_replay(path, since, until):
    first, _, calls, _ = read_transcript(path)
    return os.path.relpath(path, ROOT), first, [c for c in calls if c["tool"] in SHELLS and since <= day_of(c["at"]) <= until]


def read_for_counting(path, wanted=()):
    first, spoke, calls, person = read_transcript(path)
    agent = os.path.relpath(path, ROOT)
    slim = []
    for k, call in enumerate(calls):
        families = [family_of(call["tool"])]
        if reads_pdf(call):
            families.insert(0, "pdf")
        found = [(name, families[0], seconds_lost(calls, k), line) for name, line in call["pits"].items()]
        if call["tool"] in SHELLS and not is_helper(agent):
            families.append("main-shell")
            held = (call["done"] or call["at"]) - call["at"]
            if held > HELD_LONGER_THAN and not call["behind"] and not never_ran(call):
                found.append((FRONT_WAIT, "main-shell", held, next(iter(call["pits"].values()), "")))
        pits = [
            (name, family, seconds, (what_was_called(call), line, call["refused"] and sent_again(calls, k)) if name in wanted else None)
            for name, family, seconds, line in found
        ]
        slim.append((call["id"], call["at"], families, pits, call["refused"], call["failed"] and not call["pits"]))
    if person:
        typed, stops = person
        person = typed, [(at, seconds, (text, "", False) if ASKED in wanted else None) for at, seconds, text in stops]
    return agent, first, spoke, slim, person


class Records:
    def __init__(self, transcripts):
        self.first = {}
        self.run_by_a_program = set()
        self.visits = collections.defaultdict(lambda: collections.defaultdict(list))
        self.hits = collections.defaultdict(list)
        self.families = collections.defaultdict(set)
        self.checks = set()
        self.nameless = []
        self.worked = collections.defaultdict(list)
        self.cache = {}
        known = set()
        for agent, first, spoke, calls, person in sorted(transcripts, key=lambda t: (t[1], t[0])):
            self.first[agent] = first
            if person is None and not is_helper(agent):
                self.run_by_a_program.add(agent)
            for at in spoke:
                if ("spoke", at) not in known:
                    known.add(("spoke", at))
                    self.worked[agent].append(at)
            for ident, at, families, pits, refused, nameless in calls:
                if ident in known:
                    continue
                known.add(ident)
                for family in families:
                    self.visits[family][agent].append(at)
                if nameless:
                    self.nameless.append(at)
                for name, family, seconds, sample in pits:
                    self.hits[name].append((agent, at, seconds, sample))
                    self.families[name].add(family)
                    if refused:
                        self.checks.add(name)
            typed, stops = person or ((), ())
            for at in typed:
                if ("typed", at) not in known:
                    known.add(("typed", at))
                    self.visits["talk"][agent].append(at)
            for at, seconds, sample in stops:
                if ("asked", at) not in known:
                    known.add(("asked", at))
                    self.visits["talk"][agent].append(at)
                    self.hits[ASKED].append((agent, at, seconds, sample))
                    self.families[ASKED].add("talk")
        self.start = min((t for times in self.worked.values() for t in times), default=None)

    def peers_of(self, agent):
        return WORKTREE.sub("", agent.split(os.sep)[0]), is_helper(agent), agent in self.run_by_a_program

    def came_by_family(self, family, since, until):
        key = (family, since, until)
        if key not in self.cache:
            self.cache[key] = {a for a, times in self.visits[family].items() if any(since <= day_of(t) <= until for t in times)}
        return self.cache[key]

    def window(self, pit, since, until, started_from=dt.date.min):
        first_refusal = min(day_of(h[1]) for h in self.hits[pit]) if pit in self.checks else dt.date.min
        since = max(since, first_refusal, day_of(self.start))
        came = {a for family in self.families[pit] for a in self.came_by_family(family, since, until) if day_of(self.first[a]) >= started_from}
        hits = [h for h in self.hits[pit] if h[0] in came and since <= day_of(h[1]) <= until]
        return since, came, hits


def read_all(reader):
    paths = [p for p in glob.glob(os.path.join(ROOT, "**", "*.jsonl"), recursive=True) if not is_experiment(p)]
    paths.sort(key=os.path.getsize, reverse=True)
    if not paths:
        return []
    with Pool(max(1, min(16, os.cpu_count() or 1, len(paths)))) as pool:
        return [t for t in pool.imap_unordered(reader, paths) if t[1] is not None]


def log_ways(n, k):
    return math.lgamma(n + 1) - math.lgamma(k + 1) - math.lgamma(n - k + 1)


def by_the_old_shares(before, after, hit_before, hit_after):
    hit = hit_before + hit_after
    whole = log_ways(before + after, hit)
    return [math.exp(log_ways(after, i) + log_ways(before, hit - i) - whole) if hit - i <= before else 0.0 for i in range(min(after, hit) + 1)]


def by_half_the_share(before, after, hit_before, _):
    half = (hit_before + 1) / (before + 1) / 2
    return [math.exp(log_ways(after, i) + i * math.log(half) + (after - i) * math.log(1 - half)) for i in range(after + 1)]


def spread(parts):
    total = [1.0]
    for part in parts:
        merged = [0.0] * (len(total) + len(part) - 1)
        for i, a in enumerate(total):
            for j, b in enumerate(part):
                merged[i + j] += a * b
        total = merged
    return total


def verdict_of(groups, still_hit):
    seen = sum(g[3] for g in groups)
    if sum(spread(by_the_old_shares(*g) for g in groups)[: seen + 1]) < LUCK:
        return "解決了" if not still_hit and sum(g[1] for g in groups) >= FEWEST_CLEAN else "變好了"
    return "沒變" if sum(spread(by_half_the_share(*g) for g in groups)[seen:]) < LUCK else "還看不出來"


def clean_needed(came, hit):
    def is_luck(clean):
        return log_ways(came, hit) - log_ways(came + clean, hit) >= math.log(LUCK)

    enough = FEWEST_CLEAN
    while is_luck(enough):
        enough *= 2
    too_few = enough // 2 if enough > FEWEST_CLEAN else enough - 1
    while enough - too_few > 1:
        middle = (enough + too_few) // 2
        too_few, enough = (middle, enough) if is_luck(middle) else (too_few, middle)
    return enough


def numbers_and_row(pit, begin, until, came, hits):
    scale = 90 / ((until - begin).days + 1)
    minutes = sum(h[2] for h in hits) / 60 * scale
    times = len(hits) * scale
    hit = len({h[0] for h in hits})
    pulled = f"{times:.0f}" if pit in ONLY_THE_USER_ENDS_IT else "—"
    return minutes, times, f"| {pit} | {hit}／{len(came)} | {times:.0f} | {minutes:.1f} | {pulled} | {clean_needed(len(came), hit)} |"


def print_heading():
    print("| 坑 | 踩到／經過 | 九十天踩幾次 | 九十天賠幾分鐘 | 九十天拉回使用者幾次 | 修好後幾個都沒踩才算解決 |")
    print("|---|---:|---:|---:|---:|---:|")


def print_table(records, since, until):
    agents = {a for a, times in records.worked.items() if any(since <= day_of(t) <= until for t in times)}
    helpers = sum(is_helper(a) for a in agents)
    print(f"{since} 到 {until}：跑過 {len(agents)} 個 agent（主對話 {len(agents) - helpers}，子代理 {helpers}）。\n")
    rows, once = [], []
    for pit in records.hits:
        begin, came, hits = records.window(pit, since, until)
        if hits:
            minutes, times, row = numbers_and_row(pit, begin, until, came, hits)
            if len(hits) == 1:
                once.append((minutes, times))
            else:
                rows.append((minutes, row))
    print_heading()
    for _, row in sorted(rows, key=lambda r: (-r[0], r[1])):
        print(row)
    if once:
        minutes, times = map(sum, zip(*once))
        print(f"| 只出現一次的 {len(once)} 種 | — | {times:.0f} | {minutes:.1f} | — | — |")
    nameless = sum(since <= day_of(t) <= until for t in records.nameless)
    print(f"\n另有 {nameless} 次失敗看不出是哪種錯（多半只有結束代碼），沒列進表。")
    print("「—」是紀錄看不出來，不是零次。")


def print_samples(records, pit, since, until):
    begin, came, hits = records.window(pit, since, until)
    if not hits:
        print(f"{pit}：{since} 到 {until} 沒有人踩到。")
        return
    print_heading()
    print(numbers_and_row(pit, begin, until, came, hits)[2])
    if pit in records.checks:
        print(f"\n擋下 {len(hits)} 次，其中 {sum(h[3][2] for h in hits)} 次同一個 agent 後來原樣再送。")
    picks = evenly(sorted(hits, key=lambda h: h[1]))
    print(f"\n照時間平均挑 {len(picks)} 次（這是真的內容，不要寫進會提交的檔案）：")
    for agent, at, seconds, (target, error, _) in picks:
        shown = one_line(target)
        shown = shown[-SAMPLE_WIDTH:] if pit == ASKED else shown[:SAMPLE_WIDTH]
        error = f"｜{one_line(error)[:SAMPLE_WIDTH]}" if error else ""
        print(f"{day_of(at)} {'子代理' if is_helper(agent) else '主對話'} {seconds:.0f} 秒｜{shown}{error}")


def print_verdict(records, pit, fixed, since, until):
    next_day = fixed + dt.timedelta(days=1)
    _, came_before, hits_before = records.window(pit, since, fixed - dt.timedelta(days=1))
    _, came_after, hits_after = records.window(pit, next_day, until, started_from=next_day)
    hit_before, hit_after = {h[0] for h in hits_before}, {h[0] for h in hits_after}
    counts = [collections.Counter(map(records.peers_of, agents)) for agents in (came_before, came_after, hit_before, hit_after)]
    groups = [tuple(c[peers] for c in counts) for peers in counts[0].keys() & counts[1].keys()]

    def share(hit, came):
        return f"{len(hit)}／{len(came)}" + (f"（{len(hit) / len(came):.0%}）" if came else "")

    print(f"{pit}，{fixed} 修的（那天不算，那天以前就在跑的 agent 也不算進之後）")
    print(f"之前：踩到／經過 {share(hit_before, came_before)}")
    print(f"之後：踩到／經過 {share(hit_after, came_after)}")
    expected = sum(after * hit / before for before, after, hit, _ in groups)
    print(f"照以前的比例，本來會有 {expected:.1f} 個踩到，實際 {sum(g[3] for g in groups)} 個。")
    newcomers = len(came_after) - sum(g[1] for g in groups)
    if newcomers:
        print(f"之後的 {newcomers} 個沒有同專案、同類的以前可以比，不算進上一行；它們有人踩到的話，也不會說「解決了」。")
    print(verdict_of(groups, bool(hit_after)))


def load_check(path):
    if not os.path.isfile(path):
        sys.exit(f"找不到這個檔案：{path}")
    spec = importlib.util.spec_from_file_location("replayed_check", path)
    if spec is None:
        sys.exit(f"要給一個 .py 檔：{path}")
    sys.dont_write_bytecode = True
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    if not callable(getattr(module, "stops", None)):
        sys.exit(f"{path} 裡沒有 stops(tool, call) 這個函式。")
    return module.stops


def one_line(text):
    return "⏎".join(" ".join(line.split()) for line in re.split(r"\r\n|\r|\n", text.strip()))


def evenly(items):
    shown = min(SAMPLES, len(items))
    return [items[(2 * i + 1) * len(items) // (2 * shown)] for i in range(shown)]


def short_paths(command):
    return LONG_PATH.sub(lambda m: "…/" + re.split(r"[\\/]+", m.group(0))[-1], command)


def past_calls(since, until):
    known, past = set(), []
    for agent, _, calls in sorted(read_all(functools.partial(read_for_replay, since=since, until=until)), key=lambda t: (t[1], t[0])):
        for call in calls:
            if call["id"] not in known:
                known.add(call["id"])
                past.append((agent, call))
    return sorted(past, key=lambda p: p[1]["at"])


def print_replay(stops, since, until, every):
    past = past_calls(since, until)
    refused = []
    for agent, call in past:
        command = one_line(short_paths(call["target"]))
        try:
            hit = stops(call["tool"], call["input"])
        except Exception:
            sys.exit(f"{traceback.format_exc()}\nstops 在這個呼叫出錯，沒有跑完：{call['tool']} {command[:SAMPLE_WIDTH]}")
        if hit:
            took = (call["done"] or call["at"]) - call["at"]
            helper = is_helper(agent)
            stopped = call["refused"] or any(name in REFUSED_WITHOUT_A_CHECK for name in call["pits"])
            refused.append((call, command, took, helper, stopped))
    helpers = sum(r[3] for r in refused)
    print(f"{since} 到 {until}：重播 {len(past)} 個 Bash 和 PowerShell 呼叫。")
    print(f"會擋 {len(refused)} 個（主對話 {len(refused) - helpers}，子代理 {helpers}）。其中：")
    print(f"- 在背景跑的 {sum(r[0]['behind'] for r in refused)} 個")
    print(f"- 跑了五分鐘以上的 {sum(r[2] >= FIVE_MINUTES for r in refused)} 個")
    print(f"- 當時真的被檢查或權限擋下的 {sum(r[4] for r in refused)} 個")
    if not refused:
        return
    picks = refused if every else evenly(refused)
    how = "全部列出來" if len(picks) == len(refused) else f"照時間平均挑 {len(picks)} 個，加 --all 會全部列出來"
    print(f"\n{how}。看擋得對不對（這是真的指令，不要寫進會提交的檔案）：")
    for call, command, took, helper, _ in picks:
        where = ("子代理" if helper else "主對話") + ("、背景" if call["behind"] else "")
        line = f"{day_of(call['at'])} {where} {took:.0f} 秒｜"
        print(line + one_line(call["target"]) if every else (line + command)[:SAMPLE_WIDTH])


def a_day(text):
    try:
        return dt.date.fromisoformat(text)
    except ValueError:
        raise argparse.ArgumentTypeError(f"日期要寫成 YYYY-MM-DD：{text}")


def main():
    for stream in (sys.stdout, sys.stderr):
        stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description="從這台機器的 Claude Code 對話紀錄，找出最貴的坑。只讀不寫；表只印總數，--pit 和 --replay 另外印最多十個真的指令，太長的截短；--all 全部印，不截短。")
    parser.add_argument("--since", type=a_day, help="從哪一天算起（預設：九十天前）")
    parser.add_argument("--until", type=a_day, help="算到哪一天，含當天（預設：今天）")
    parser.add_argument("--pit", help="只看這個坑，附上最多十次真的失敗；寫表上的名字，或貼上畫面上那行錯誤")
    parser.add_argument("--fixed", type=a_day, help="和 --pit 一起用，哪一天修的：比較那天以前和以後")
    parser.add_argument("--replay", metavar="FILE.py", help="拿檔案裡的 stops(tool, call) 重播過去的指令，看它會擋哪些")
    parser.add_argument("--all", action="store_true", help="和 --replay 一起用：會擋的全部列出來，指令不截短；要放寬一條檢查以前先這樣看")
    args = parser.parse_args()
    until = min(args.until or dt.date.today(), dt.date.today())
    since = args.since or until - dt.timedelta(days=89)
    if since > until:
        parser.error("--since 要早於 --until")
    if args.fixed and not args.pit:
        parser.error("--fixed 要和 --pit 一起用")
    if args.all and not args.replay:
        parser.error("--all 要和 --replay 一起用")
    if args.replay and args.pit:
        parser.error("--replay 不能和 --pit、--fixed 一起用")
    if args.fixed and not since < args.fixed <= until:
        parser.error("--fixed 要落在這段時間裡，前後都要有日子可以比")
    if args.replay:
        print_replay(load_check(args.replay), since, until, args.all)
        return
    names = names_meant_by(args.pit) if args.pit else []
    records = Records(read_all(functools.partial(read_for_counting, wanted=names)))
    if records.start is None:
        sys.exit("這台機器上找不到 Claude Code 的對話紀錄。")
    if not args.pit:
        print_table(records, since, until)
        return
    pit = next((n for n in names if n in records.hits), None)
    if pit is None:
        sys.exit("紀錄裡沒有這個坑。寫表上的名字，或貼上畫面上那行錯誤。")
    if args.fixed:
        print_verdict(records, pit, args.fixed, since, until)
    else:
        print_samples(records, pit, since, until)


if __name__ == "__main__":
    main()
