import { RealtimeChannel } from '@supabase/supabase-js';
import { getElementMultiplier } from '../data/elements';
import { calcUnitFullStats, calcUnitPower } from '../engine/formulas';
import { migrateGameState } from '../store/gameStore';
import { ClassId, DistrictId, ElementId, GameState } from '../types/game';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';

export interface CloudUser {
  id: string;
  email: string;
}

export interface LeaderboardEntry {
  id: string;
  hero_name: string;
  class_id: ClassId;
  element: ElementId;
  birth_district: DistrictId;
  level: number;
  power: number;
  defeated_bosses_count: number;
  updated_at: string;
}

export interface CloudChatMessage {
  id: string;
  user_id?: string | null;
  sender_name: string;
  class_id: ClassId;
  channel: 'taichung' | 'world' | 'system';
  message: string;
  created_at: string;
}

export interface SiteOccupation {
  site_key: string;
  site_name: string;
  district_name: string;
  description: string;
  hourly_silver: number;
  min_level: number;
  holder_id: string | null;
  holder_name: string | null;
  holder_class: ClassId | null;
  holder_element: ElementId | null;
  holder_level: number;
  holder_power: number;
  occupied_at: string;
  last_claimed_at: string;
  shield_until: string | null;
}

export interface PlunderLog {
  id: string;
  site_key: string;
  site_name: string;
  attacker_id: string | null;
  attacker_name: string;
  attacker_power: number;
  defender_id: string | null;
  defender_name: string;
  defender_power: number;
  attacker_won: boolean;
  silver_looted: number;
  created_at: string;
}

export interface RaidResult {
  won: boolean;
  silverLooted: number;
  summary: string;
  updatedSite?: SiteOccupation;
  log?: PlunderLog;
  error?: string;
}

const LOCAL_SITES_KEY = 'taiwan_mep_plunder_sites_v02';
const LOCAL_LOGS_KEY = 'taiwan_mep_plunder_logs_v02';

