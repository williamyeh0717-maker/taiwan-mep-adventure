/**
 * 戰鬥即時音效引擎（Web Audio API 多層次合成 ＋ WAV/MP3 重擊音檔播放）
 * 支援：重擊爆炸（必殺技）、暴擊重擊、一般打擊、治癒光芒、司機暈眩小星星音效
 */

const SFX_MUTE_KEY = 'taiwan_mep_sfx_muted_v1';

let audioCtx: AudioContext | null = null;
let explosionAudio: HTMLAudioElement | null = null;

export function isSfxMuted(): boolean {
  try {
    return localStorage.getItem(SFX_MUTE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setSfxMuted(muted: boolean): void {
  try {
    localStorage.setItem(SFX_MUTE_KEY, String(muted));
  } catch {
    // ignore
  }
}

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * durationSec);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

export type ImpactSfxKind = 'ultimate' | 'crit' | 'hit' | 'heal' | 'stun';

export function playImpactSfx(kind: ImpactSfxKind): void {
  if (isSfxMuted()) return;

  // 必殺技重擊同步觸發預錄爆炸重擊音檔（若有瀏覽器權限即立即響亮爆破）
  if (kind === 'ultimate') {
    try {
      if (!explosionAudio) {
        explosionAudio = new Audio('/assets/sfx/impact_explosion.wav');
        explosionAudio.volume = 0.72;
      }
      explosionAudio.currentTime = 0;
      explosionAudio.play().catch(() => {});
    } catch {
      // fallback to Web Audio below
    }
  }

  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  if (kind === 'ultimate' || kind === 'crit' || kind === 'hit') {
    const heavy = kind === 'ultimate';
    const isCrit = kind === 'crit';

    // 1. 低頻重擊衝擊波（Sub-bass thump）
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = heavy ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(heavy ? 155 : isCrit ? 190 : 145, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 28 : 42, now + (heavy ? 0.36 : 0.16));

    oscGain.gain.setValueAtTime(heavy ? 0.42 : isCrit ? 0.3 : 0.18, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.42 : 0.18));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(heavy ? 480 : 620, now);

    osc.connect(lp);
    lp.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (heavy ? 0.44 : 0.2));

    // 2. 爆炸火花白噪音層（Filtered Noise Burst）
    const noiseDur = heavy ? 0.45 : isCrit ? 0.22 : 0.12;
    const noise = ctx.createBufferSource();
    noise.buffer = createNoiseBuffer(ctx, noiseDur);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(heavy ? 520 : isCrit ? 1100 : 900, now);
    filter.Q.setValueAtTime(0.9, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.38 : isCrit ? 0.24 : 0.14, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(ctx.destination);
    noise.start(now);

    // 3. 金屬火花高頻閃鳴（必殺／暴擊加層）
    if (heavy || isCrit) {
      const clang = ctx.createOscillator();
      const cGain = ctx.createGain();
      clang.type = 'square';
      clang.frequency.setValueAtTime(heavy ? 1180 : 1480, now);
      clang.frequency.exponentialRampToValueAtTime(320, now + 0.14);
      cGain.gain.setValueAtTime(heavy ? 0.14 : 0.1, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      clang.connect(cGain);
      cGain.connect(ctx.destination);
      clang.start(now);
      clang.stop(now + 0.16);
    }
    return;
  }

  if (kind === 'heal') {
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.055;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
    return;
  }

  if (kind === 'stun') {
    // 暈眩旋轉小星星清脆叮咚聲
    const notes = [1046.5, 1318.5, 987.77, 1396.9];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + i * 0.065;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }
}
