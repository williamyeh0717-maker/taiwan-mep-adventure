import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  MessageSquare,
  Trophy,
  Swords,
  Send,
  RefreshCw,
  Shield,
  Coins,
  Cloud,
  CloudOff,
  Flame,
  History,
  Users,
} from 'lucide-react';
import { CLASSES } from '../data/classes';
import { ELEMENTS } from '../data/elements';
import {
  calcPartyPowerFromState,
  calcPendingSiteSilver,
  CloudChatMessage,
  CloudUser,
  collectSiteSilver,
  fetchLeaderboardTop100,
  fetchPlunderLogs,
  fetchSiteOccupations,
  isSiteShielded,
  LeaderboardEntry,
  PlunderLog,
  raidSiteOccupation,
  SiteOccupation,
} from '../services/cloudService';
import { isSupabaseConfigured } from '../services/supabaseClient';
import { GameState } from '../types/game';

interface SocialModalProps {
  state: GameState;
  cloudUser: CloudUser | null;
  liveChatMessages: CloudChatMessage[];
  onlineCount: number;
  onClose: () => void;
  onSendChat: (text: string, channel: 'taichung' | 'world') => Promise<void> | void;
  onAddSilver: (amount: number) => void;
  onOpenAuth: () => void;
}

export const SocialModal: React.FC<SocialModalProps> = ({
  state,
  cloudUser,
  liveChatMessages,
  onlineCount,
  onClose,
  onSendChat,
  onAddSilver,
  onOpenAuth,
}) => {
  const [tab, setTab] = useState<'chat' | 'rank' | 'plunder'>('chat');
  const [chatChannel, setChatChannel] = useState<'taichung' | 'world'>('taichung');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  // Leaderboard state
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [leaderboardLive, setLeaderboardLive] = useState(false);
  const [loadingRank, setLoadingRank] = useState(false);

  // Plunder war state
  const [plunderSubTab, setPlunderSubTab] = useState<'sites' | 'logs'>('sites');
  const [sites, setSites] = useState<SiteOccupation[]>([]);
  const [sitesLive, setSitesLive] = useState(false);
  const [plunderLogs, setPlunderLogs] = useState<PlunderLog[]>([]);
  const [loadingSites, setLoadingSites] = useState(false);
  const [busySiteKey, setBusySiteKey] = useState<string | null>(null);
  const [plunderBanner, setPlunderBanner] = useState<{ type: 'win' | 'lose' | 'info'; text: string } | null>(null);

  const cloudConfigured = isSupabaseConfigured();
  const hero = state.roster.find((u) => u.isHero) ?? state.roster[0];
  const partyPower = calcPartyPowerFromState(state);
  const actorId = cloudUser?.id ?? 'local-hero';

  const loadRank = useCallback(async () => {
    setLoadingRank(true);
    try {
      const res = await fetchLeaderboardTop100();
      setLeaderboard(res.entries);
      setLeaderboardLive(res.isLive);
    } finally {
      setLoadingRank(false);
    }
  }, []);

  const loadPlunderData = useCallback(async () => {
    setLoadingSites(true);
    try {
      const [siteRes, logs] = await Promise.all([fetchSiteOccupations(), fetchPlunderLogs(30)]);
      setSites(siteRes.sites);
      setSitesLive(siteRes.isLive);
      setPlunderLogs(logs);
    } finally {
      setLoadingSites(false);
    }
  }, []);

  useEffect(() => {
    if (tab === 'rank') {
      void loadRank();
    } else if (tab === 'plunder') {
      void loadPlunderData();
    }
  }, [tab, loadRank, loadPlunderData]);

  const handleSubmitChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || sending) return;
    setSending(true);
    try {
      await onSendChat(input.trim(), chatChannel);
      setInput('');
    } finally {
      setSending(false);
    }
  };

  const handleCollectSilver = async (site: SiteOccupation) => {
    setBusySiteKey(site.site_key);
    try {
      const res = await collectSiteSilver({ site, actorId });
      if (res.error) {
        setPlunderBanner({ type: 'lose', text: res.error });
        return;
      }
      if (res.silverEarned > 0) {
        onAddSilver(res.silverEarned);
      }
      if (res.updatedSite) {
        setSites((prev) => prev.map((s) => (s.site_key === site.site_key ? res.updatedSite! : s)));
      }
      setPlunderBanner({
        type: 'win',
        text: `💰 已從【${site.site_name}】收割案場工程款 +${res.silverEarned.toLocaleString()} 銀幣！`,
      });
    } finally {
      setBusySiteKey(null);
    }
  };

  const handleRaidSite = async (site: SiteOccupation, isRevenge = false) => {
    if (cloudConfigured && !cloudUser) {
      setPlunderBanner({
        type: 'info',
        text: '雲端正式服須先登入帳號才能發動多人案場搶奪戰！請點右上角「登入雲端」。',
      });
      return;
    }
    setBusySiteKey(site.site_key);
    try {
      const res = await raidSiteOccupation({
        site,
        attackerId: actorId,
        attackerName: hero.name,
        attackerClass: hero.classId,
        attackerElement: hero.element,
        attackerLevel: hero.level,
        attackerPower: partyPower,
        isRevenge,
      });

      if (res.won && res.silverLooted > 0) {
        onAddSilver(res.silverLooted);
      }
      if (res.updatedSite) {
        setSites((prev) => prev.map((s) => (s.site_key === site.site_key ? res.updatedSite! : s)));
      }
      if (res.log) {
        setPlunderLogs((prev) => [res.log!, ...prev].slice(0, 30));
      }
      setPlunderBanner({
        type: res.won ? 'win' : 'lose',
        text: res.summary,
      });
    } finally {
      setBusySiteKey(null);
    }
  };

  const displayChatRows =
    cloudConfigured && liveChatMessages.length > 0
      ? liveChatMessages
          .filter((m) => m.channel === 'system' || m.channel === chatChannel)
          .map((m) => ({
            id: m.id,
            channel: m.channel,
            sender: m.sender_name,
            className: CLASSES[m.class_id]?.name ?? '',
            text: m.message,
            time: new Date(m.created_at).toLocaleTimeString('zh-TW', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }),
          }))
      : state.recentChat.map((m) => ({
          id: m.id,
          channel: m.channel,
          sender: m.sender,
          className: '',
          text: m.text,
          time: m.time,
        }));

  const fallbackLeaderboard = [
    {
      id: 'me',
      hero_name: hero.name,
      class_id: hero.classId,
      element: hero.element,
      birth_district: hero.birthDistrict,
      level: hero.level,
      power: partyPower,
      defeated_bosses_count: state.defeatedBosses.length,
      updated_at: new Date().toISOString(),
    },
    {
      id: 'npc-1',
      hero_name: '烏日神手阿德',
      class_id: 'engineer' as const,
      element: 'fire' as const,
      birth_district: 'wuri' as const,
      level: 48,
      power: 9850,
      defeated_bosses_count: 18,
      updated_at: '',
    },
    {
      id: 'npc-2',
      hero_name: '海線女王佳佳',
      class_id: 'sales' as const,
      element: 'water' as const,
      birth_district: 'qingshui' as const,
      level: 42,
      power: 8620,
      defeated_bosses_count: 15,
      updated_at: '',
    },
    {
      id: 'npc-3',
      hero_name: '豐原十噸阿雄',
      class_id: 'driver' as const,
      element: 'earth' as const,
      birth_district: 'fengyuan' as const,
      level: 36,
      power: 7410,
      defeated_bosses_count: 11,
      updated_at: '',
    },
    {
      id: 'npc-4',
      hero_name: '新社聖光小如',
      class_id: 'assistant' as const,
      element: 'light' as const,
      birth_district: 'xinshe' as const,
      level: 29,
      power: 6150,
      defeated_bosses_count: 8,
      updated_at: '',
    },
  ].sort((a, b) => b.power - a.power);

  const displayedLeaderboard = leaderboardLive && leaderboard.length > 0 ? leaderboard : fallbackLeaderboard;
  const myHeldCount = sites.filter((s) => s.holder_id === actorId).length;

  return (
    <div className="fixed inset-0 h-[100dvh] w-full max-w-[100vw] overflow-hidden z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-1.5 sm:p-4">
      <div
        data-testid="social-modal"
        className="w-full max-w-4xl bg-slate-900 border border-slate-700 rounded-2xl shadow-2xl max-h-[calc(100dvh-12px)] sm:max-h-[90dvh] flex flex-col overflow-hidden"
      >
        {/* Top Bar */}
        <div className="shrink-0 px-3 sm:px-4 py-2.5 sm:py-3 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto game-scroll min-w-0">
            <button
              type="button"
              data-testid="social-tab-chat"
              onClick={() => setTab('chat')}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                tab === 'chat' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" /> 台中聊天室
            </button>
            <button
              type="button"
              data-testid="social-tab-rank"
              onClick={() => setTab('rank')}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                tab === 'rank' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" /> 100人排行榜
            </button>
            <button
              type="button"
              data-testid="social-tab-plunder"
              onClick={() => setTab('plunder')}
              className={`shrink-0 px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer ${
                tab === 'plunder' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
              }`}
            >
              <Swords className="w-3.5 h-3.5" /> 案場搶奪戰
              {myHeldCount > 0 && (
                <span className="ml-0.5 px-1.5 py-0.2 rounded-full bg-emerald-500 text-slate-950 text-[10px] font-black">
                  {myHeldCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer border ${
                cloudConfigured && cloudUser
                  ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
                  : 'bg-slate-800 border-amber-500/30 text-amber-300 hover:bg-slate-700'
              }`}
            >
              {cloudConfigured && cloudUser ? (
                <>
                  <Users className="w-3.5 h-3.5" /> 線上 {onlineCount} 人
                </>
              ) : cloudConfigured ? (
                <>
                  <Cloud className="w-3.5 h-3.5" /> 登入雲端
                </>
              ) : (
                <>
                  <CloudOff className="w-3.5 h-3.5" /> 接上雲端
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-3 sm:p-4 min-h-0 overflow-y-auto overflow-x-hidden game-scroll flex-1">
          {/* TAB 1: CHAT */}
          {tab === 'chat' && (
            <div className="flex flex-col h-[58dvh] justify-between gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setChatChannel('taichung')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      chatChannel === 'taichung'
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    台中工地頻道
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatChannel('world')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                      chatChannel === 'world'
                        ? 'bg-purple-500 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    全台灣世界頻
                  </button>
                </div>
                <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  {cloudConfigured ? (
                    <>
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399]" />
                      Supabase 即時頻道（線上 {onlineCount} 人）
                    </>
                  ) : (
                    <>
                      <span className="inline-block w-2 h-2 rounded-full bg-amber-400" />
                      本機預覽頻道（設定 Supabase 後即同步全服 100 人）
                    </>
                  )}
                </span>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto game-scroll space-y-2 pr-1">
                {displayChatRows.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl text-xs border leading-relaxed ${
                      m.channel === 'system'
                        ? 'bg-amber-500/10 border-amber-400/30 text-amber-200'
                        : 'bg-slate-950/80 border-slate-800 text-slate-200'
                    }`}
                  >
                    <span className="text-[10px] text-slate-500 mr-1.5">[{m.time}]</span>
                    <span className="font-black text-sky-300 mr-1">
                      [{m.sender}
                      {m.className ? `・${m.className}` : ''}]:
                    </span>
                    <span>{m.text}</span>
                  </div>
                ))}
              </div>

              {cloudConfigured && !cloudUser ? (
                <div className="p-2.5 rounded-xl bg-slate-950 border border-amber-500/30 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-300">登入雲端帳號即可在全服 100 人即時頻道發言！</span>
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="shrink-0 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 font-black cursor-pointer"
                  >
                    立即登入
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitChat} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={200}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      cloudConfigured
                        ? `在${chatChannel === 'taichung' ? '台中' : '世界'}即時頻道發言...`
                        : '在本機預覽頻道留言（接上 Supabase 後同步全服 100 人）...'
                    }
                    className="flex-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-xs text-white focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending}
                    className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center gap-1 cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" /> 發送
                  </button>
                </form>
              )}
            </div>
          )}

          {/* TAB 2: LEADERBOARD */}
          {tab === 'rank' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="text-xs text-slate-400 flex items-center gap-1.5">
                  {leaderboardLive ? (
                    <>
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] shrink-0" />
                      <span>即時全服戰力榜（目前共 {displayedLeaderboard.length} 位雲端玩家上榜）</span>
                    </>
                  ) : (
                    <>
                      <span className="inline-block w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                      <span>本機預覽榜（接上 Supabase 並登入同步後，即顯示真實全服 100 人戰力排行）</span>
                    </>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void loadRank()}
                  disabled={loadingRank}
                  className="shrink-0 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loadingRank ? 'animate-spin' : ''}`} /> 更新
                </button>
              </div>

              {displayedLeaderboard.map((row, idx) => {
                const isMe = cloudUser ? row.id === cloudUser.id : row.id === 'me';
                const clsName = CLASSES[row.class_id]?.name ?? row.class_id;
                const elemName = ELEMENTS[row.element]?.name ?? '';
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}`;
                return (
                  <div
                    key={row.id}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      isMe ? 'bg-amber-500/15 border-amber-400' : 'bg-slate-950/80 border-slate-800'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-7 h-7 shrink-0 rounded-full bg-slate-800 flex items-center justify-center font-black text-amber-300">
                        {medal}
                      </span>
                      <div className="min-w-0">
                        <div className="font-black text-white truncate">
                          {row.hero_name} {isMe && <span className="text-amber-300">(你)</span>}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {clsName} ・ {elemName} ・ Lv.{row.level} ・ 擊敗業主 {row.defeated_bosses_count}
                        </div>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-black text-emerald-300">戰力 {row.power.toLocaleString()}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 3: PLUNDER WAR (LIVE!) */}
          {tab === 'plunder' && (
            <div className="space-y-3">
              {/* Sub-header & controls */}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/80 border border-slate-800 rounded-xl p-2.5">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPlunderSubTab('sites')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1 cursor-pointer ${
                      plunderSubTab === 'sites' ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <Swords className="w-3.5 h-3.5" /> 8 大高利潤案場
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlunderSubTab('logs')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1 cursor-pointer ${
                      plunderSubTab === 'logs' ? 'bg-rose-500 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" /> 戰報與復仇 ({plunderLogs.length})
                  </button>
                </div>

                <div className="flex items-center gap-2 text-[11px]">
                  <span className="text-emerald-300 font-black">
                    我方陣容戰力：{partyPower.toLocaleString()}
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadPlunderData()}
                    disabled={loadingSites}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingSites ? 'animate-spin' : ''}`} /> 刷新
                  </button>
                </div>
              </div>

              <div className="text-[11px] text-slate-400 px-1 flex items-center gap-1.5">
                {sitesLive ? (
                  <>
                    <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_6px_#34d399] shrink-0" />
                    <span>雲端即時多人案場搶奪戰！擊敗駐守玩家即可接管案場每小時領銀幣，並享有 10 分鐘開工護盾。</span>
                  </>
                ) : (
                  <>
                    <span className="inline-block w-2 h-2 rounded-full bg-amber-400 shrink-0" />
                    <span>本機演練模式（已可搶奪 8 大案場領真實銀幣！接上 Supabase 後即變全服 100 人即時互搶）。</span>
                  </>
                )}
              </div>

              {plunderBanner && (
                <div
                  data-testid="plunder-banner"
                  className={`p-3 rounded-xl border text-xs leading-relaxed font-bold ${
                    plunderBanner.type === 'win'
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : plunderBanner.type === 'lose'
                        ? 'bg-rose-500/15 border-rose-400/50 text-rose-200'
                        : 'bg-amber-500/15 border-amber-400/50 text-amber-200'
                  }`}
                >
                  {plunderBanner.text}
                </div>
              )}

              {plunderSubTab === 'sites' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {sites.map((site) => {
                    const isMine = site.holder_id === actorId;
                    const shielded = isSiteShielded(site);
                    const pendingSilver = isMine ? calcPendingSiteSilver(site) : 0;
                    const levelOk = hero.level >= site.min_level;
                    const holderElem = site.holder_element ? ELEMENTS[site.holder_element] : null;
                    const holderCls = site.holder_class ? CLASSES[site.holder_class]?.name : '工班';
                    const isBusy = busySiteKey === site.site_key;

                    return (
                      <div
                        key={site.site_key}
                        className={`p-3.5 rounded-xl border flex flex-col justify-between gap-3 ${
                          isMine
                            ? 'bg-emerald-500/10 border-emerald-400/60'
                            : 'bg-slate-950/85 border-slate-800'
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-amber-300 font-bold">
                                  {site.district_name}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                                  需求 Lv.{site.min_level}
                                </span>
                                {shielded && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 flex items-center gap-0.5 font-bold">
                                    <Shield className="w-3 h-3" /> 護盾中
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-black text-white mt-1">{site.site_name}</h3>
                            </div>
                            <div className="shrink-0 text-right">
                              <div className="text-xs font-black text-amber-300 flex items-center gap-1 justify-end">
                                <Coins className="w-3.5 h-3.5" /> +{site.hourly_silver}/時
                              </div>
                            </div>
                          </div>
                          <p className="text-[11px] text-slate-400">{site.description}</p>
                        </div>

                        <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 flex items-center justify-between gap-2 text-[11px]">
                          <div className="min-w-0">
                            <div className="text-slate-400">
                              目前駐守：{isMine ? <strong className="text-emerald-300">你的團隊</strong> : <strong className="text-white">{site.holder_name ?? '無人駐守'}</strong>}
                            </div>
                            <div className="text-slate-400 mt-0.5">
                              {holderCls} ・ Lv.{site.holder_level}
                              {holderElem && <span className={`ml-1 ${holderElem.colorClass}`}>({holderElem.name})</span>}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="text-[10px] text-slate-500">駐守戰力</div>
                            <div className="font-black text-rose-300">{site.holder_power.toLocaleString()}</div>
                          </div>
                        </div>

                        <div>
                          {isMine ? (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleCollectSilver(site)}
                              className="w-full py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Coins className="w-3.5 h-3.5" />
                              收取收益（可領 {Math.max(pendingSilver, 10).toLocaleString()} 銀幣）
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy || !levelOk || shielded}
                              onClick={() => void handleRaidSite(site, false)}
                              className="w-full py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-40 text-slate-950 font-black text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                            >
                              <Swords className="w-3.5 h-3.5" />
                              {!levelOk
                                ? `需 Lv.${site.min_level} 才可競標`
                                : shielded
                                  ? '開工護盾保護中'
                                  : isBusy
                                    ? '激戰結算中...'
                                    : '發動搶奪戰'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {plunderSubTab === 'logs' && (
                <div className="space-y-2">
                  {plunderLogs.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400 bg-slate-950/60 rounded-xl border border-slate-800">
                      尚無搶奪戰報，快到「8 大高利潤案場」挑一座案場開工搶銀幣吧！
                    </div>
                  ) : (
                    plunderLogs.map((log) => {
                      const canRevenge =
                        log.attacker_won &&
                        log.defender_id === actorId &&
                        log.attacker_id !== actorId;
                      const targetSite = sites.find((s) => s.site_key === log.site_key);
                      const timeStr = new Date(log.created_at).toLocaleTimeString('zh-TW', {
                        hour: '2-digit',
                        minute: '2-digit',
                        hour12: false,
                      });

                      return (
                        <div
                          key={log.id}
                          className="p-3 rounded-xl bg-slate-950/85 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="space-y-0.5 min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[10px] text-slate-500">[{timeStr}]</span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                                  log.attacker_won
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                {log.attacker_won ? '搶奪成功' : '進攻失利'}
                              </span>
                              <span className="font-black text-amber-300">{log.site_name}</span>
                            </div>
                            <div className="text-[11px] text-slate-300">
                              <strong>{log.attacker_name}</strong> ({log.attacker_power.toLocaleString()}) ⚔️{' '}
                              <strong>{log.defender_name}</strong> ({log.defender_power.toLocaleString()})
                              {log.silver_looted > 0 && (
                                <span className="text-amber-300 font-bold ml-1.5">
                                  奪得 +{log.silver_looted.toLocaleString()} 銀幣
                                </span>
                              )}
                            </div>
                          </div>

                          {canRevenge && targetSite && targetSite.holder_id !== actorId && (
                            <button
                              type="button"
                              disabled={busySiteKey === targetSite.site_key}
                              onClick={() => void handleRaidSite(targetSite, true)}
                              className="shrink-0 px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-400 text-white font-black text-[11px] flex items-center gap-1 cursor-pointer"
                            >
                              <Flame className="w-3.5 h-3.5" /> 一鍵復仇 (+12%)
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
