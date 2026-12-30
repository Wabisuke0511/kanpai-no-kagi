// schema.sql の kanpai_gate と同じ規則のメモリ版
export function memoryStore(now = () => Date.now()) {
  const days = new Set(), th = {};
  return {
    async gate(kind) {
      const r = (th[kind] ??= { fails: 0, last: now(), until: now() });
      if (r.until > now()) return { blocked: Math.ceil((r.until - now()) / 1000), nextWait: 0 };
      r.fails = r.last < now() - 3600_000 ? 1 : r.fails + 1;
      const w = r.fails <= 3 ? 0 : [5, 10, 30][r.fails - 4] ?? 60;
      r.last = now();
      r.until = now() + w * 1000;
      return { blocked: 0, nextWait: w };
    },
    async reset(kind) { delete th[kind]; },
    async has(md) { return days.has(md); },
    async list() { return [...days].sort(); },
    async add(md) { days.add(md); },
    async remove(md) { days.delete(md); },
  };
}