export function createDefaultPlunderSites(): SiteOccupation[] {
  const now = new Date().toISOString();
  return [
    {
      site_key: 'plunder_wuri_hsr',
      site_name: '烏日高鐵站務配電主機房',
      district_name: '烏日區',
      description: '高鐵站核心變電維護案場，穩定產出工地銀幣。',
      hourly_silver: 180,
      min_level: 1,
      holder_id: null,
      holder_name: '烏日工班・阿榮師',
      holder_class: 'engineer',
      holder_element: 'fire',
      holder_level: 3,
      holder_power: 280,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_qingshui_port',
      site_name: '台中港離岸風電升壓站',
      district_name: '清水區',
      description: '海線高壓電纜專案，收益優渥但風浪強勁。',
      hourly_silver: 240,
      min_level: 5,
      holder_id: null,
      holder_name: '海線業務・米雪',
      holder_class: 'sales',
      holder_element: 'water',
      holder_level: 8,
      holder_power: 680,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_fengyuan_wood',
      site_name: '豐原精密機械園區水泵站',
      district_name: '豐原區',
      description: '大型工業冷卻水路維護，司機最愛的重裝案場。',
      hourly_silver: 300,
      min_level: 10,
      holder_id: null,
      holder_name: '豐原十噸・阿雄哥',
      holder_class: 'driver',
      holder_element: 'earth',
      holder_level: 15,
      holder_power: 1280,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_xinshe_flower',
      site_name: '新社花海全區照明總控箱',
      district_name: '新社區',
      description: '山城景觀光影控制中心，暗藏豐厚加班津貼。',
      hourly_silver: 360,
      min_level: 15,
      holder_id: null,
      holder_name: '新社總務・佩琪',
      holder_class: 'assistant',
      holder_element: 'light',
      holder_level: 20,
      holder_power: 1950,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_fengjia_grid',
      site_name: '逢甲夜市超高負載配電盤',
      district_name: '西屯區',
      description: '每晚用電尖峰搶修不斷，銀幣回報極高！',
      hourly_silver: 480,
      min_level: 25,
      holder_id: null,
      holder_name: '逢甲快修・電火阿宏',
      holder_class: 'engineer',
      holder_element: 'wind',
      holder_level: 30,
      holder_power: 3200,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_opera_weak',
      site_name: '七期國家歌劇院弱電中樞',
      district_name: '西屯區',
      description: '頂級豪宅區精裝弱電標案，全服高手必爭之地。',
      hourly_silver: 620,
      min_level: 40,
      holder_id: null,
      holder_name: '七期女王・佳佳',
      holder_class: 'sales',
      holder_element: 'dark',
      holder_level: 45,
      holder_power: 5200,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_ctsp_cleanroom',
      site_name: '中科晶圓廠無塵室特氣管路',
      district_name: '大雅區',
      description: '半導體無塵室高純度不銹鋼管線，天價工程款！',
      hourly_silver: 800,
      min_level: 60,
      holder_id: null,
      holder_name: '中科統包・陳董事長',
      holder_class: 'driver',
      holder_element: 'light',
      holder_level: 65,
      holder_power: 8400,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
    {
      site_key: 'plunder_dome_hub',
      site_name: '台中巨蛋聯合總能源中樞',
      district_name: '北屯區',
      description: '全台中最高規格地標級案場，稱霸全服百人榜！',
      hourly_silver: 1100,
      min_level: 80,
      holder_id: null,
      holder_name: '巨蛋總監・林董',
      holder_class: 'assistant',
      holder_element: 'fire',
      holder_level: 85,
      holder_power: 12800,
      occupied_at: now,
      last_claimed_at: now,
      shield_until: null,
    },
  ];
}

export function calcPartyPowerFromState(state: GameState): number {
  return state.gridPlacements.reduce((sum, p) => {
    const u = state.roster.find((r) => r.id === p.unitId);
    if (!u) return sum;
    return sum + calcUnitPower(calcUnitFullStats(u, state.bag, state.selectedFormationId, p.col).total);
  }, 0);
}

// =========================================================================
// Auth 帳號登入／註冊／登出
// =========================================================================

export async function getCurrentCloudUser(): Promise<CloudUser | null> {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data } = await client.auth.getUser();
  if (!data.user) return null;
  return { id: data.user.id, email: data.user.email ?? 'player' };
}

export function subscribeAuthChanges(cb: (user: CloudUser | null) => void): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const {
    data: { subscription },
  } = client.auth.onAuthStateChange((_event, session) => {
    if (session?.user) {
      cb({ id: session.user.id, email: session.user.email ?? 'player' });
    } else {
      cb(null);
    }
  });
  return () => subscription.unsubscribe();
}

export async function signUpWithEmail(
  email: string,
  password: string
): Promise<{ user: CloudUser | null; needsEmailConfirm?: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { user: null, error: '尚未設定 Supabase 雲端連線' };
  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
  });
  if (error) return { user: null, error: translateAuthError(error.message) };
  if (data.user && !data.session) {
    return {
      user: null,
      needsEmailConfirm: true,
      error: '註冊成功！請至信箱點擊確認信連結（或在 Supabase Auth 設定關閉 Confirm Email 即可免收信秒登）。',
    };
  }
  if (!data.user) return { user: null, error: '無法建立帳號，請稍後再試' };
  return { user: { id: data.user.id, email: data.user.email ?? email } };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<{ user: CloudUser | null; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { user: null, error: '尚未設定 Supabase 雲端連線' };
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) return { user: null, error: translateAuthError(error.message) };
  if (!data.user) return { user: null, error: '登入失敗，請檢查帳密' };
  return { user: { id: data.user.id, email: data.user.email ?? email } };
}

export async function signOutCloud(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
}

function translateAuthError(msg: string): string {
  const low = msg.toLowerCase();
  if (low.includes('invalid login credentials')) return 'Email 或密碼錯誤，請再確認一次';
  if (low.includes('user already registered')) return '此 Email 已經註冊過，請改用「登入」分頁';
  if (low.includes('password should be at least')) return '密碼至少需要 6 個字元';
  if (low.includes('email not confirmed')) return '此帳號尚未完成信箱驗證，請先收信確認（或在 Supabase 關閉 Confirm email）';
  if (low.includes('invalid email')) return 'Email 格式不正確';
  return msg;
}

