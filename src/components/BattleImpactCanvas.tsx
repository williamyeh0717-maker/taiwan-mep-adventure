import React, { useEffect, useRef } from 'react';
import { ElementId } from '../types/game';

export interface ImpactBurst {
  id: string;
  /** 百分比座標 (0..100)，對應 2.5D 舞台中怪物格位中心 */
  xPct: number;
  yPct: number;
  element: ElementId;
  intensity: 'normal' | 'crit' | 'ultimate' | 'heal';
}

interface BattleImpactCanvasProps {
  bursts: ImpactBurst[];
}

interface ElementPalette {
  ring: string;
  ringGlow: string;
  core: string;
  sparks: string[];
  smoke: string;
  accent: 'water' | 'fire' | 'wind' | 'earth' | 'light' | 'dark' | 'neutral';
}

const ELEMENT_PALETTES: Record<ElementId, ElementPalette> = {
  water: {
    ring: '#38bdf8',
    ringGlow: '#7dd3fc',
    core: '#e0f2fe',
    sparks: ['#38bdf8', '#0ea5e9', '#bae6fd', '#ffffff'],
    smoke: 'rgba(186, 230, 253, 0.52)',
    accent: 'water',
  },
  fire: {
    ring: '#f97316',
    ringGlow: '#fb923c',
    core: '#fef08a',
    sparks: ['#f97316', '#ef4444', '#facc15', '#fff7ed'],
    smoke: 'rgba(254, 215, 170, 0.5)',
    accent: 'fire',
  },
  wind: {
    ring: '#2dd4bf',
    ringGlow: '#5eead4',
    core: '#ccfbf1',
    sparks: ['#2dd4bf', '#14b8a6', '#99f6e4', '#f0fdfa'],
    smoke: 'rgba(204, 251, 241, 0.48)',
    accent: 'wind',
  },
  earth: {
    ring: '#d97706',
    ringGlow: '#f59e0b',
    core: '#fef3c7',
    sparks: ['#b45309', '#d97706', '#f59e0b', '#e7e5e4'],
    smoke: 'rgba(214, 211, 209, 0.55)',
    accent: 'earth',
  },
  light: {
    ring: '#facc15',
    ringGlow: '#fef08a',
    core: '#ffffff',
    sparks: ['#facc15', '#fde047', '#fef9c3', '#ffffff'],
    smoke: 'rgba(254, 249, 195, 0.55)',
    accent: 'light',
  },
  dark: {
    ring: '#a855f7',
    ringGlow: '#c084fc',
    core: '#f3e8ff',
    sparks: ['#9333ea', '#a855f7', '#e879f9', '#f3e8ff'],
    smoke: 'rgba(216, 180, 254, 0.46)',
    accent: 'dark',
  },
  neutral: {
    ring: '#fbbf24',
    ringGlow: '#fde68a',
    core: '#ffffff',
    sparks: ['#facc15', '#fb923c', '#f8fafc', '#cbd5e1'],
    smoke: 'rgba(241, 245, 249, 0.52)',
    accent: 'neutral',
  },
};

const HEAL_PALETTE: ElementPalette = {
  ring: '#34d399',
  ringGlow: '#6ee7b7',
  core: '#ecfdf5',
  sparks: ['#34d399', '#10b981', '#a7f3d0', '#fef08a'],
  smoke: 'rgba(167, 243, 208, 0.45)',
  accent: 'light',
};

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  kind: 'spark' | 'smoke' | 'shard' | 'orb';
  gravity: number;
  drag: number;
  rotation: number;
  vr: number;
}

interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  glow: string;
  lineWidth: number;
  delay: number;
}

interface ArcBolt {
  points: { x: number; y: number }[];
  life: number;
  maxLife: number;
  color: string;
}

/**
 * 即時 HTML5 Canvas 爆炸特效覆蓋層（零外部美術素材、60fps 流暢繪製）
 * 支援：擴散衝擊波圓環 ＋ 30~48 顆金屬火花與白煙粒子 ＋ 7 大屬性自動變色（水藍/火橘/風青/土棕/光金/暗紫/金屬）
 */
