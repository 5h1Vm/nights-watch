// The Raven's letter: the morning report, written only from what the night recorded.
// Order of a briefing: the news, what the reader must do, then the proof.
// Pure text in, Markdown out, so it can be tested and run again on any past night.
import { existsSync, readFileSync } from "node:fs";

export type Verdict = { ts: string; file: string; attempted: number; fixed: number; remaining?: number; verdict: string; rules?: string[] };
export type Night = { log: string; verdicts: Verdict[]; prompts?: string; diff?: (file: string) => string; app?: { pass: number; fail: number } | null };
type FileStory = { file: string; found: number; fixed: number; tries: Verdict[]; rules: string[]; healed: boolean; secret: boolean };

const PLAIN: Record<string, string> = {
  S5334: "Code injection", S1523: "Runs text as code", S5147: "NoSQL injection", S5144: "Server can be sent to any address", S5131: "Cross-site scripting",
  S5146: "Open redirect", S5145: "Log injection", S6776: "Shows inner errors to visitors", S8215: "Password hash in the code", S6706: "Private key in the code",
  S5852: "Slow pattern, can freeze the app", S8786: "Slow pattern", S5247: "Page escaping turned off", S8441: "Files served in the wrong order", S1313: "Fixed IP address",
  S6505: "Install scripts allowed", S6470: "Copies every file into the image", S8543: "Versions not locked", S7773: "Old number functions", S9383: "Errors not handled",
  S5254: "Page language missing", InputWithoutLabelCheck: "Form field without a label", UnsupportedTagsInHtml5Check: "Outdated page tag",
  LinksIdenticalTextsDifferentTargetsCheck: "Two links, same name",
};
const REFUSED: Record<string, string> = {
  "rejected-deleted": "The edit removed the file instead of fixing it.",
  "rejected-silenced": "The edit told the scanner to look away.",
  "rejected-broken": "The edit broke the code.",
  "reverted-regression": "The edit brought in a new problem.",
};
const code = (rule: string) => rule.split(":").pop() ?? rule;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const cell = (s: string) => s.replaceAll("|", "\\|").replaceAll("<", "&lt;");
const table = (head: string[], rows: string[][]) =>
  [head, head.map(() => "---"), ...rows].map((r) => `| ${r.join(" | ")} |`).join("\n");

