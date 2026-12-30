// node --test tools/logic.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { handle, validMd } from "../supabase/functions/kanpai/logic.ts";
import { memoryStore } from "./memory-store.mjs";

const cfg = { pin: "000000", number: "123" };
function setup() {
  let t = 1_000_000;
  const store = memoryStore(() => t);
  return {
    store,
    pass: (s) => (t += s * 1000),
    verify: (md) => handle({ action: "verify", md }, store, cfg),
    admin: (op, md, pin = cfg.pin) => handle({ action: "admin", op, md, pin }, store, cfg),
  };
}

test("月日の形式", () => {
  for (const ok of ["0101", "0229", "1231"]) assert.equal(validMd(ok), true, ok);
  for (const ng of ["0000", "0230", "0431", "1301", "101", 101, null]) assert.equal(validMd(ng), false, String(ng));
});

test("登録 → 照合 → 削除", async () => {
  const a = setup();
  assert.deepEqual((await a.admin("add", "0515")).body.days, ["0515"]);
  assert.deepEqual((await a.verify("0515")).body, { ok: true, number: "123" });
  assert.deepEqual((await a.verify("0516")).body, { ok: false, wait: 0 });
  assert.deepEqual((await a.admin("delete", "0515")).body.days, []);
  assert.equal((await a.verify("0515")).body.ok, false);
});

test("連続失敗の待ち時間。待ち中は正しい日付でも受け付けない", async () => {
  const a = setup();
  await a.admin("add", "0515");
  const waits = [];
  for (let i = 0; i < 8; i++) {
    const r = await a.verify("0101");
    waits.push(r.body.wait);
    a.pass(r.body.wait);
  }
  assert.deepEqual(waits, [0, 0, 0, 5, 10, 30, 60, 60]);
  await a.verify("0101");
  const blocked = await a.verify("0515");
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.number, undefined);
  a.pass(60);
  assert.equal((await a.verify("0515")).body.ok, true);
  assert.equal((await a.verify("0101")).body.wait, 0, "成功で回数が戻る");
});

test("暗証番号が違うと何もできず、待ち時間がつく", async () => {
  const a = setup();
  for (let i = 0; i < 4; i++) assert.equal((await a.admin("add", "0515", "999999")).status, 401);
  assert.equal((await a.admin("list")).status, 429);
  assert.deepEqual(await a.store.list(), []);
});

test("暗証番号が未設定なら隠し設定は使えない", async () => {
  const r = await handle({ action: "admin", op: "list", pin: "x" }, memoryStore(), { number: "123" });
  assert.equal(r.body.error, "pin_not_set");
});
