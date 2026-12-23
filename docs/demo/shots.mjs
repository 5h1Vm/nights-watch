// Saves a 1920x1080 picture of the live page every 15 seconds while a run is going.
// It uses its own hidden browser, so nothing else on the computer is ever captured.
// Usage: node shots.mjs <folder> [count]
//        node shots.mjs <folder> --film       types the orders, presses Start and films until the first verdict
//        node shots.mjs <folder> --film-join  joins a run that is already going and shows its prompt
//        node shots.mjs <folder> --film-plug  kills the crew in the middle of a fix and films it coming back
//        node shots.mjs <folder> --rehearse   the same, but closes the orders instead of starting
import { tmpdir } from "node:os";
import { spawn } from "node:child_process";
import { readFileSync, appendFileSync, globSync, mkdirSync, mkdtempSync, writeFile, writeFileSync } from "node:fs";
const [dir, mode] = process.argv.slice(2), plug = mode === "--film-plug", join = mode === "--film-join", film = plug || join || mode === "--film", rehearse = mode === "--rehearse", count = Number(mode) || Infinity, page = "http://127.0.0.1:8790/", port = 9333;
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000));
const exe = globSync(process.env.HOME + "/.cache/ms-playwright/chromium_headless_shell-*/*/*headless*shell").sort().at(-1);
mkdirSync(dir, { recursive: true });
const browser = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(tmpdir() + "/nw-shots-")}`, "--window-size=1920,1080", "--hide-scrollbars", page], { stdio: "ignore", env: { ...process.env, TZ: "Asia/Kolkata" } });
process.on("exit", () => browser.kill());
for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => process.exit());
let tab;
for (let i = 0; !tab && i < 40; i++) { await sleep(0.5); tab = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((t) => t.find((x) => x.type === "page"), () => null); }
const ws = new WebSocket(tab.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
let id = 0, onFrame = () => {}; const waiting = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === "Page.screencastFrame") onFrame(d.params); waiting.get(d.id)?.(d.result); waiting.delete(d.id); };
const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send("Emulation.setDeviceMetricsOverride", { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
await sleep(4);
const state = () => fetch(page + "state").then((r) => r.json(), () => ({}));
const js = async (expression) => (await send("Runtime.evaluate", { expression, returnByValue: true })).result.value;
if (film || rehearse) {
  // Smooth footage: frames with their real times, so the edit can run at any speed.
  mkdirSync(dir + "/opening"); let n = 0, fps = 20;
  onFrame = (f) => {
    const name = String(++n).padStart(6, "0") + ".jpg";
    writeFile(`${dir}/opening/${name}`, Buffer.from(f.data, "base64"), () => {});
    appendFileSync(dir + "/opening/times.txt", `${name} ${f.metadata.timestamp}\n`);
    setTimeout(() => send("Page.screencastFrameAck", { sessionId: f.sessionId }), 1000 / fps);
  };
  await js(`(()=>{const c=document.createElement("div");c.id="cur";c.popover="manual";c.style.cssText="position:fixed;inset:auto;left:0;top:0;margin:0;padding:0;border:0;background:none;overflow:visible;pointer-events:none";c.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24"><path d="M4 2l15 11-7 1-4 7z" fill="#fff" stroke="#111" stroke-width="1.5"/></svg>';document.body.append(c);c.showPopover();addEventListener("mousemove",e=>{c.style.transform="translate("+e.clientX+"px,"+e.clientY+"px)"},true)})()`);
  if (plug) {
    let s = await state(); // wait until Tirion has been on one file for a few seconds
    while (!(s.phase === "running" && s.stage === "blacksmith" && Date.now() / 1000 - s.sess.t > 6)) { await sleep(1); s = await state(); }
    await js('document.getElementById("cur").remove()');
    fps = 10; await send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1920, maxHeight: 1080 });
    await sleep(8);
    const pid = Number(readFileSync("runs/nightshift.lock", "utf8").match(/\d+/)[0]), before = s.verdicts.length;
    process.kill(pid, "SIGKILL"); console.log(new Date().toISOString(), "killed crew", pid, "while fixing", s.file);
    for (let i = 0; i < 480; i++) { await sleep(1); s = await state(); if (s.verdicts?.length > before) break; }
    console.log(new Date().toISOString(), "after restart:", JSON.stringify(s.verdicts.at(-1)));
    await sleep(8); process.exit();
  }
  let x = 1100, y = 700;
  const move = async (tx, ty) => { const sx = x, sy = y; for (let i = 1; i <= 24; i++) { const k = i / 24, e = k * k * (3 - 2 * k); x = sx + (tx - sx) * e; y = sy + (ty - sy) * e; await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y }); await sleep(0.025); } };
  const click = async (sel) => {
    const [tx, ty] = await js(`(()=>{const r=document.querySelector("${sel}").getBoundingClientRect();return [r.x+r.width/2,r.y+Math.min(r.height/2,60)]})()`);
    await move(tx, ty); await sleep(0.35);
    for (const type of ["mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await sleep(0.7);
    await js(`(()=>{const c=document.getElementById("cur");c.hidePopover();c.showPopover()})()`); // keep the cursor above the dialog
  };
  await send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 1920, maxHeight: 1080 });
  await move(960, 480); await sleep(1.5);
  await click("#ord");
  if (join) { await sleep(5); await click("#cls"); }
  else {
  const orders = await js('document.getElementById("txt").value');
  await js('document.getElementById("txt").value=""'); await click("#txt");
  for (const c of orders) { await send("Input.insertText", { text: c }); await sleep(".,\n".includes(c) ? 0.16 : 0.02 + Math.random() * 0.04); }
  if (await js('document.getElementById("txt").value') !== orders) throw new Error("typing went wrong");
  await sleep(1.5); await click(rehearse ? "#cls" : "#beg"); await sleep(2);
  }
  if (rehearse) process.exit();
  fps = 8;
  for (let i = 0, off = 0; i < 1200; i++) { const p = (await state()).phase; if (p === "running") break; off = p === "stopped" ? off + 1 : 0; if (off > 40) throw new Error("the run did not start"); await sleep(0.5); }
  for (let i = 0; i < 900; i++) { const s = await state(); if (s.phase === "running" && s.verdicts?.length) break; await sleep(1); }
  await sleep(6); await send("Page.stopScreencast"); onFrame = () => {};
  await js('document.getElementById("cur").remove()');
}
for (let n = 1, off = 0, next = Date.now(); n <= count; n++) {
  const shot = await send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
  writeFileSync(`${dir}/${String(n).padStart(5, "0")}.jpg`, Buffer.from(shot.data, "base64"));
  const phase = await fetch(page + "state").then((r) => r.json()).then((s) => s.phase, () => "running");
  off = phase === "stopped" ? off + 1 : 0; if (off > 4 && count === Infinity) break; // a short stop is a restart
  next += 15000; await sleep(Math.max(0, next - Date.now()) / 1000);
}
process.exit();
