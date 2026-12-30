// 手元確認用：画面と照合処理を localhost で動かす（DB はメモリ上の代役、値はテスト用）
//   node tools/dev-server.mjs  → http://localhost:3464
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { handle } from "../supabase/functions/kanpai/logic.ts";
import { memoryStore } from "./memory-store.mjs";

const store = memoryStore();
const cfg = { pin: process.env.TEST_PIN ?? "000000", number: process.env.TEST_NUMBER ?? "123" };

createServer(async (req, res) => {
  if (req.url === "/api" && req.method === "POST") {
    let raw = "";
    for await (const c of req) raw += c;
    const r = await handle(JSON.parse(raw), store, cfg);
    res.writeHead(r.status, { "Content-Type": "application/json" }).end(JSON.stringify(r.body));
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end(await readFile(new URL(req.url.startsWith("/preview") ? "../preview/index.html" : "../index.html", import.meta.url)));
}).listen(Number(process.env.PORT ?? 3464), "127.0.0.1", () => console.log("http://localhost:3464"));
