import React, { useState } from 'react';
import {
  X,
  Cloud,
  CloudOff,
  LogIn,
  UserPlus,
  LogOut,
  UploadCloud,
  DownloadCloud,
  CheckCircle2,
  AlertCircle,
  Settings2,
  Trash2,
} from 'lucide-react';
import {
  CloudUser,
  downloadCloudSave,
  signInWithEmail,
  signOutCloud,
  signUpWithEmail,
  uploadCloudSave,
} from '../services/cloudService';
import {
  clearCustomSupabaseConfig,
  getSupabaseConfig,
  saveCustomSupabaseConfig,
} from '../services/supabaseClient';
import { GameState } from '../types/game';

interface AuthModalProps {
  cloudUser: CloudUser | null;
  currentState: GameState | null;
  lastSyncedAt: string | null;
  onClose: () => void;
  onAuthSuccess: (user: CloudUser) => void;
  onLoadCloudState: (nextState: GameState, syncedAt?: string) => void;
  onSynced: (syncedAt: string) => void;
  onConfigChanged: () => void;
  onLoggedOut?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  cloudUser,
  currentState,
  lastSyncedAt,
  onClose,
  onAuthSuccess,
  onLoadCloudState,
  onSynced,
  onConfigChanged,
  onLoggedOut,
}) => {
  const cfg = getSupabaseConfig();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [showQuickConfig, setShowQuickConfig] = useState(cfg.source === 'none');
  const [cfgUrl, setCfgUrl] = useState(cfg.source === 'custom' ? cfg.url : '');
  const [cfgKey, setCfgKey] = useState(cfg.source === 'custom' ? cfg.anonKey : '');

  const isConnected = cfg.source !== 'none';

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const ok = saveCustomSupabaseConfig(cfgUrl, cfgKey);
    if (!ok) {
      setFeedback({
        type: 'err',
        text: '格式不正確：Project URL 須以 https:// 開頭，且 Anon Public Key 不可為空。',
      });
      return;
    }
    setFeedback({ type: 'ok', text: '✅ 已套用 Supabase 雲端金鑰！現在即可註冊或登入帳號。' });
    setShowQuickConfig(false);
    onConfigChanged();
  };

  const handleClearConfig = () => {
    clearCustomSupabaseConfig();
    setCfgUrl('');
    setCfgKey('');
    setFeedback({ type: 'ok', text: '已清除本機自訂 Supabase 金鑰，切換回預設模式。' });
    onConfigChanged();
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setFeedback({ type: 'err', text: '請輸入有效 Email 與至少 6 碼密碼。' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'signup') {
        const res = await signUpWithEmail(email, password);
        if (res.error || !res.user) {
          setFeedback({ type: res.needsEmailConfirm ? 'ok' : 'err', text: res.error ?? '註冊失敗' });
          return;
        }
        onAuthSuccess(res.user);
        if (currentState) {
          const up = await uploadCloudSave(res.user.id, currentState);
          if (up.ok && up.updatedAt) {
            onSynced(up.updatedAt);
            setFeedback({ type: 'ok', text: '🎉 註冊並登入成功！已自動將你的本機角色進度備份至雲端。' });
            return;
          }
        }
        setFeedback({ type: 'ok', text: '🎉 註冊並登入成功！已啟動雲端存檔與即時多人連線。' });
      } else {
        const res = await signInWithEmail(email, password);
        if (res.error || !res.user) {
          setFeedback({ type: 'err', text: res.error ?? '登入失敗' });
          return;
        }
        onAuthSuccess(res.user);
        const dl = await downloadCloudSave(res.user.id);
        if (dl.saveData) {
          onLoadCloudState(dl.saveData, dl.updatedAt);
          setFeedback({ type: 'ok', text: '✅ 登入成功！已自動載入你的雲端角色存檔。' });
        } else if (currentState) {
          const up = await uploadCloudSave(res.user.id, currentState);
          if (up.ok && up.updatedAt) onSynced(up.updatedAt);
          setFeedback({ type: 'ok', text: '✅ 登入成功！雲端尚無舊檔，已自動將你目前的本機進度上傳至雲端。' });
        } else {
          setFeedback({ type: 'ok', text: '✅ 登入成功！請建立你的第一位水電職人主角。' });
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualUpload = async () => {
    if (!cloudUser || !currentState) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await uploadCloudSave(cloudUser.id, currentState);
      if (res.ok && res.updatedAt) {
        onSynced(res.updatedAt);
        setFeedback({ type: 'ok', text: '☁️ 本機進度已成功同步至雲端並更新全服 100 人戰力榜！' });
      } else {
        setFeedback({ type: 'err', text: `上傳失敗：${res.error ?? '未知錯誤'}` });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleManualDownload = async () => {
    if (!cloudUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await downloadCloudSave(cloudUser.id);
      if (res.error) {
        setFeedback({ type: 'err', text: `讀取失敗：${res.error}` });
      } else if (!res.saveData) {
        setFeedback({ type: 'err', text: '雲端目前還沒有這個帳號的存檔，請先點「上傳本機進度」。' });
      } else {
        onLoadCloudState(res.saveData, res.updatedAt);
        setFeedback({ type: 'ok', text: '📥 已成功從雲端還原最新角色存檔！' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    setBusy(true);
    try {
      // 登出前先自動幫目前玩家做最後一次雲端存檔，避免遺失剛打完的進度
      if (cloudUser && currentState) {
        await uploadCloudSave(cloudUser.id, currentState);
      }
      await signOutCloud();
      if (onLoggedOut) {
        onLoggedOut();
      } else {
        setFeedback({ type: 'ok', text: '已登出雲端帳號。' });
      }
    } finally {
      setBusy(false);
    }
  };

  const formatTime = (iso: string | null) => {
    if (!iso) return '尚未同步';
    try {
      return new Date(iso).toLocaleString('zh-TW', { hour12: false });
    } catch {
      return iso;
    }
  };

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4">
      <div
        data-testid="auth-modal"
        className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-h-[calc(100dvh-16px)] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {isConnected ? (
              <Cloud className="w-5 h-5 text-emerald-400" />
            ) : (
              <CloudOff className="w-5 h-5 text-amber-400" />
            )}
            <div>
              <h2 className="text-sm sm:text-base font-black text-white">雲端帳號與跨裝置存檔</h2>
              <p className="text-[11px] text-slate-400">
                {cfg.source === 'env'
                  ? '已連接正式雲端伺服器（Supabase）'
                  : cfg.source === 'custom'
                    ? '已連接自訂雲端伺服器（本機金鑰）'
                    : '目前為單機本機存檔模式（尚未填入 Supabase 金鑰）'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 overflow-y-auto overflow-x-hidden game-scroll flex-1 min-h-0 space-y-4">
          {feedback && (
            <div
              className={`p-3 rounded-xl border text-xs flex items-start gap-2 leading-relaxed ${
                feedback.type === 'ok'
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-200'
                  : 'bg-rose-500/15 border-rose-400/40 text-rose-200'
              }`}
            >
              {feedback.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          {/* Signed-in view */}
          {isConnected && cloudUser && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                    已登入雲端職人帳號
                  </span>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 font-bold">
                    自動同步開啟中
                  </span>
                </div>
                <div className="text-sm font-black text-white break-all">{cloudUser.email}</div>
                <div className="text-[11px] text-slate-400">
                  上次雲端同步時間：{formatTime(lastSyncedAt)}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy || !currentState}
                  onClick={handleManualUpload}
                  className="px-3 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UploadCloud className="w-4 h-4" /> 立即上傳本機進度
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleManualDownload}
                  className="px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 disabled:opacity-50 text-white font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <DownloadCloud className="w-4 h-4" /> 讀取雲端存檔覆蓋
                </button>
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={handleLogout}
                className="w-full py-2 rounded-xl bg-slate-800 hover:bg-rose-900/50 text-slate-300 hover:text-rose-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" /> 登出此帳號
              </button>
            </div>
          )}

          {/* Login / Signup form when Supabase is configured */}
          {isConnected && !cloudUser && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFeedback(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" /> 帳號登入
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setFeedback(null);
                  }}
                  className={`py-2 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer ${
                    mode === 'signup' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5" /> 免費註冊帳號
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">電子信箱 Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="example@gmail.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    密碼（至少 6 碼）
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="請輸入密碼"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 font-black text-sm cursor-pointer"
                >
                  {busy
                    ? '雲端連線處理中...'
                    : mode === 'login'
                      ? '登入並同步雲端存檔'
                      : '建立帳號並綁定目前進度'}
                </button>
              </form>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                💡 登入後即可在手機與電腦跨裝置無縫接關，並即時參與「全服 100 人台中聊天室」、「全服戰力榜」與「水電案場搶奪戰」！
              </p>
            </div>
          )}

          {/* Supabase Connection Setup Section（正式站由環境變數提供時自動隱藏，不干擾一般玩家） */}
          {cfg.source !== 'env' && (
            <div className="border-t border-slate-800 pt-3 space-y-2.5">
              <button
                type="button"
                onClick={() => setShowQuickConfig((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-bold text-slate-300 hover:text-amber-300 cursor-pointer"
              >
                <span className="flex items-center gap-1.5">
                  <Settings2 className="w-4 h-4 text-sky-400" />
                  {isConnected ? '檢視／修改本機自訂 Supabase 連線' : '⚙️ 步驟：填入你的免費 Supabase 雲端金鑰'}
                </span>
                <span className="text-[11px] text-slate-500">{showQuickConfig ? '收合' : '展開'}</span>
              </button>

              {showQuickConfig && (
                <div className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-3 text-xs">
                  <p className="text-slate-300 leading-relaxed">
                    只要在免費的 <strong>Supabase</strong> 建立專案並執行{' '}
                    <code className="px-1.5 py-0.5 rounded bg-slate-800 text-amber-300">supabase/schema.sql</code>
                    ，再貼上專案的 <strong>Project URL</strong> 與 <strong>Anon Public Key</strong>，立刻切換成真實多人線上版！
                  </p>

                  <form onSubmit={handleSaveConfig} className="space-y-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Supabase Project URL
                      </label>
                      <input
                        type="url"
                        required
                        value={cfgUrl}
                        onChange={(e) => setCfgUrl(e.target.value)}
                        placeholder="https://xxxxxxxxxxxx.supabase.co"
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        Supabase Anon Public Key
                      </label>
                      <input
                        type="text"
                        required
                        value={cfgKey}
                        onChange={(e) => setCfgKey(e.target.value)}
                        placeholder="sb_publishable_... 或 eyJhbGci..."
                        className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white focus:border-sky-400 focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        className="flex-1 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs cursor-pointer"
                      >
                        套用並測試連線
                      </button>
                      {cfg.source === 'custom' && (
                        <button
                          type="button"
                          onClick={handleClearConfig}
                          className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-rose-900/60 text-rose-300 font-bold text-xs flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> 清除
                        </button>
                      )}
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
