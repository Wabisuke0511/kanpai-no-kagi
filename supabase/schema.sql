-- 乾杯の鍵：専用テーブル（名前はすべて kanpai_ で始める。既存テーブルには触れない）
create table if not exists public.kanpai_days (
  md text primary key check (md ~ '^[0-9]{4}$')   -- 月日だけ（例 0131）
);

create table if not exists public.kanpai_throttle (
  kind         text primary key check (kind in ('verify', 'admin')),
  fails        int not null default 0,
  last_at      timestamptz not null default now(),
  locked_until timestamptz not null default now()
);

-- サーバー（service_role）だけが読み書きする。ポリシーは作らない
alter table public.kanpai_days     enable row level security;
alter table public.kanpai_throttle enable row level security;
revoke all on public.kanpai_days, public.kanpai_throttle from anon, authenticated;
grant all on public.kanpai_days, public.kanpai_throttle to service_role;

-- 試行の受付。同時に連打されても1件ずつ数える。
-- blocked > 0 なら待ち時間中。0 なら受け付け、失敗として先に数える（成功したら行を消す）。
create or replace function public.kanpai_gate(p_kind text)
returns table (blocked int, next_wait int)
language plpgsql set search_path = public as $$
declare r kanpai_throttle; n int; w int;
begin
  insert into kanpai_throttle (kind) values (p_kind) on conflict (kind) do nothing;
  select * into r from kanpai_throttle t where t.kind = p_kind for update;
  if r.locked_until > clock_timestamp() then
    return query select ceil(extract(epoch from r.locked_until - clock_timestamp()))::int, 0;
    return;
  end if;
  n := case when r.last_at < clock_timestamp() - interval '1 hour' then 1 else r.fails + 1 end;
  w := case when n <= 3 then 0 when n = 4 then 5 when n = 5 then 10 when n = 6 then 30 else 60 end;
  update kanpai_throttle t
     set fails = n, last_at = clock_timestamp(), locked_until = clock_timestamp() + make_interval(secs => w)
   where t.kind = p_kind;
  return query select 0, w;
end $$;

revoke execute on function public.kanpai_gate(text) from public, anon, authenticated;
grant execute on function public.kanpai_gate(text) to service_role;