// =========================================================================
// 雲端存檔同步（player_profiles）
// =========================================================================

export async function uploadCloudSave(
  userId: string,
  state: GameState
): Promise<{ ok: boolean; updatedAt?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: '未連線雲端' };
  const hero = state.roster.find((u) => u.isHero) ?? state.roster[0];
  if (!hero) return { ok: false, error: '找不到主角資料' };

  const power = calcPartyPowerFromState(state);
  const now = new Date().toISOString();

  // 雲端存檔去除龐大且即時的聊天紀錄以節省流量
  const compactSave: GameState = {
    ...state,
    recentChat: state.recentChat.slice(-20),
  };

  const { error } = await client.from('player_profiles').upsert(
    {
      id: userId,
      hero_name: hero.name,
      class_id: hero.classId,
      element: hero.element,
      birth_district: hero.birthDistrict,
      level: hero.level,
      power,
      defeated_bosses_count: state.defeatedBosses.length,
      save_data: compactSave,
      updated_at: now,
    },
    { onConflict: 'id' }
  );

  if (error) return { ok: false, error: error.message };
  return { ok: true, updatedAt: now };
}

export async function downloadCloudSave(
  userId: string
): Promise<{ saveData: GameState | null; updatedAt?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { saveData: null, error: '未連線雲端' };

  const { data, error } = await client
    .from('player_profiles')
    .select('save_data, updated_at')
    .eq('id', userId)
    .maybeSingle();

  if (error) return { saveData: null, error: error.message };
  if (!data?.save_data) return { saveData: null };

  const migrated = migrateGameState(data.save_data as GameState);
  return { saveData: migrated, updatedAt: data.updated_at as string | undefined };
}

// =========================================================================
// 全服 100 人戰力排行榜
// =========================================================================

export async function fetchLeaderboardTop100(): Promise<{
  entries: LeaderboardEntry[];
  isLive: boolean;
  error?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { entries: [], isLive: false };

  const { data, error } = await client
    .from('leaderboard_top100')
    .select('id, hero_name, class_id, element, birth_district, level, power, defeated_bosses_count, updated_at')
    .order('power', { ascending: false })
    .limit(100);

  if (error) return { entries: [], isLive: false, error: error.message };
  return { entries: (data ?? []) as LeaderboardEntry[], isLive: true };
}

// =========================================================================
// 100 人即時世界聊天室（Realtime + Presence）
// =========================================================================

export async function fetchRecentWorldChat(limit = 60): Promise<CloudChatMessage[]> {
  const client = getSupabaseClient();
  if (!client) return [];

  const { data, error } = await client
    .from('world_chat')
    .select('id, user_id, sender_name, class_id, channel, message, created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return [];
  return (data as Array<Record<string, unknown>>)
    .map((row) => ({
      id: String(row.id),
      user_id: (row.user_id as string | null) ?? null,
      sender_name: String(row.sender_name ?? '水電職人'),
      class_id: (row.class_id as ClassId) ?? 'engineer',
      channel: (row.channel as 'taichung' | 'world' | 'system') ?? 'taichung',
      message: String(row.message ?? ''),
      created_at: String(row.created_at ?? new Date().toISOString()),
    }))
    .reverse();
}

export async function sendWorldChat(params: {
  userId: string;
  senderName: string;
  classId: ClassId;
  channel: 'taichung' | 'world' | 'system';
  message: string;
}): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: '尚未連線雲端' };
  const text = params.message.trim().slice(0, 240);
  if (!text) return { ok: false, error: '訊息不可空白' };

  const { error } = await client.from('world_chat').insert({
    user_id: params.userId,
    sender_name: params.senderName,
    class_id: params.classId,
    channel: params.channel,
    message: text,
  });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export function subscribeRealtimeMultiplayer(options: {
  presenceKey: string;
  heroName: string;
  onNewChat: (msg: CloudChatMessage) => void;
  onOnlineCount: (count: number) => void;
  onSiteUpdate?: (site: SiteOccupation) => void;
}): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};

  const channel: RealtimeChannel = client.channel('taichung_mep_live_v02', {
    config: { presence: { key: options.presenceKey } },
  });

  channel
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'world_chat' },
      (payload) => {
        const row = payload.new as Record<string, unknown>;
        options.onNewChat({
          id: String(row.id),
          user_id: (row.user_id as string | null) ?? null,
          sender_name: String(row.sender_name ?? '職人'),
          class_id: (row.class_id as ClassId) ?? 'engineer',
          channel: (row.channel as 'taichung' | 'world' | 'system') ?? 'taichung',
          message: String(row.message ?? ''),
          created_at: String(row.created_at ?? new Date().toISOString()),
        });
      }
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'site_occupations' },
      (payload) => {
        if (options.onSiteUpdate) {
          options.onSiteUpdate(payload.new as SiteOccupation);
        }
      }
    )
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState();
      const online = Object.keys(state).length;
      options.onOnlineCount(Math.max(1, online));
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        await channel.track({
          hero: options.heroName,
          online_at: new Date().toISOString(),
        });
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}

