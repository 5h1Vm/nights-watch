import { expect, test } from "vitest";
import { closingMs, filesToRetry } from "./retry.js";

const open = new Map([["a.js", [{ rule: "js:S1" }]], ["server.key", [{ rule: "secrets:S6706" }]], ["b.js", [{ rule: "secrets:S1" }, { rule: "js:S2" }]]]);

test("without a cap a file is tried again and again", () => {
  expect(filesToRetry({ open, attempts: { "a.js": 50, "b.js": 9 }, cap: 0, closing: false })).toEqual(["a.js", "server.key", "b.js"]);
});
test("a cap still works", () => {
  expect(filesToRetry({ open, attempts: { "a.js": 6, "b.js": 5 }, cap: 6, closing: false })).toEqual(["server.key", "b.js"]);
});
test("a file with only a leaked key gets one retry", () => {
  expect(filesToRetry({ open, attempts: { "server.key": 1 }, cap: 0, closing: false })).toEqual(["a.js", "b.js"]);
});
test("no new try starts once the closing check is due", () => {
  expect(filesToRetry({ open, attempts: {}, cap: 0, closing: true })).toEqual([]);
  expect(closingMs(6)).toBe(54 * 60_000);
  expect(closingMs(12)).toBe(60 * 60_000);
});
