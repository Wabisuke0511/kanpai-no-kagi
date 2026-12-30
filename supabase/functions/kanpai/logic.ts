// 照合と登録の判断。DB は Store として受け取る（手元テストではメモリ上の代役を使う）
export type Kind = "verify" | "admin";
export type Store = {
  gate(kind: Kind): Promise<{ blocked: number; nextWait: number }>;
  reset(kind: Kind): Promise<void>;
  has(md: string): Promise<boolean>;
  list(): Promise<string[]>;
  add(md: string): Promise<void>;
  remove(md: string): Promise<void>;
};
export type Config = { pin?: string; number?: string };
export type Result = { status: number; body: Record<string, unknown> };

const res = (body: Record<string, unknown>, status = 200): Result => ({ status, body });

export function validMd(md: unknown): md is string {
  if (typeof md !== "string" || !/^\d{4}$/.test(md)) return false;
  const m = Number(md.slice(0, 2)), d = Number(md.slice(2));
  return m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(2000, m, 0)).getUTCDate();
}

async function same(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  return x.reduce((diff, v, i) => diff | (v ^ y[i]), 0) === 0;
}

export async function handle(input: unknown, store: Store, cfg: Config): Promise<Result> {
  const body = (input ?? {}) as Record<string, unknown>;

  if (body.action === "verify") {
    if (!cfg.number) return res({ error: "not_configured" }, 500);
    if (!validMd(body.md)) return res({ error: "bad_request" }, 400);
    const g = await store.gate("verify");
    if (g.blocked > 0) return res({ error: "wait", wait: g.blocked }, 429);
    if (!(await store.has(body.md))) return res({ ok: false, wait: g.nextWait });
    await store.reset("verify");
    return res({ ok: true, number: cfg.number });
  }

  if (body.action === "admin") {
    if (!cfg.pin) return res({ error: "pin_not_set" }, 503);
    const { pin, op, md } = body;
    if (typeof pin !== "string" || !pin || pin.length > 64) return res({ error: "bad_request" }, 400);
    if (op !== "list" && op !== "add" && op !== "delete") return res({ error: "bad_request" }, 400);
    if (op !== "list" && !validMd(md)) return res({ error: "bad_request" }, 400);
    const g = await store.gate("admin");
    if (g.blocked > 0) return res({ error: "wait", wait: g.blocked }, 429);
    if (!(await same(pin, cfg.pin))) return res({ error: "wrong_pin", wait: g.nextWait }, 401);
    await store.reset("admin");
    if (op === "add") await store.add(md as string);
    if (op === "delete") await store.remove(md as string);
    return res({ ok: true, days: await store.list() });
  }

  return res({ error: "bad_request" }, 400);
}
