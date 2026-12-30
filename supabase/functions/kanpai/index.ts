// 乾杯の鍵：照合・登録の受け口
//  Secrets: KANPAI_NUMBER（表示する数字）, KANPAI_PIN（隠し設定の暗証番号）
import { createClient } from "npm:@supabase/supabase-js@2";
import { handle, type Store } from "./logic.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function makeStore(): Store {
  const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const ok = <T extends { error: unknown }>(r: T) => {
    if (r.error) throw r.error;
    return r;
  };
  return {
    async gate(kind) {
      const row = ok(await db.rpc("kanpai_gate", { p_kind: kind }).single()).data as { blocked: number; next_wait: number };
      return { blocked: row.blocked, nextWait: row.next_wait };
    },
    async reset(kind) { ok(await db.from("kanpai_throttle").delete().eq("kind", kind)); },
    async has(md) { return ok(await db.from("kanpai_days").select("md").eq("md", md)).data!.length > 0; },
    async list() { return ok(await db.from("kanpai_days").select("md").order("md")).data!.map((r) => r.md as string); },
    async add(md) { ok(await db.from("kanpai_days").upsert({ md })); },
    async remove(md) { ok(await db.from("kanpai_days").delete().eq("md", md)); },
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "bad_request" }, 405);
  try {
    const body = await req.json().catch(() => null);
    const r = await handle(body, makeStore(), {
      pin: Deno.env.get("KANPAI_PIN"),
      number: Deno.env.get("KANPAI_NUMBER"),
    });
    return json(r.body, r.status);
  } catch (e) {
    console.error(e);
    return json({ error: "internal" }, 500);
  }
});
