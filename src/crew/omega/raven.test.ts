// The Raven's letter from one small night: a healed file, a deleted key and a retried file.
import { expect, test } from "vitest";
import { ravenLetter, type Verdict } from "./raven.js";

const t0 = Date.parse("2026-12-22T20:00:00Z"), at = (h: number) => new Date(t0 + h * 3_600_000).toISOString();
const v = (h: number, file: string, attempted: number, fixed: number, verdict: string, rule = "js:S5334"): Verdict => ({ ts: at(h), file, attempted, fixed, verdict, rules: [rule] });
const line = (h: number, text: string) => `${at(h)} [cycle 1 | +${h.toFixed(3)}h] ${text}\n`;
const verdicts = [
  v(0.2, "a.js", 2, 2, "verified-fixed"),
  v(0.4, "server.key", 1, 0, "rejected-deleted", "secrets:S6706"),
  v(0.6, "b.js", 3, 1, "partially-fixed"),
  v(1.4, "b.js", 2, 2, "verified-fixed"),
];
const log = line(0, "START: night") + line(1.5, "Maester: final scan done.");
const dawn = log + line(1.5, "DAWN: ended");
const prose = (s: string) => s.replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, "").replaceAll("&lt;", "");

test("totals and open count", () => {
  const l = ravenLetter({ log: dawn, verdicts });
  expect(l).toContain("6 issues at the gate. **5 fixed. 1 open.**");
  expect(l).toContain("1 private key lies open");
  expect(l).toContain("**Change the key in `server.key`.**");
  expect(l).toContain("| `b.js` | 2 | 1 of 3 → won |");
  expect(l).toContain("2 files. Open one");
});
test("no em dash and no semicolon in the prose", () => {
  const l = prose(ravenLetter({ log: dawn, verdicts }));
  expect(l).not.toMatch(/[—;]/);
});
test("the last words depend on DAWN", () => {
  expect(ravenLetter({ log: dawn, verdicts }).trim()).toMatch(/\*And now our watch is ended\.\*$/);
  expect(ravenLetter({ log, verdicts })).not.toContain("And now our watch is ended.");
});
test("an empty night says so", () => expect(ravenLetter({ log: "", verdicts: [] })).toContain("No news yet"));
// Once a bug: the hourly chart stops at the last whole hour, so later fixes never show.
test("the chart ends with what is left at dawn", () => {
  const chart = ravenLetter({ log: dawn, verdicts }).split("```text\n")[1].split("\n```")[0];
  expect(chart.split("\n").at(-1)).toContain(" 1 left");
});
// Once a bug: "2 private keys lies open".
test("two keys read as plural", () => {
  expect(ravenLetter({ log: dawn, verdicts: [...verdicts, v(1, "c.key", 1, 0, "not-fixed", "secrets:S6706")] })).toContain("2 private keys lie open");
});
// Once a bug: a removed private key is copied into the letter inside the diff of a healed file.
test("a removed private key is not copied into the letter", () => {
  const pem = ["PRIVATE", "KEY"].join(" "); // in two parts, so no scanner takes this for a real key
  const diff = () => ["@@ -1,3 +1 @@", `------BEGIN RSA ${pem}-----`, "-MIIFAKEFAKEFAKE", `------END RSA ${pem}-----`, "+x"].join("\n");
  expect(ravenLetter({ log: dawn, verdicts: [v(1, "k.js", 1, 1, "verified-fixed", "secrets:S6706")], diff })).not.toContain("MIIFAKE");
});
// Once a bug: a key "fixed" by the crew gets no order to change it, though it stays in git history.
test("a healed key still asks to be changed", () => {
  expect(ravenLetter({ log: dawn, verdicts: [v(1, "k.js", 1, 1, "verified-fixed", "secrets:S6706")] })).toContain("Change the key");
});

test("an issue that comes back counts as open again", () => {
  const back = [{ ...v(0.2, "a.js", 1, 1, "verified-fixed"), remaining: 0 }, { ...v(0.9, "a.js", 1, 0, "not-fixed"), remaining: 1 }];
  expect(ravenLetter({ log: dawn, verdicts: back })).toContain("**0 fixed. 1 open.**");
});
test("the letter reports the app tests when they ran", () => {
  expect(ravenLetter({ log: dawn, verdicts, app: { pass: 17, fail: 0 } })).toContain("17 of 17 passed.");
  expect(ravenLetter({ log: dawn, verdicts })).toContain("The crew did not use the app itself.");
});
