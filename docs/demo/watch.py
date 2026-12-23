# Live view of the crew. Read only: every value comes from the run's own files or SonarQube Cloud.
# Each change is saved to a .jsonl recording, so the night can be replayed at any speed.
from datetime import datetime
import glob, hashlib, html, http.server, json, os, re, signal, subprocess, threading, time, urllib.parse, urllib.request
C, PORT = ".omega/crew", int(os.environ.get("NW_PORT") or 8790)
HERE = os.path.dirname(os.path.abspath(__file__))
state, sonar, starter, gate = {}, {}, None, threading.Lock()
HIDE = re.compile(r"nvapi-[\w-]+|\$2[aby]\$[^\s\"']+|(?i:sonar_token=\S+)")
def text(p):
    try: return open(p, encoding="utf-8", errors="replace").read()
    except OSError: return ""
KEY, ORG = os.environ.get("NW_SONAR_PROJECT") or "5h1vm_nodegoat", os.environ.get("NW_SONAR_ORG") or "5h1vm"  # same settings as the crew
def api(path): return json.load(urllib.request.urlopen("https://sonarcloud.io/api/" + path, timeout=15))
def poll():
    """The project is public, so no token is needed."""
    global sonar
    while True:
        try:
            i = api(f"issues/search?componentKeys={KEY}&organization={ORG}&types=VULNERABILITY,BUG,CODE_SMELL&statuses=OPEN,CONFIRMED,REOPENED&ps=100")
            g = api(f"qualitygates/project_status?projectKey={KEY}")["projectStatus"]["status"]
            c = api(f"components/show?component={KEY}")["component"]
            kinds = {}
            for x in i["issues"]: kinds[x["type"]] = kinds.get(x["type"], 0) + 1
            sonar = {"ok": time.time(), "kinds": kinds, "open": i["total"], "gate": g, "scan": c["analysisDate"], "name": c["name"].split(" (")[0], "issues": sorted(
                [[x["key"], x["component"].split(":", 1)[1], x.get("line"), x["type"], x["severity"], x["message"][:260]] for x in i["issues"]],
                key=lambda x: (x[1], x[2] or 0))}
        except Exception as e: print("sonar:", repr(e), flush=True)
        time.sleep(15)
def reports():
    out, seen = {}, set()
    for p in sorted(glob.glob(C + "/**/night-report.md", recursive=True), key=os.path.getmtime, reverse=True):
        h = hashlib.sha256(text(p).encode()).hexdigest()
        if h in seen or os.path.getsize(p) < 2000: continue
        seen.add(h)
        out[h[:8]] = [("DVNA" if "dvna" in p else "NodeGoat") + " night, " + time.strftime("%d %b %H:%M", time.localtime(os.path.getmtime(p))), p]
    p = C + "/ravens-letter.md"
    if os.path.exists(p): out = {"letter": ["The Raven's letter, " + time.strftime("%d %b", time.localtime(os.path.getmtime(p))), p], **out}
    elif kept(): out = {"letter": ["The Raven's letter", kept()], **out}
    for n, t in (("results", "All results"), ("night-run-2026-12-21", "21 Dec run, hour by hour"), ("pull-the-plug", "Pull-the-plug test")):
        out[n] = [t, f"reports/{n}.md"]
    return out
