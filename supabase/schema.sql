-- =====================================================================
-- 台灣水電冒險記 v0.2 — Supabase 完整資料庫與即時多人設定腳本
-- 使用方式：
-- 1. 登入 Supabase Dashboard -> 左側點選「SQL Editor」->「New query」
-- 2. 全選貼上本檔案全部內容，按下右下角「Run」執行一次即可完成建表！
-- =====================================================================

-- 1. 玩家個人檔案與雲端存檔表（兼作全服 100 人戰力排行榜來源）
create table if not exists public.player_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  hero_name text not null default '阿明師傅',
  class_id text not null default 'engineer',
  element text not null default 'neutral',
  birth_district text not null default 'wuri',
  level integer not null default 1,
  power integer not null default 100,
  defeated_bosses_count integer not null default 0,
  save_data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_player_profiles_power on public.player_profiles (power desc);

alter table public.player_profiles enable row level security;

drop policy if exists "Anyone can read leaderboard profiles" on public.player_profiles;
create policy "Anyone can read leaderboard profiles"
  on public.player_profiles for select
  using (true);

drop policy if exists "Players can insert own profile" on public.player_profiles;
create policy "Players can insert own profile"
  on public.player_profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "Players can update own profile" on public.player_profiles;
create policy "Players can update own profile"
  on public.player_profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 建立公開排行榜 View（避免直接暴露其他玩家的完整 save_data JSON）
create or replace view public.leaderboard_top100 as
select
  id,
  hero_name,
  class_id,
  element,
  birth_district,
  level,
  power,
  defeated_bosses_count,
  updated_at
from public.player_profiles
order by power desc, level desc
limit 100;

grant select on public.leaderboard_top100 to anon, authenticated;

-- 2. 全服即時聊天室（台中頻道／世界頻道／系統戰報）
create table if not exists public.world_chat (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  sender_name text not null,
  class_id text not null default 'engineer',
  channel text not null default 'taichung' check (channel in ('taichung', 'world', 'system')),
  message text not null check (char_length(message) between 1 and 240),
  created_at timestamptz not null default now()
);

create index if not exists idx_world_chat_created on public.world_chat (created_at desc);

alter table public.world_chat enable row level security;

drop policy if exists "Anyone can read world chat" on public.world_chat;
create policy "Anyone can read world chat"
  on public.world_chat for select
  using (true);

drop policy if exists "Authenticated players can send chat" on public.world_chat;
create policy "Authenticated players can send chat"
  on public.world_chat for insert
  to authenticated
  with check (auth.uid() = user_id);

-- 3. 水電案場搶奪戰（傲視天地經典玩法：8 大高利潤案場佔領、每小時產銀幣、搶奪與復仇）
create table if not exists public.site_occupations (
  site_key text primary key,
  site_name text not null,
  district_name text not null,
  description text not null default '',
  hourly_silver integer not null default 120,
  min_level integer not null default 1,
  holder_id uuid references auth.users(id) on delete set null,
  holder_name text,
  holder_class text,
  holder_element text,
  holder_level integer not null default 1,
  holder_power integer not null default 150,
  occupied_at timestamptz not null default now(),
  last_claimed_at timestamptz not null default now(),
  shield_until timestamptz
);

alter table public.site_occupations enable row level security;

drop policy if exists "Anyone can read site occupations" on public.site_occupations;
create policy "Anyone can read site occupations"
  on public.site_occupations for select
  using (true);

drop policy if exists "Authenticated players can update site occupations" on public.site_occupations;
create policy "Authenticated players can update site occupations"
  on public.site_occupations for update
  to authenticated
  using (true)
  with check (true);