export const BattleImpactCanvas: React.FC<BattleImpactCanvasProps> = ({ bursts }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const particlesRef = useRef<Particle[]>([]);
  const ringsRef = useRef<ShockwaveRing[]>([]);
  const arcsRef = useRef<ArcBolt[]>([]);
  const processedIdsRef = useRef<Set<string>>(new Set());
  const rafRef = useRef<number | null>(null);

  const ensureRunning = () => {
    if (rafRef.current !== null) return;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.008, (now - lastTime) / 1000));
      lastTime = now;

      const canvas = canvasRef.current;
      if (!canvas) {
        rafRef.current = null;
        return;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        rafRef.current = null;
        return;
      }

      const dpr = window.devicePixelRatio || 1;
      const cssW = canvas.clientWidth;
      const cssH = canvas.clientHeight;
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      // 1. 繪製擴散衝擊波圓環
      const nextRings: ShockwaveRing[] = [];
      for (const r of ringsRef.current) {
        if (r.delay > 0) {
          r.delay -= dt;
          nextRings.push(r);
          continue;
        }
        r.life += dt;
        if (r.life >= r.maxLife) continue;

        const p = r.life / r.maxLife;
        const easeOut = 1 - Math.pow(1 - p, 3);
        const radius = r.maxRadius * easeOut;
        const alpha = Math.max(0, 1 - p);

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * 0.92;
        ctx.strokeStyle = r.color;
        ctx.shadowColor = r.glow;
        ctx.shadowBlur = 18;
        ctx.lineWidth = Math.max(1.5, r.lineWidth * (1 - p * 0.72));
        ctx.beginPath();
        ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
        ctx.stroke();

        // 爆發瞬間核心亮白光球（前 25% 時間）
        if (p < 0.28) {
          const coreAlpha = (1 - p / 0.28) * 0.75;
          const grad = ctx.createRadialGradient(r.x, r.y, 0, r.x, r.y, radius * 0.75 + 14);
          grad.addColorStop(0, `rgba(255,255,255,${coreAlpha})`);
          grad.addColorStop(0.55, r.glow);
          grad.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.globalAlpha = coreAlpha;
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(r.x, r.y, radius * 0.75 + 14, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        nextRings.push(r);
      }
      ringsRef.current = nextRings;

      // 2. 繪製屬性電弧／星芒射線（暗紫電弧、光金射線、風青旋刃）
      const nextArcs: ArcBolt[] = [];
      for (const arc of arcsRef.current) {
        arc.life += dt;
        if (arc.life >= arc.maxLife) continue;
        const alpha = 1 - arc.life / arc.maxLife;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = arc.color;
        ctx.shadowColor = arc.color;
        ctx.shadowBlur = 12;
        ctx.lineWidth = 2.6 * alpha + 0.8;
        ctx.beginPath();
        arc.points.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        ctx.restore();
        nextArcs.push(arc);
      }
      arcsRef.current = nextArcs;

      // 3. 繪製 30+ 顆金屬火花、碎石與白煙粒子
      const nextParticles: Particle[] = [];
      for (const pt of particlesRef.current) {
        pt.life += dt;
        if (pt.life >= pt.maxLife) continue;

        pt.vx *= Math.pow(pt.drag, dt * 60);
        pt.vy = pt.vy * Math.pow(pt.drag, dt * 60) + pt.gravity * dt;
        pt.x += pt.vx * dt;
        pt.y += pt.vy * dt;
        pt.rotation += pt.vr * dt;

        const p = pt.life / pt.maxLife;
        const alpha = Math.max(0, 1 - Math.pow(p, 1.5));

        ctx.save();
        if (pt.kind === 'smoke') {
          ctx.globalAlpha = alpha * 0.65;
          ctx.fillStyle = pt.color;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (0.65 + p * 1.45), 0, Math.PI * 2);
          ctx.fill();
        } else if (pt.kind === 'spark') {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha;
          ctx.strokeStyle = pt.color;
          ctx.shadowColor = pt.color;
          ctx.shadowBlur = 8;
          ctx.lineWidth = pt.size * (1 - p * 0.4);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x - pt.vx * 0.032, pt.y - pt.vy * 0.032);
          ctx.stroke();
        } else if (pt.kind === 'shard') {
          ctx.globalAlpha = alpha;
          ctx.translate(pt.x, pt.y);
          ctx.rotate(pt.rotation);
          ctx.fillStyle = pt.color;
          ctx.strokeStyle = 'rgba(15,23,42,0.7)';
          ctx.lineWidth = 1;
          const s = pt.size;
          ctx.beginPath();
          ctx.moveTo(-s, -s * 0.6);
          ctx.lineTo(s, -s * 0.2);
          ctx.lineTo(s * 0.4, s);
          ctx.lineTo(-s * 0.8, s * 0.7);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.globalCompositeOperation = 'lighter';
          ctx.globalAlpha = alpha;
          ctx.fillStyle = pt.color;
          ctx.shadowColor = pt.color;
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.size * (1 - p * 0.45), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
        nextParticles.push(pt);
      }
      particlesRef.current = nextParticles;

      ctx.restore();

      if (
        particlesRef.current.length > 0 ||
        ringsRef.current.length > 0 ||
        arcsRef.current.length > 0
      ) {
        rafRef.current = requestAnimationFrame(loop);
      } else {
        rafRef.current = null;
      }
    };

    rafRef.current = requestAnimationFrame(loop);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || bursts.length === 0) return;

    const width = canvas.clientWidth || 800;
    const height = canvas.clientHeight || 400;

    let spawnedAny = false;
    for (const b of bursts) {
      if (processedIdsRef.current.has(b.id)) continue;
      processedIdsRef.current.add(b.id);
      if (processedIdsRef.current.size > 120) {
        const first = processedIdsRef.current.values().next().value;
        if (first) processedIdsRef.current.delete(first);
      }

      spawnedAny = true;
      const cx = (b.xPct / 100) * width;
      // 立繪重心略高於腳底圓盤中心
      const cy = ((b.yPct - 8) / 100) * height;
      const pal = b.intensity === 'heal' ? HEAL_PALETTE : ELEMENT_PALETTES[b.element] ?? ELEMENT_PALETTES.neutral;

      const scaleMult =
        b.intensity === 'ultimate' ? 1.48 : b.intensity === 'crit' ? 1.24 : b.intensity === 'heal' ? 0.95 : 1.0;

      // 雙層擴散衝擊波圓環
      ringsRef.current.push(
        {
          x: cx,
          y: cy,
          radius: 8,
          maxRadius: 76 * scaleMult,
          life: 0,
          maxLife: 0.46,
          color: pal.ring,
          glow: pal.ringGlow,
          lineWidth: 7 * scaleMult,
          delay: 0,
        },
        {
          x: cx,
          y: cy,
          radius: 4,
          maxRadius: 105 * scaleMult,
          life: 0,
          maxLife: 0.62,
          color: pal.core,
          glow: pal.ring,
          lineWidth: 3.5 * scaleMult,
          delay: 0.06,
        }
      );

      // 30+ 顆飛濺火花＋白煙粒子（必殺／暴擊飆升至 46 顆！）
      const sparkCount = b.intensity === 'ultimate' ? 34 : b.intensity === 'crit' ? 28 : 22;
      const smokeCount = b.intensity === 'ultimate' ? 14 : 10;

      for (let i = 0; i < sparkCount; i++) {
        const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() - 0.5) * 0.35;
        const speed = (130 + Math.random() * 260) * scaleMult;
        const color = pal.sparks[i % pal.sparks.length];

        const kind: Particle['kind'] =
          b.intensity === 'heal'
            ? 'orb'
            : pal.accent === 'earth' && i % 2 === 0
              ? 'shard'
              : pal.accent === 'water' && i % 2 === 0
                ? 'orb'
                : 'spark';

        particlesRef.current.push({
          x: cx + (Math.random() - 0.5) * 14,
          y: cy + (Math.random() - 0.5) * 14,
          vx: Math.cos(angle) * speed,
          vy:
            b.intensity === 'heal'
              ? -Math.abs(Math.sin(angle) * speed * 0.7) - 55
              : Math.sin(angle) * speed - (pal.accent === 'earth' ? 65 : 20),
          size: kind === 'shard' ? 4 + Math.random() * 4 : 2.6 + Math.random() * 3.4,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.38,
          color,
          kind,
          gravity: b.intensity === 'heal' ? -60 : pal.accent === 'earth' ? 480 : 210,
          drag: 0.93,
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 14,
        });
      }

      for (let i = 0; i < smokeCount; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = (35 + Math.random() * 85) * scaleMult;
        particlesRef.current.push({
          x: cx + (Math.random() - 0.5) * 18,
          y: cy + (Math.random() - 0.5) * 18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 22,
          size: (11 + Math.random() * 14) * scaleMult,
          life: 0,
          maxLife: 0.48 + Math.random() * 0.32,
          color: pal.smoke,
          kind: 'smoke',
          gravity: -35,
          drag: 0.92,
          rotation: 0,
          vr: 0,
        });
      }

      // 屬性專屬爆發特效（暗紫電弧／光金十字星芒／風青旋刃）
      if (b.intensity !== 'heal' && (pal.accent === 'dark' || pal.accent === 'light' || pal.accent === 'wind' || b.intensity === 'ultimate')) {
        const boltCount = b.intensity === 'ultimate' ? 6 : 4;
        for (let k = 0; k < boltCount; k++) {
          const baseAng = (Math.PI * 2 * k) / boltCount + Math.random() * 0.4;
          const pts: { x: number; y: number }[] = [{ x: cx, y: cy }];
          const segs = 4;
          const len = (56 + Math.random() * 42) * scaleMult;
          for (let s = 1; s <= segs; s++) {
            const dist = (len * s) / segs;
            const jitter = pal.accent === 'dark' ? (Math.random() - 0.5) * 24 : (Math.random() - 0.5) * 10;
            const perp = baseAng + Math.PI / 2;
            pts.push({
              x: cx + Math.cos(baseAng) * dist + Math.cos(perp) * jitter,
              y: cy + Math.sin(baseAng) * dist + Math.sin(perp) * jitter,
            });
          }
          arcsRef.current.push({
            points: pts,
            life: 0,
            maxLife: 0.32 + Math.random() * 0.14,
            color: pal.ringGlow,
          });
        }
      }
    }

    if (spawnedAny) {
      ensureRunning();
    }
  }, [bursts]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="battle-impact-canvas"
      className="pointer-events-none absolute inset-0 w-full h-full z-40"
    />
  );
};