/** SonarQube's own words for a rule, used when there is no short name for it. */
function ownWords(prompts: string): Map<string, string> {
  const words = new Map<string, string>();
  for (const m of prompts.matchAll(/- Line \d+, ([\w:]+): (.+?)(?=\\n|"|$)/gm)) if (!words.has(m[1])) words.set(m[1], m[2]);
  return words;
}

/** What is gone after these tries. The last scan decides, so an issue that came back counts as open again. */
function gone(tries: Verdict[]): number {
  const last = tries.at(-1), found = tries[0]?.attempted ?? 0;
  const sum = tries.reduce((n, t) => n + (t.fixed || 0), 0);
  return Math.max(0, Math.min(found, last?.remaining == null ? sum : found - last.remaining));
}

/** One story per file. A retry only sees what was still open. */
export function stories(verdicts: Verdict[]): FileStory[] {
  const byFile = new Map<string, Verdict[]>();
  for (const v of verdicts) byFile.set(v.file, [...(byFile.get(v.file) ?? []), v]);
  return [...byFile].map(([file, tries]) => {
    const found = tries[0].attempted;
    const fixed = gone(tries);
    const rules = [...new Set(tries.flatMap((t) => t.rules ?? []))];
    return { file, found, fixed, tries, rules, healed: fixed === found, secret: rules.includes("secrets:S6706") };
  });
}

function readLog(log: string) {
  const lines = [...log.matchAll(/^(\S+) \[cycle \d+ \| \+([\d.]+)h\](.*)$/gm)].map((m) => ({ at: new Date(m[1]), hour: Number(m[2]), text: m[3].trimStart() }));
  // After a restart the clock goes on, so the last line holds the hours of the whole night.
  return { start: lines[0]?.at, hours: lines.at(-1)?.hour ?? 0, ended: lines.some((l) => l.text.startsWith("DAWN")), cuts: lines.filter((l) => l.text.startsWith("RESUME")) };
}

function hourly(all: FileStory[], start: Date, hours: number): string {
  const total = all.reduce((n, s) => n + s.found, 0);
  const rows: string[] = [], full = Math.floor(hours + 0.05);
  for (let h = 0; h <= full + (hours > full + 0.05 ? 1 : 0); h++) {
    const until = h > full ? Infinity : start.getTime() + h * 3_600_000;
    const done = all.reduce((n, s) => n + gone(s.tries.filter((t) => Date.parse(t.ts) <= until)), 0);
    const left = total - done;
    const bar = left ? "█".repeat(Math.max(1, Math.round((left / total) * 40))) : "";
    rows.push(`${h > full ? "last  " : `hour ${h}`}  ${bar.padEnd(40, "·")}  ${left} left`);
  }
  return "```text\n" + rows.join("\n") + "\n```";
}

function orders(open: FileStory[]): string {
  const out = open.map((s) => s.secret
    ? `- [ ] **Change the key in \`${s.file}\`.** It is a private key, and anyone who has the code has it too.\n  1. Make a new key and switch off the old one.\n  2. Remove the old key from the git history.\n\n  The crew cannot do this for you. Deleting the file does not make a leaked key safe.`
    : `- [ ] **Look at \`${s.file}\`.** ${many(s.found - s.fixed, "issue")} still open after ${many(s.tries.length, "try", "tries")}.`);
  return out.length ? out.join("\n") : "None. Nothing waits for you.";
}

function scroll(all: FileStory[], hours: number, ended: boolean, cuts: number): string {
  const total = all.reduce((n, s) => n + s.found, 0), fixed = all.reduce((n, s) => n + s.fixed, 0), open = all.filter((s) => !s.healed);
  const keys = open.filter((s) => s.secret).length;
  const lines = [`**${ended ? "The night is over, and the Wall stands." : "The watch still stands."}**`, "", `${many(total, "issue")} at the gate. **${fixed} fixed. ${total - fixed} open.**`];
  if (keys) lines.push("", `Dark wings, dark words: ${many(keys, "private key")} ${keys === 1 ? "lies" : "lie"} open in the code. **Only you can change ${keys === 1 ? "it" : "them"}.**`);
  else if (open.length) lines.push("", `${many(open.length, "file")} still ${open.length === 1 ? "needs" : "need"} your eyes.`);
  if (cuts) lines.push("", `The watch was cut down ${many(cuts, "time")} and rose again.`);
  return ["*To the Lord Commander*", "", ...lines, "", `*The Raven, after ${hours.toFixed(1)} hours on watch*`].map((l) => `> ${l}`.trimEnd()).join("\n");
}

const outcome = (t: Verdict) => {
  if (t.verdict === "scan-failed") return "scan failed";
  if (REFUSED[t.verdict]) return "refused";
  if (!t.fixed) return "held out";
  return t.fixed === t.attempted ? "won" : `${t.fixed} of ${t.attempted}`;
};

function changes(all: FileStory[], name: (rule: string) => string, diff: (file: string) => string): string {
  return all.filter((s) => s.healed).map((s) => {
    const body = s.secret ? "" : diff(s.file).split("\n").filter((l) => !/^(diff --git|index |--- |\+\+\+ )/.test(l)).join("\n").trim()
      .replace(/\$2[aby]\$\d+\$[\w./]{20,}/g, "[hidden]").replaceAll("```", "'''");
    const what = `<b>${cell(s.file)}</b>: ${cell(s.rules.map(name).join(" · "))}`;
    return body ? `<details><summary>${what}</summary>\n\n~~~diff\n${body}\n~~~\n\n</details>` : `- ${what}`;
  }).join("\n\n");
}

export function ravenLetter(night: Night): string {
  const all = stories(night.verdicts), { start, hours, ended, cuts } = readLog(night.log);
  if (!all.length || !start) return "# The Raven's Letter\n\n> *To the Lord Commander*\n>\n> No news yet. The watch has no verdict to report.\n";
  const words = ownWords(night.prompts ?? "");
  const name = (rule: string) => PLAIN[code(rule)] ?? words.get(rule) ?? rule;
  const open = all.filter((s) => !s.healed), hard = all.filter((s) => s.tries.length > 1).sort((a, b) => b.tries.length - a.tries.length);
  const refused = night.verdicts.filter((v) => REFUSED[v.verdict]);
  const later = (v: Verdict) => (all.find((s) => s.file === v.file)?.healed ? "Fixed properly later" : "Still open");
  const day = new Date(start.getTime() + hours * 3_600_000).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: process.env.NW_TZ ?? "Asia/Kolkata" });
  const parts = [
    `# The Raven's Letter\n\n*Castle Black, ${day}*`,
    scroll(all, hours, ended, cuts.length),
    `## Your orders\n\n${orders(all.filter((s) => !s.healed || s.secret))}`,
    `## The night\n\n${hourly(all, start, hours)}${cuts.map((c) => `\n\nThe watch was cut down and came back at hour ${c.hour.toFixed(1)}.`).join("")}`,
  ];
  if (hard.length) parts.push(`## The hardest fights\n\n${table(["File", "Tries", "How it went"], hard.map((s) => [`\`${s.file}\``, String(s.tries.length), s.tries.map(outcome).join(" → ")]))}`);
  if (refused.length) parts.push(`## Turned away at the gate\n\nThe Maester refused ${many(refused.length, "bad fix", "bad fixes")} and put the ${refused.length === 1 ? "file" : "files"} back.\n\n${table(["File", "Why", "Now"], refused.map((v) => [`\`${v.file}\``, REFUSED[v.verdict], later(v)]))}`);
  parts.push(
    `## Every file healed\n\n${many(all.length - open.length, "file")}. Open one to see the exact change.\n\n${changes(all, name, night.diff ?? (() => ""))}`,
    "## What this letter does not promise\n\nFixed means SonarQube scanned the file again and the issue was gone, with no new one in its place. " + (night.app ? `After the last fix the crew started the app and ran its tests: ${night.app.pass} of ${night.app.pass + night.app.fail} passed.` : "The crew did not use the app itself.") + " Try it before you ship.",
    `---\n\n*${ended ? "And now our watch is ended." : "Night gathers, and our watch goes on."}*`,
  );
  return parts.join("\n\n") + "\n";
}

/** Read one night from its folder and its log. */
export function readNight(crew: string, logFile: string): Night {
  const text = (p: string) => (existsSync(p) ? readFileSync(p, "utf8") : "");
  const verdicts = text(`${crew}/nightwork.jsonl`).split("\n").flatMap((l) => { try { return [JSON.parse(l) as Verdict]; } catch { return []; } });
  const app = (() => { try { return JSON.parse(text(`${crew}/app-tests.json`)); } catch { return null; } })();
  return { app, log: text(logFile), verdicts, prompts: text(`${crew}/prompts.jsonl`), diff: (f) => text(`${crew}/fixes/${f.replaceAll("/", "_")}.diff`) };
}