def letter(): return text(C + "/ravens-letter.md")
def kept(): return max(glob.glob("reports/ravens-letter-*.md"), default="")  # the letter saved in the repository
def render(md):
    """The small part of Markdown that the reports use. Everything is escaped first."""
    inl = lambda x: re.sub(r"`([^`]+)`", r"<code>\1</code>", re.sub(r"(?<![*\w])\*([^*]+)\*", r"<i>\1</i>", re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", html.escape(x))))
    out, code, row = [], "", ""
    for l in HIDE.sub("[hidden]", md).splitlines():
        if l[:3] in ("```", "~~~") and code in ("", l[:3]): code = "" if code else l[:3]; out.append("<pre>" if code else "</pre>"); continue
        if code: out.append(f"<span class={'a' if l[0] == '+' else 'd'}>{html.escape(l)}</span>" if code == "~~~" and l[:1] in ("+", "-") else html.escape(l)); continue
        h, t = re.match(r"(#+) (.*)", l), l.strip()
        if t.startswith("<details><summary><b>") and t.endswith("</summary>"):
            name, _, rest = t[21:-10].partition("</b>"); out.append(f"<details><summary><b>{html.escape(html.unescape(name))}</b>{html.escape(html.unescape(rest))}</summary>")
        elif t == "</details>": out.append(t)
        elif t == "---": out.append("<hr>")
        elif h: out.append(f"<h{min(len(h[1]), 4)}>{inl(h[2])}</h{min(len(h[1]), 4)}>")
        elif l.startswith("|"):
            if not re.match(r"^[|\s:-]+$", l): out.append(f"<div class='row{'' if row else ' top'}'>" + "".join(f"<span>{inl(c.strip())}</span>" for c in t.strip("|").split("|")) + "</div>")
        elif t.startswith(">"): out.append(f"<p class=q>{inl(t[1:].strip())}</p>" if t[1:].strip() else "")
        elif t.startswith("- "): out.append(f"<li>{inl(re.sub(r'^\[.\] ', '', t[2:]))}</li>")
        elif re.match(r"\d+\. ", t): out.append(f"<p class=step>{inl(t)}</p>")
        elif t and not l.startswith("<"): out.append(f"<p>{inl(l)}</p>")
        row = l.startswith("|")
    return "\n".join(out)
def page(md):
    return ("<!doctype html><meta charset=utf-8><title>The Night's Watch</title><style>body{font:17px/1.6 'Segoe UI',system-ui;max-width:1000px;margin:32px auto;padding:0 24px;background:#0c1118;color:#ddd6c6}a{color:#d9b56c}"
            "code,pre{background:#1b2430;border-radius:4px;padding:1px 5px}pre{padding:16px 18px;white-space:pre-wrap;overflow-wrap:anywhere;font:16px/1.6 Consolas,monospace;border:1px solid #2f3a48}h1,h2{color:#dcb974;margin:28px 0 6px}h2{font-size:20px}*{scrollbar-color:#3d4a5a #0c1118}.row{display:flex;border-bottom:1px solid #2f3a48}.row span{flex:1;padding:6px}</style>"
            "<a href=/>Back to the live run</a>" + render(md))
NAMES = {"repo_map": "Maps the repository", "callee_trace": "Traces", "read_slice": "Reads", "search": "Searches", "grep": "Searches", "shell": "Runs a command", "load_tool_schema": "Looks up the tool"}
SKIP = ("warning: Custom provider", "warning: In Auto", "tirion: session", "tirion: Waiting", "warning: The Linux sandbox")
def ts(x):
    try: return datetime.fromisoformat(x.replace("Z", "+00:00")).timestamp()
    except ValueError: return time.time()
def tirion(l):
    """One line of Tirion's output as [kind, text], or None for start-up noise."""
    if l.startswith(SKIP): return None
    if l.startswith("tool: "):
        q = l[6:].split(" · "); n, d = q[0], q[1] if len(q) > 1 and q[1].lower() != "none" else ""
        verb = NAMES.get(n) or ("Edits" if re.search("edit|patch|write|replace", n) else n.replace("_", " "))
        d = d.split("/")[-1] if n != "shell" else d
        if q[-1].startswith("failed"): return ["bad", f"{verb} {d} failed: " + ("wrong arguments" if "invalid tool arguments" in q[-1] else "command not available" if "exit 127" in q[-1] else q[-1][8:].split(": it would")[0])]
        return ["edit" if verb == "Edits" else "tool", f"{verb} {d}"]
    if l.startswith("tirion: "):
        q = l[8:].split(" · "); return ["bad" if "incomplete" in q[0] else "done", "Session " + ", ".join(x for x in q if not x.startswith("session "))]
    if l.startswith("permission: "): return ["bad", "Command blocked: " + l[12:].split(" · ")[1]] if " denied" in l and " · " in l else None
    if l.startswith("warning: "): return ["bad", l[9:].split(" · ")[0]]
    return ["say", "Claims: " + re.sub(r"\*\*|`", "", l)]
lines, pos, sess = [], {}, {}
def follow(p):
    """Complete new lines since the last call."""
    raw = text(p); k = raw.rfind("\n") + 1; a = pos.get(p, 0); pos[p] = k
    return raw[a if a <= k else 0:k].splitlines()
def watch_log(run, start):
    """Merge the crew log, Omega's step log and Tirion's output into one timeline."""
    new = []
    for l in follow(run):
        m = re.match(r"(\S+) \[[^\]]*\]\s*(.*)", l)
        if not m: continue
        t, x = ts(m[1]), m[2]
        f = re.match(r"(Forge|Re-forge \(attempt (\d+)(?:/(\d+))?\)): (\S+) \((\d+) finding", x); v = re.match(r"Maester: (\S+) -> (\S+) \((\d+)/(\d+)", x)
        if f:
            sess.update({"try": int(f[2] or 0), "tries": int(f[3] or 0)})
            new.append([t, "Lord Commander", "info", f"Picks {f[4]}, {f[5]} issue" + ("" if f[5] == "1" else "s") + (f", retry {f[2]}" + (f" of {f[3]}" if f[3] else "") if f[2] else "")])
        elif v: new.append([t, "Maester", "done" if v[2] == "verified-fixed" else "edit" if v[2].startswith("partial") else "fail", f"{v[1]}: {v[3]} / {v[4]} fixed" + {"rejected-silenced": ", silenced the scanner, rejected", "rejected-broken": ", broke the code, rejected", "rejected-deleted": ", emptied the file, rejected", "reverted-regression": ", new issue, undone", "scan-failed": ", scan failed, undone"}.get(v[2], "")])
        elif not x.startswith("Ranger: scouting"): x = "Watch started" if x.startswith("START:") else "Watch resumed" if x.startswith("RESUME:") else x; w = re.match(r"(Ranger|Blacksmith|Maester|Raven): (.*)", x); new.append([t, w[1] if w else "Lord Commander", "info", w[2][:1].upper() + w[2][1:] if w else x])
    for l in follow(".runs/omega/exec.log"):
        q = l.split()
        if len(q) == 3 and q[0] >= start and q[2].startswith("maester"): new.append([ts(q[0]), "Maester", "info", "Rescans on SonarCloud"])
    first = C + "/tirion-live.log" not in pos
    for l in follow(C + "/tirion-live.log"):
        l = HIDE.sub("[hidden]", re.sub(r"\x1b\[[0-9;?]*[A-Za-z]", "", l)).strip()
        b = re.match(r"===== FORGE (\S+) \| key (\d+) \| (\S+) =====", l)
        if b:
            sess.update({"key": int(b[2]), "t": ts(b[3])}); new.append([ts(b[3]), "Tirion", "key", f"New session on {b[1].split('/')[-1]}"])
        elif l:
            e = tirion(l)
            if e and e[0] == "bad":  # replace the start line of the same call
                for buf in (new, lines):
                    k = next((i for i in range(len(buf) - 1, max(-1, len(buf) - 7), -1) if e[1].startswith(buf[i][3] + " failed")), None)
                    if k is not None: buf.pop(k); break
            if e: new.append([sess.get("t", time.time()) if first else time.time(), "Tirion", *e])
    lines.extend([[x[0], x[1], x[2], HIDE.sub("[hidden]", x[3])[:300]] for x in sorted(new, key=lambda x: x[0])])
    del lines[:-60]
def newest(): return max(glob.glob("runs/nightshift-*.log"), key=os.path.getmtime, default="")
def rec(): return newest().replace("nightshift-", "demo-")[:-4] + ".jsonl"
def crew_pid():
    try: p = int(text("runs/nightshift.lock")); os.kill(p, 0); return p
    except (ValueError, OSError): return 0
def tmux_up(): return subprocess.run(["tmux", "has-session", "-t", "=nw"], capture_output=True).returncode == 0
def phase(): return "starting" if starter and starter.poll() is None else "running" if crew_pid() else "down" if os.path.exists("runs/nightshift.lock") and tmux_up() else "stopped"
def template(): return text(C + "/prompt.txt") or text("src/crew/omega/prompt.txt")
def start(q):
    """Save the orders and launch a fresh run. Returns an error message or an empty string."""
    global starter
    p, h = str(q.get("prompt", "")).strip(), float(q.get("hours", 6))
    if phase() != "stopped": return "A run is already going. Stop it first."
    if "{file}" not in p or "{findings}" not in p: return "The orders must contain {file} and {findings}."
    if len(p) > 4000 or not 0 < h <= 12: return "Keep the orders under 4000 characters and the run between 0 and 12 hours."
    open(C + "/prompt.txt", "w", encoding="utf-8").write(p + "\n")
    starter = subprocess.Popen(["bash", HERE + "/night-demo.sh", f"{h:g}"], stdout=open("runs/start.log", "w"), stderr=subprocess.STDOUT, start_new_session=True)
    return ""
def stop():
    if starter and starter.poll() is None: os.killpg(starter.pid, signal.SIGTERM); starter.wait(5)
    p = crew_pid()
    subprocess.run(["tmux", "kill-session", "-t", "=nw"], capture_output=True)
    for _ in range(20):
        if not crew_pid(): return
        time.sleep(0.3)
    if p: os.kill(p, signal.SIGTERM)
def snap():
    logs = sorted(glob.glob("runs/nightshift-*.log"), key=os.path.getmtime)
    log = text(logs[-1]) if logs else ""
    if logs and logs[-1] not in pos: lines.clear(); sess.clear(); pos.clear()
    if logs and log: watch_log(logs[-1], log.split()[0])
    m = re.match(r"(\S+)", log); b = re.search(r"Backlog: (\d+) files", log)
    ver = []
    for l in text(C + "/nightwork.jsonl").splitlines():
        try: ver.append(json.loads(l))
        except ValueError: pass
    ev = text(".runs/omega/exec.log").splitlines()
    ev = ev[-1].split() if ev else ["", "", ""]
    try: cur = json.loads(text(C + "/current-file.json"))
    except ValueError: cur = {"file": "", "findings": []}
    stage = "ranger"
    if m and ev[0] > m[1]:
        stage = "blacksmith" if "blacksmith" in ev[2] else "maester"
        if ver and ver[-1]["ts"] > ev[0]: stage = "rest"
    if "DAWN:" in log: stage = "raven"
    f, diff = cur["file"], []
    if f and not f.endswith((".key", ".pem")):
        d = subprocess.run(["git", "-C", os.environ.get("NW_TARGET") or "targets/nodegoat", "--no-pager", "diff", "-U1", "--", f], capture_output=True, text=True).stdout
        diff = [HIDE.sub("[hidden]", x)[:200] for x in d.splitlines()[4:]][:200]
    sent, dawn = os.path.getmtime(C + "/ravens-letter.md") if letter() else 0, "DAWN:" in log
    post = m and sent > ts(m[1]) and (dawn or phase() == "stopped")  # only this run's own letter counts
    said = [[sent, "Raven", "done", "Sent the letter"]] if post else []
    return {"letter": bool(post), "start": m[1] if m else "", "stage": stage, "file": f, "files": int(b[1]) if b else 0,
            "findings": [[x.get("line"), x.get("id"), str(x.get("message", ""))[:260]] for x in cur["findings"]],
            "log": lines[-60:] + said, "sess": dict(sess), "pos": dict(pos),
            "end": ts(next(l for l in log.splitlines() if "DAWN:" in l).split()[0]) if "DAWN:" in log else os.path.getmtime(logs[-1]) if logs and phase() == "stopped" else None, "dawn": "DAWN:" in log, "idle": "heartbeat:" in (log.splitlines() or [""])[-1],
            "beat": max([os.path.getmtime(p) for p in (*logs[-1:], C + "/tirion-live.log", ".runs/omega/exec.log") if os.path.exists(p)] or [0]), "diff": diff, "base": int(text(C + "/start-count") or 0) or None, "phase": phase(), "note": (text("runs/start.log").strip().splitlines() or [""])[-1] if starter and starter.poll() else "",
            "sent": json.loads((text(C + "/prompts.jsonl").strip().splitlines() or ["null"])[-1]), **sonar, "led": json.loads(text(C + "/ledger.json") or "{}"),
            "verdicts": [[v["file"], v["verdict"], v["fixed"], v["attempted"], v["ts"], v.get("remaining")] for v in ver]}
def sample():
    global state
    last, done = None, bool(old and old.get("dawn") and old.get("letter"))  # done: the last frame of a finished night, letter included, is saved
    while True:
        try:
            s = snap(); k = json.dumps(s)
            if k != last:
                last = k; state = {"t": time.time(), **s}
                if done and s["dawn"] and s["phase"] == "stopped" and not s["verdicts"]: state = old  # a fresh copy shows the recorded night
                if (s["phase"] in ("running", "down") or s["dawn"]) and "open" in s and not (s["dawn"] and done):
                    with open(rec(), "a", encoding="utf-8") as r: r.write(json.dumps(state) + "\n")
                    done = s["dawn"] and s["letter"]
                if not s["dawn"]: done = False
        except Exception as e: print("sample:", repr(e), flush=True)
        time.sleep(1)
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        p = self.path.split("?")[0]
        R = reports()
        if p == "/state": b, t = json.dumps(state), "application/json"
        elif p == "/frames": b, t = text(rec()), "text/plain"
        elif p == "/letter": b, t = render(letter() or text(kept())), "text/html; charset=utf-8"
        elif p == "/orders": b, t = json.dumps({"prompt": template().strip(), "default": text("src/crew/omega/prompt.txt").strip()}), "application/json"
        elif p == "/prompts": b, t = page("# Every prompt sent in this run\nThis is the exact text Tirion got, saved the moment it was sent. The list under each prompt comes from SonarCloud.\n" + ("" if text(C + "/prompts.jsonl") else "\nNo prompt has been sent yet.\n") + "\n".join(
            f"## {x['file']}\n{x['ts']}\n```\n{x['prompt']}\n```" for x in map(json.loads, text(C + "/prompts.jsonl").splitlines()))), "text/html; charset=utf-8"
        elif p == "/reports": b, t = json.dumps([[k, v[0]] for k, v in R.items()]), "application/json"
        elif p[8:] in R and p.startswith("/report/"): b, t = page(text(R[p[8:]][1])), "text/html; charset=utf-8"
        else: b, t = text(HERE + "/watch.html").replace("5h1vm_nodegoat", re.sub(r"[^\w:.-]", "", KEY)), "text/html; charset=utf-8"
        if p == "/banner": b, t = open("docs/img/banner-castleblack.jpg", "rb").read(), "image/jpeg"
        self.send_response(200); self.send_header("Content-Type", t); self.send_header("Cache-Control", "no-store"); self.end_headers(); self.wfile.write(b if isinstance(b, bytes) else b.encode())
    def do_POST(self):
        # Only this page may give orders: another website cannot set these headers without permission.
        me = (f"127.0.0.1:{PORT}", f"localhost:{PORT}")
        o = urllib.parse.urlsplit(self.headers.get("Origin") or "")
        ok = self.headers.get("Host") in me and o.scheme == "http" and o.netloc in me and self.headers.get("Content-Type") == "application/json"
        err = "Not allowed."
        if ok:
            try:
                q = json.loads(self.rfile.read(min(int(self.headers.get("Content-Length", 0)), 20000)) or b"{}")
                with gate: err = start(q) if self.path == "/start" else stop() if self.path == "/stop" else "Unknown."
            except Exception as e: err = f"That did not work: {e}"
        self.send_response(400 if err else 200); self.send_header("Content-Type", "application/json"); self.end_headers(); self.wfile.write(json.dumps({"error": err or ""}).encode())
    def log_message(self, *a): pass
old = text(rec()).splitlines()
if old:  # viewer restarted during a run: keep the log and its times
    old = json.loads(old[-1]); lines.extend(x for x in old.get("log", []) if x[1] != "Raven"); sess.update(old.get("sess", {}))
    pos.update(old.get("pos") or {p: text(p).rfind("\n") + 1 for p in (newest(), ".runs/omega/exec.log", C + "/tirion-live.log")})
threading.Thread(target=poll, daemon=True).start()
threading.Thread(target=sample, daemon=True).start()
http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