// =========================================================================
// 水電案場搶奪戰（同時支援 Supabase 真人連線 & 本機離線預覽模擬）
// =========================================================================

function loadLocalSites(): SiteOccupation[] {
  try {
    const raw = localStorage.getItem(LOCAL_SITES_KEY);
    if (!raw) {
      const defaults = createDefaultPlunderSites();
      localStorage.setItem(LOCAL_SITES_KEY, JSON.stringify(defaults));
      return defaults;
    }
    const parsed = JSON.parse(raw) as SiteOccupation[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : createDefaultPlunderSites();
  } catch {
    return createDefaultPlunderSites();
  }
}

function saveLocalSites(sites: SiteOccupation[]): void {
  try {
    localStorage.setItem(LOCAL_SITES_KEY, JSON.stringify(sites));
  } catch {
    // ignore
  }
}

function loadLocalLogs(): PlunderLog[] {
  try {
    const raw = localStorage.getItem(LOCAL_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as PlunderLog[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveLocalLogs(logs: PlunderLog[]): void {
  try {
    localStorage.setItem(LOCAL_LOGS_KEY, JSON.stringify(logs.slice(0, 40)));
  } catch {
    // ignore
  }
}

export function calcPendingSiteSilver(site: SiteOccupation, nowMs = Date.now()): number {
  const lastMs = new Date(site.last_claimed_at || site.occupied_at).getTime();
  if (Number.isNaN(lastMs)) return 0;
  const elapsedHours = Math.max(0, Math.min(12, (nowMs - lastMs) / 3600000));
  return Math.floor(elapsedHours * site.hourly_silver);
}

export function isSiteShielded(site: SiteOccupation, nowMs = Date.now()): boolean {
  if (!site.shield_until) return false;
  return new Date(site.shield_until).getTime() > nowMs;
}

export async function fetchSiteOccupations(): Promise<{ sites: SiteOccupation[]; isLive: boolean }> {
  const client = getSupabaseClient();
  if (!client) {
    return { sites: loadLocalSites(), isLive: false };
  }
  const { data, error } = await client
    .from('site_occupations')
    .select('*')
    .order('min_level', { ascending: true });

  if (error || !data || data.length === 0) {
    return { sites: loadLocalSites(), isLive: false };
  }
  return { sites: data as SiteOccupation[], isLive: true };
}

export async function fetchPlunderLogs(limit = 30): Promise<PlunderLog[]> {
  const client = getSupabaseClient();
  if (!client) return loadLocalLogs();

  const { data, error } = await client
    .from('plunder_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error || !data) return loadLocalLogs();
  return (data as Array<Record<string, unknown>>).map((row) => ({
    id: String(row.id),
    site_key: String(row.site_key),
    site_name: String(row.site_name),
    attacker_id: (row.attacker_id as string | null) ?? null,
    attacker_name: String(row.attacker_name ?? '神秘職人'),
    attacker_power: Number(row.attacker_power ?? 0),
    defender_id: (row.defender_id as string | null) ?? null,
    defender_name: String(row.defender_name ?? '原駐守者'),
    defender_power: Number(row.defender_power ?? 0),
    attacker_won: Boolean(row.attacker_won),
    silver_looted: Number(row.silver_looted ?? 0),
    created_at: String(row.created_at ?? new Date().toISOString()),
  }));
}

export async function collectSiteSilver(params: {
  site: SiteOccupation;
  actorId: string;
}): Promise<{ silverEarned: number; updatedSite?: SiteOccupation; error?: string }> {
  const { site, actorId } = params;
  if (site.holder_id !== actorId) {
    return { silverEarned: 0, error: '只有目前駐守此案場的本人可以領取銀幣收益！' };
  }

  const pending = calcPendingSiteSilver(site);
  // 若剛佔領不到幾分鐘也提供保底 10 銀幣巡檢費（避免測試時總是顯示 0）
  const silverEarned = Math.max(pending, 10);
  const nowIso = new Date().toISOString();

  const client = getSupabaseClient();
  if (client && isSupabaseConfigured() && actorId !== 'local-hero') {
    const { data, error } = await client
      .from('site_occupations')
      .update({ last_claimed_at: nowIso })
      .eq('site_key', site.site_key)
      .eq('holder_id', actorId)
      .select('*')
      .single();

    if (error) return { silverEarned: 0, error: error.message };
    return { silverEarned, updatedSite: data as SiteOccupation };
  }

  const localSites = loadLocalSites();
  const updatedSite: SiteOccupation = { ...site, last_claimed_at: nowIso };
  saveLocalSites(localSites.map((s) => (s.site_key === site.site_key ? updatedSite : s)));
  return { silverEarned, updatedSite };
}

export async function raidSiteOccupation(params: {
  site: SiteOccupation;
  attackerId: string;
  attackerName: string;
  attackerClass: ClassId;
  attackerElement: ElementId;
  attackerLevel: number;
  attackerPower: number;
  isRevenge?: boolean;
}): Promise<RaidResult> {
  const {
    site,
    attackerId,
    attackerName,
    attackerClass,
    attackerElement,
    attackerLevel,
    attackerPower,
    isRevenge,
  } = params;

  if (site.holder_id === attackerId) {
    return { won: false, silverLooted: 0, summary: '此案場已經由你的團隊駐守中！', error: '已佔領' };
  }
  if (attackerLevel < site.min_level) {
    return {
      won: false,
      silverLooted: 0,
      summary: `主角需達 Lv.${site.min_level} 才可競標搶奪【${site.site_name}】！`,
      error: '等級不足',
    };
  }
  if (isSiteShielded(site)) {
    const leftMin = Math.max(1, Math.ceil((new Date(site.shield_until!).getTime() - Date.now()) / 60000));
    return {
      won: false,
      silverLooted: 0,
      summary: `【${site.site_name}】目前處於開工保護期（剩餘約 ${leftMin} 分鐘），稍後再來挑戰！`,
      error: '保護期中',
    };
  }

  const defElem: ElementId = site.holder_element ?? 'neutral';
  const elemMult = getElementMultiplier(attackerElement, defElem);
  const revengeBonus = isRevenge ? 1.12 : 1.0;
  const variance = 0.94 + Math.random() * 0.14;
  const effectiveAtk = Math.round(attackerPower * elemMult * revengeBonus * variance);
  const effectiveDef = Math.round(Math.max(120, site.holder_power) * 1.03);
  const won = effectiveAtk >= effectiveDef;

  const defenderName = site.holder_name ?? '工地原駐守班';
  const silverLooted = won ? Math.round(site.hourly_silver * 0.5) : 0;
  const nowIso = new Date().toISOString();
  // 佔領後享有 10 分鐘保護期，避免瞬間被秒搶
  const shieldIso = new Date(Date.now() + 10 * 60 * 1000).toISOString();

  const summary = won
    ? `⚡ 搶奪成功！你的九宮格陣容以有效戰力 ${effectiveAtk.toLocaleString()}（屬性倍率 ×${elemMult.toFixed(2)}${isRevenge ? '・復仇怒火 +12%' : ''}）擊潰【${defenderName}】（防禦戰力 ${effectiveDef.toLocaleString()}），接管【${site.site_name}】並即時奪得 ${silverLooted.toLocaleString()} 銀幣（享 10 分鐘開工護盾）！`
    : `💥 搶奪惜敗！你的有效戰力 ${effectiveAtk.toLocaleString()} 未能攻破【${defenderName}】的駐守防線（${effectiveDef.toLocaleString()}），快去強化機電裝備或調整九宮格陣型再來復仇！`;

  const client = getSupabaseClient();
  if (client && isSupabaseConfigured() && attackerId !== 'local-hero') {
    let updatedSite: SiteOccupation | undefined;
    if (won) {
      const { data, error } = await client
        .from('site_occupations')
        .update({
          holder_id: attackerId,
          holder_name: attackerName,
          holder_class: attackerClass,
          holder_element: attackerElement,
          holder_level: attackerLevel,
          holder_power: attackerPower,
          occupied_at: nowIso,
          last_claimed_at: nowIso,
          shield_until: shieldIso,
        })
        .eq('site_key', site.site_key)
        .select('*')
        .single();
      if (error) {
        return { won: false, silverLooted: 0, summary: '雲端更新案場失敗：' + error.message, error: error.message };
      }
      updatedSite = data as SiteOccupation;

      if (site.hourly_silver >= 360) {
        await client.from('world_chat').insert({
          user_id: attackerId,
          sender_name: '案場快報',
          class_id: attackerClass,
          channel: 'system',
          message: `🔥【${attackerName}】在案場搶奪戰擊敗【${defenderName}】，成功接管高利潤案場《${site.site_name}》（${site.hourly_silver} 銀幣/時）！`,
        });
      }
    }

    const { data: logRow } = await client
      .from('plunder_logs')
      .insert({
        site_key: site.site_key,
        site_name: site.site_name,
        attacker_id: attackerId,
        attacker_name: attackerName,
        attacker_power: attackerPower,
        defender_id: site.holder_id,
        defender_name: defenderName,
        defender_power: site.holder_power,
        attacker_won: won,
        silver_looted: silverLooted,
      })
      .select('*')
      .maybeSingle();

    return {
      won,
      silverLooted,
      summary,
      updatedSite,
      log: logRow
        ? {
            id: String((logRow as Record<string, unknown>).id),
            site_key: site.site_key,
            site_name: site.site_name,
            attacker_id: attackerId,
            attacker_name: attackerName,
            attacker_power: attackerPower,
            defender_id: site.holder_id,
            defender_name: defenderName,
            defender_power: site.holder_power,
            attacker_won: won,
            silver_looted: silverLooted,
            created_at: nowIso,
          }
        : undefined,
    };
  }

  // 本機體驗模式（無 Supabase 時也能完整遊玩搶奪與收益）
  const localSites = loadLocalSites();
  let updatedSite: SiteOccupation | undefined;
  if (won) {
    updatedSite = {
      ...site,
      holder_id: attackerId,
      holder_name: attackerName,
      holder_class: attackerClass,
      holder_element: attackerElement,
      holder_level: attackerLevel,
      holder_power: attackerPower,
      occupied_at: nowIso,
      last_claimed_at: nowIso,
      shield_until: shieldIso,
    };
    saveLocalSites(localSites.map((s) => (s.site_key === site.site_key ? updatedSite! : s)));
  }

  const newLog: PlunderLog = {
    id: `local-log-${Date.now()}`,
    site_key: site.site_key,
    site_name: site.site_name,
    attacker_id: attackerId,
    attacker_name: attackerName,
    attacker_power: attackerPower,
    defender_id: site.holder_id,
    defender_name: defenderName,
    defender_power: site.holder_power,
    attacker_won: won,
    silver_looted: silverLooted,
    created_at: nowIso,
  };
  saveLocalLogs([newLog, ...loadLocalLogs()]);

  return { won, silverLooted, summary, updatedSite, log: newLog };
}
