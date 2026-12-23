// Uses the running app like a person: opens every page, saves the forms and checks what comes back.
"use strict";
const assert = require("assert");
const http = require("http");
const querystring = require("querystring");

let cookie = "";
function ask(method, path, form) {
    const body = form ? querystring.stringify(form) : "";
    const headers = { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) };
    return new Promise((resolve, reject) => {
        const req = http.request(process.env.BASE_URL + path, { method, headers }, (res) => {
            let text = "";
            res.on("data", (part) => { text += part; });
            res.on("end", () => {
                const set = res.headers["set-cookie"];
                if (set) { cookie = set.map((c) => c.split(";")[0]).join("; "); }
                resolve({ status: res.statusCode, to: res.headers.location, text });
            });
        });
        req.on("error", reject);
        req.end(body);
    });
}
const get = (path) => ask("GET", path);
const post = (path, form) => ask("POST", path, form);
const login = (userName, password) => { cookie = ""; return post("/login", { userName, password }); };

describe("login and signup", () => {
    it("sends strangers to the login page", async () => {
        cookie = "";
        for (const page of ["/dashboard", "/profile", "/contributions", "/memos"]) { assert.strictEqual((await get(page)).to, "/login", page); }
    });
    it("refuses a wrong password and an unknown name", async () => {
        assert.ok(/Invalid password/.test((await login("user1", "wrong")).text));
        assert.ok(/Invalid username/.test((await login("nobody", "wrong")).text));
    });
    const person = { userName: "samwell", firstName: "Samwell", lastName: "Tarly", password: "Oldtown_123", verify: "Oldtown_123" };
    it("refuses a bad email", async () => {
        cookie = "";
        assert.ok(/Invalid email address/.test((await post("/signup", Object.assign({ email: "no-at-sign" }, person))).text));
    });
    it("signs up with a real email", async () => {
        cookie = "";
        const res = await post("/signup", Object.assign({ email: "a@b.com" }, person));
        assert.ok(!/Invalid email/.test(res.text));
        assert.ok(/Samwell/.test(res.text + (await get("/dashboard")).text));
    });
});

describe("pages of a user", () => {
    before(async () => { assert.strictEqual((await login("user1", process.env.USER1_PW)).to, "/dashboard"); });
    it("opens the pages", async () => {
        for (const page of ["/", "/dashboard", "/profile", "/contributions", "/memos", "/research", "/tutorial", "/tutorial/a1"]) { assert.strictEqual((await get(page)).status, 200, page); }
    });
    const profile = { firstName: "John", lastName: "Snow", ssn: "123", dob: "1990-01-01", address: "Wall", bankAcc: "1", bankRouting: "123456#" };
    it("saves the profile", async () => { assert.ok(/updated successfully/i.test((await post("/profile", profile)).text)); });
    it("refuses a wrong bank routing number", async () => {
        assert.ok(/Bank Routing number does not comply/i.test((await post("/profile", Object.assign({}, profile, { bankRouting: "abc" }))).text));
    });
    it("saves contributions", async () => { assert.ok(/updated successfully/i.test((await post("/contributions", { preTax: "5", afterTax: "6", roth: "7" })).text)); });
    it("refuses text and too much as contribution", async () => {
        assert.ok(/Invalid contribution percentages/i.test((await post("/contributions", { preTax: "process.exit()", afterTax: "1", roth: "1" })).text));
        assert.ok(/cannot exceed 30/i.test((await post("/contributions", { preTax: "20", afterTax: "20", roth: "20" })).text));
    });
    it("shows the allocations", async () => { assert.strictEqual((await get("/allocations/2?threshold=1")).status, 200); });
    it("adds a memo", async () => { await post("/memos", { memo: "Winter is coming" }); assert.ok(/Winter is coming/.test((await get("/memos")).text)); });
    it("research refuses a symbol with special characters", async () => {
        const res = await get("/research?symbol=%3Cscript%3E");
        assert.strictEqual(res.status, 400);
        assert.strictEqual(res.text, "Invalid stock symbol");
    });
    it("research accepts a normal symbol", async () => { assert.ok(/stock information you requested/.test((await get("/research?symbol=AAPL")).text)); });
    it("goes to known lessons only", async () => {
        assert.strictEqual((await get("/learn?url=/dashboard")).to, "/dashboard");
        const link = /href="(\/learn\?url=[^"]+)"/.exec((await get("/dashboard")).text)[1];
        assert.strictEqual((await get(link)).to, link.split("url=")[1]);
        assert.ok(!/evil/.test((await get("/learn?url=https://evil.example")).to));
    });
    it("logs out", async () => { assert.strictEqual((await get("/logout")).to, "/"); assert.strictEqual((await get("/dashboard")).to, "/login"); });
});

describe("benefits", () => {
    it("lets the admin change a start date", async () => {
        await login("admin", process.env.ADMIN_PW);
        assert.strictEqual((await get("/benefits")).status, 200);
        assert.ok(/updated successfully/i.test((await post("/benefits", { userId: "2", benefitStartDate: "2030-01-01" })).text));
    });
});

describe("database reset", () => {
    it("says so when the database is down", (done) => {
        const env = Object.assign({}, process.env, { MONGODB_URI: "mongodb://127.0.0.1:1/none" });
        require("child_process").execFile("npx", ["nyc", "--silent", "--no-clean", "grunt", "db-reset"], { env }, (err, out) => {
            assert.ok(/db-reset:[^]*Command failed/.test(out), out);
            assert.ok(!/reset performed successfully/.test(out));
            done();
        });
    });
});
