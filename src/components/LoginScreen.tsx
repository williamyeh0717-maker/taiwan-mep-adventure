import React, { useState } from 'react';
import {
  LogIn,
  UserPlus,
  Mail,
  Lock,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { CLASS_LIST } from '../data/classes';
import { CloudUser, signInWithEmail, signUpWithEmail } from '../services/cloudService';
import { QAvatar } from './QAvatar';

interface LoginScreenProps {
  onLoginSuccess: (user: CloudUser) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLoginSuccess }) => {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'err' | 'ok'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setFeedback({ type: 'err', text: '請輸入正確的電子信箱格式（例如 name@gmail.com）。' });
      return;
    }
    if (password.length < 6) {
      setFeedback({ type: 'err', text: '密碼長度至少需要 6 個字元。' });
      return;
    }
    if (mode === 'signup' && password !== confirmPassword) {
      setFeedback({ type: 'err', text: '兩次輸入的密碼不一致，請重新確認。' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      if (mode === 'login') {
        const res = await signInWithEmail(trimmedEmail, password);
        if (res.error || !res.user) {
          setFeedback({ type: 'err', text: res.error ?? '帳號或密碼錯誤，請再確認一次。' });
          return;
        }
        onLoginSuccess(res.user);
      } else {
        const res = await signUpWithEmail(trimmedEmail, password);
        if (res.error || !res.user) {
          setFeedback({
            type: res.needsEmailConfirm ? 'ok' : 'err',
            text: res.error ?? '建立帳號失敗，請稍後再試。',
          });
          return;
        }
        onLoginSuccess(res.user);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      data-testid="login-screen"
      className="h-[100dvh] w-full max-w-[100vw] overflow-y-auto overflow-x-hidden game-scroll bg-gradient-to-b from-slate-950 via-slate-900 to-amber-950/30 px-3 sm:px-4 py-6 sm:py-10 flex items-center justify-center"
    >
      <div className="w-full max-w-md bg-slate-900/95 border border-amber-500/35 rounded-2xl shadow-2xl overflow-hidden my-auto">
        {/* Top Hero Banner */}
        <div className="bg-gradient-to-r from-amber-500/20 via-slate-900 to-sky-500/20 px-5 py-5 border-b border-slate-800 text-center">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[11px] font-bold mb-2.5">
            <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
            雲端多人正式服連線中 ・ v0.2
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            台灣水電冒險記
          </h1>
          <p className="text-slate-300 text-xs mt-1">
            台中工地九宮格策略 MMORPG ・ 跨裝置雲端存檔
          </p>

          {/* 4 Class Q-Chibi Avatars Row */}
          <div className="mt-4 flex items-center justify-center gap-2.5">
            {CLASS_LIST.map((cls) => (
              <div key={cls.id} className="flex flex-col items-center">
                <QAvatar classId={cls.id} size={46} />
                <span className="text-[10px] font-bold text-slate-300 mt-1">{cls.name}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Auth Form Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Mode Tabs */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-950 border border-slate-800">
            <button
              type="button"
              data-testid="login-tab-signin"
              onClick={() => {
                setMode('login');
                setFeedback(null);
              }}
              className={`py-2.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'login'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <LogIn className="w-4 h-4" /> 玩家登入
            </button>
            <button
              type="button"
              data-testid="login-tab-signup"
              onClick={() => {
                setMode('signup');
                setFeedback(null);
              }}
              className={`py-2.5 rounded-lg text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                mode === 'signup'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <UserPlus className="w-4 h-4" /> 建立新帳號
            </button>
          </div>

          {feedback && (
            <div
              data-testid="login-feedback"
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

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                玩家帳號（電子信箱 Email）
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  required
                  autoComplete="email"
                  data-testid="login-email-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="請輸入 Email 帳號"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-300 mb-1.5">
                登入密碼{mode === 'signup' ? '（至少 6 碼）' : ''}
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  data-testid="login-password-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="請輸入密碼"
                  className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? '隱藏密碼' : '顯示密碼'}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">
                  再次確認密碼
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    data-testid="login-confirm-password-input"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="請再次輸入相同密碼"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              data-testid="login-submit-btn"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-slate-950 font-black text-sm shadow-lg shadow-amber-500/20 flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {busy
                ? '正在驗證帳號...'
                : mode === 'login'
                  ? '登入進入工地冒險'
                  : '建立帳號並開始冒險'}
            </button>
          </form>

          {/* Helper switch link */}
          <div className="pt-2 border-t border-slate-800 text-center text-xs text-slate-400">
            {mode === 'login' ? (
              <span>
                還沒有職人帳號嗎？{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setFeedback(null);
                  }}
                  className="text-amber-300 hover:text-amber-200 font-black underline underline-offset-2 cursor-pointer"
                >
                  立即免費建立帳號
                </button>
              </span>
            ) : (
              <span>
                已經有帳號了嗎？{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setFeedback(null);
                  }}
                  className="text-amber-300 hover:text-amber-200 font-black underline underline-offset-2 cursor-pointer"
                >
                  返回玩家登入
                </button>
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
