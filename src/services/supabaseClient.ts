import { createClient, SupabaseClient } from '@supabase/supabase-js';

const CUSTOM_CFG_KEY = 'taiwan_mep_supabase_cfg_v02';

export interface SupabaseRuntimeConfig {
  url: string;
  anonKey: string;
  source: 'env' | 'custom' | 'none';
}

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

function readCustomConfig(): { url: string; anonKey: string } | null {
  try {
    const raw = localStorage.getItem(CUSTOM_CFG_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { url?: string; anonKey?: string };
    if (parsed?.url?.startsWith('https://') && parsed?.anonKey && parsed.anonKey.length > 20) {
      return { url: parsed.url.trim(), anonKey: parsed.anonKey.trim() };
    }
    return null;
  } catch {
    return null;
  }
}

export function getSupabaseConfig(): SupabaseRuntimeConfig {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

  if (envUrl.startsWith('https://') && envKey.length > 20) {
    return { url: envUrl, anonKey: envKey, source: 'env' };
  }

  const custom = readCustomConfig();
  if (custom) {
    return { url: custom.url, anonKey: custom.anonKey, source: 'custom' };
  }

  return { url: '', anonKey: '', source: 'none' };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().source !== 'none';
}

export function saveCustomSupabaseConfig(url: string, anonKey: string): boolean {
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const cleanKey = anonKey.trim();
  if (!cleanUrl.startsWith('https://') || cleanKey.length < 20) {
    return false;
  }
  try {
    localStorage.setItem(CUSTOM_CFG_KEY, JSON.stringify({ url: cleanUrl, anonKey: cleanKey }));
    cachedClient = null;
    cachedSignature = '';
    return true;
  } catch {
    return false;
  }
}

export function clearCustomSupabaseConfig(): void {
  try {
    localStorage.removeItem(CUSTOM_CFG_KEY);
  } catch {
    // ignore
  }
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (cfg.source === 'none') return null;

  const sig = `${cfg.url}::${cfg.anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }

  cachedClient = createClient(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    realtime: {
      params: {
        eventsPerSecond: 10,
      },
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