-- 4. 案場搶奪與復仇戰報表
create table if not exists public.plunder_logs (
  id bigint generated always as identity primary key,
  site_key text not null references public.site_occupations(site_key) on delete cascade,
  site_name text not null,
  attacker_id uuid references auth.users(id) on delete set null,
  attacker_name text not null,
  attacker_power integer not null default 0,
  defender_id uuid references auth.users(id) on delete set null,
  defender_name text not null,
  defender_power integer not null default 0,
  attacker_won boolean not null default false,
  silver_looted integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_plunder_logs_created on public.plunder_logs (created_at desc);

alter table public.plunder_logs enable row level security;

drop policy if exists "Anyone can read plunder logs" on public.plunder_logs;
create policy "Anyone can read plunder logs"
  on public.plunder_logs for select
  using (true);

drop policy if exists "Authenticated players can insert plunder logs" on public.plunder_logs;
create policy "Authenticated players can insert plunder logs"
  on public.plunder_logs for insert
  to authenticated
  with check (auth.uid() = attacker_id);

-- 5. 預先建立 8 大台中高利潤水電搶奪案場
insert into public.site_occupations (
  site_key, site_name, district_name, description, hourly_silver, min_level,
  holder_name, holder_class, holder_element, holder_level, holder_power
) values
  ('plunder_wuri_hsr', '烏日高鐵站務配電主機房', '烏日區', '高鐵站核心變電維護案場，穩定產出工地銀幣。', 180, 1, '烏日工班・阿榮師', 'engineer', 'fire', 5, 420),
  ('plunder_qingshui_port', '台中港離岸風電升壓站', '清水區', '海線高壓電纜專案，收益優渥但風浪強勁。', 240, 5, '海線業務・米雪', 'sales', 'water', 10, 820),
  ('plunder_fengyuan_wood', '豐原精密機械園區水泵站', '豐原區', '大型工業冷卻水路維護，司機最愛的重裝案場。', 300, 10, '豐原十噸・阿雄哥', 'driver', 'earth', 15, 1350),
  ('plunder_xinshe_flower', '新社花海全區照明總控箱', '新社區', '山城景觀光影控制中心，暗藏豐厚加班津貼。', 360, 15, '新社總務・佩琪', 'assistant', 'light', 20, 1950),
  ('plunder_fengjia_grid', '逢甲夜市超高負載配電盤', '西屯區', '每晚用電尖峰搶修不斷，銀幣回報極高！', 480, 25, '逢甲快修・電火阿宏', 'engineer', 'wind', 30, 3200),
  ('plunder_opera_weak', '七期國家歌劇院弱電中樞', '西屯區', '頂級豪宅區精裝弱電標案，全服高手必爭之地。', 620, 40, '七期女王・佳佳', 'sales', 'dark', 45, 5200),
  ('plunder_ctsp_cleanroom', '中科晶圓廠無塵室特氣管路', '大雅區', '半導體無塵室高純度不銹鋼管線，天價工程款！', 800, 60, '中科統包・陳董事長', 'driver', 'light', 65, 8400),
  ('plunder_dome_hub', '台中巨蛋聯合總能源中樞', '北屯區', '全台中最高規格地標級案場，稱霸全服百人榜！', 1100, 80, '巨蛋總監・林董', 'assistant', 'fire', 85, 12800)
on conflict (site_key) do nothing;

-- 6. 開啟 Supabase Realtime（讓全服聊天室與案場搶奪即時推送）
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'world_chat'
  ) then
    alter publication supabase_realtime add table public.world_chat;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'site_occupations'
  ) then
    alter publication supabase_realtime add table public.site_occupations;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'plunder_logs'
  ) then
    alter publication supabase_realtime add table public.plunder_logs;
  end if;
end $$;

-- 7. 寫入一則歡迎系統訊息
insert into public.world_chat (sender_name, class_id, channel, message)
select '系統總管', 'assistant', 'system', '🎉 歡迎來到《台灣水電冒險記 v0.2 雲端正式服》！帳號登入支援跨裝置自動存檔，全服 100 人即時聊天與水電案場搶奪戰正式開打！'
where not exists (select 1 from public.world_chat limit 1);

-- 8. 明確授予 anon 與 authenticated 必要資料表權限（相容新版 Supabase 預設嚴格權限）
grant usage on schema public to anon, authenticated;
grant select, insert, update on public.player_profiles to authenticated;
grant select on public.leaderboard_top100 to anon, authenticated;
grant select on public.world_chat to anon, authenticated;
grant insert on public.world_chat to authenticated;
grant select on public.site_occupations to anon, authenticated;
grant update on public.site_occupations to authenticated;
grant select on public.plunder_logs to anon, authenticated;
grant insert on public.plunder_logs to authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

