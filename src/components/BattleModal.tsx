import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Crown, Loader2, Search, Swords, X } from 'lucide-react';
import { UniversePayload } from '../types/github';
import { fetchUniverse } from '../services/githubApi';
import { analyzeDeveloperDna } from '../utils/dnaAnalyzer';
import { daysSince, formatCompactNumber } from '../utils/languages';
import { SHOWCASE_PRESETS } from '../data/showcaseCache';
import { sfx } from '../utils/sfx';

interface BattleModalProps {
  currentUniverse: UniversePayload;
  onClose: () => void;
}

interface BattleMetric {
  label: string;
  leftVal: number;
  rightVal: number;
  leftDisplay: string;
  rightDisplay: string;
  weight: number;
}

export const BattleModal: React.FC<BattleModalProps> = ({ currentUniverse, onClose }) => {
  const defaultOpponent =
    currentUniverse.user.login.toLowerCase() === 'vercel' ? 'torvalds' : 'vercel';

  const [opponentInput, setOpponentInput] = useState(defaultOpponent);
  const [opponentUniverse, setOpponentUniverse] = useState<UniversePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [animProgress, setAnimProgress] = useState(0);
  const confettiCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadChallenger = async (target: string) => {
    if (!target.trim()) return;
    setLoading(true);
    setError(null);
    setAnimProgress(0);
    try {
      const { payload } = await fetchUniverse(target);
      setOpponentUniverse(payload);
      sfx.play('battle');
    } catch (err) {
      sfx.play('error');
      setError(err instanceof Error ? err.message : 'Failed to fetch challenger');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadChallenger(defaultOpponent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Animate battle bars smoothly on challenger load
  useEffect(() => {
    if (!opponentUniverse) return;
    const t = window.setTimeout(() => setAnimProgress(1), 60);
    return () => window.clearTimeout(t);
  }, [opponentUniverse]);

  const leftDna = useMemo(
    () => analyzeDeveloperDna(currentUniverse.user, currentUniverse.repos),
    [currentUniverse]
  );

  const rightDna = useMemo(() => {
    if (!opponentUniverse) return null;
    return analyzeDeveloperDna(opponentUniverse.user, opponentUniverse.repos);
  }, [opponentUniverse]);

  const metrics: BattleMetric[] = useMemo(() => {
    if (!opponentUniverse || !rightDna) return [];

    const leftActive = currentUniverse.repos.filter((r) => daysSince(r.pushed_at) <= 90).length;
    const rightActive = opponentUniverse.repos.filter((r) => daysSince(r.pushed_at) <= 90).length;

    const leftLangs = new Set(currentUniverse.repos.map((r) => r.language).filter(Boolean)).size;
    const rightLangs = new Set(opponentUniverse.repos.map((r) => r.language).filter(Boolean)).size;

    return [
      {
        label: 'Total Stars',
        leftVal: leftDna.totalStars,
        rightVal: rightDna.totalStars,
        leftDisplay: formatCompactNumber(leftDna.totalStars),
        rightDisplay: formatCompactNumber(rightDna.totalStars),
        weight: 30,
      },
      {
        label: 'Public Repositories',
        leftVal: currentUniverse.user.public_repos,
        rightVal: opponentUniverse.user.public_repos,
        leftDisplay: String(currentUniverse.user.public_repos),
        rightDisplay: String(opponentUniverse.user.public_repos),
        weight: 15,
      },
      {
        label: 'Language Diversity',
        leftVal: leftLangs,
        rightVal: rightLangs,
        leftDisplay: `${leftLangs} langs`,
        rightDisplay: `${rightLangs} langs`,
        weight: 15,
      },
      {
        label: 'Avg Health Score',
        leftVal: leftDna.avgHealthEstimate,
        rightVal: rightDna.avgHealthEstimate,
        leftDisplay: `${leftDna.avgHealthEstimate}/100`,
        rightDisplay: `${rightDna.avgHealthEstimate}/100`,
        weight: 20,
      },
      {
        label: '90d Shipping Activity',
        leftVal: leftActive,
        rightVal: rightActive,
        leftDisplay: `${leftActive} active`,
        rightDisplay: `${rightActive} active`,
        weight: 20,
      },
    ];
  }, [currentUniverse, opponentUniverse, leftDna, rightDna]);

  const outcome = useMemo(() => {
    if (metrics.length === 0) return null;
    let leftPts = 0;
    let rightPts = 0;
    for (const m of metrics) {
      if (m.leftVal > m.rightVal) leftPts += m.weight;
      else if (m.rightVal > m.leftVal) rightPts += m.weight;
      else {
        leftPts += m.weight / 2;
        rightPts += m.weight / 2;
      }
    }
    return {
      leftPts: Math.round(leftPts),
      rightPts: Math.round(rightPts),
      winner: leftPts > rightPts ? 'left' : rightPts > leftPts ? 'right' : 'draw',
    };
  }, [metrics]);

  // Subtle celebratory confetti burst when winner settles
  useEffect(() => {
    if (!outcome || !confettiCanvasRef.current) return;
    const canvas = confettiCanvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = canvas.offsetWidth;
    canvas.height = canvas.offsetHeight;

    const colors = ['#38BDF8', '#10B981', '#F59E0B', '#F472B6'];
    const particles = Array.from({ length: 42 }, () => ({
      x: canvas.width * (outcome.winner === 'left' ? 0.25 : outcome.winner === 'right' ? 0.75 : 0.5),
      y: 70,
      vx: (Math.random() - 0.5) * 6,
      vy: Math.random() * -4 - 1,
      size: 3 + Math.random() * 4,
      color: colors[Math.floor(Math.random() * colors.length)],
      life: 1,
    }));

    let raf = 0;
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of particles) {
        if (p.life <= 0) continue;
        alive = true;
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.16;
        p.life -= 0.016;
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
      }
      ctx.globalAlpha = 1;
      if (alive) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [outcome]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm">
      <div className="relative w-full max-w-3xl max-h-[92dvh] overflow-y-auto rounded-2xl rv-panel text-slate-100">
        <canvas
          ref={confettiCanvasRef}
          className="pointer-events-none absolute inset-0 w-full h-full z-10"
        />

        {/* Header */}
        <div className="relative z-20 flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Swords className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold text-white">VS Battle Arena</h2>
              <p className="text-[11px] font-mono text-slate-400">
                Head-to-head skyline & repository telemetry duel
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative z-20 p-5 space-y-5">
          {/* Challenger Search Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void loadChallenger(opponentInput);
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={opponentInput}
                onChange={(e) => setOpponentInput(e.target.value)}
                placeholder="Enter challenger @username (e.g. sindresorhus, gaearon)"
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950/80 border border-white/10 text-xs font-mono text-slate-100 focus:outline-none focus:border-amber-400/50"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 transition disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Swords className="w-3.5 h-3.5" />}
              Lock Battle
            </button>
          </form>

          <div className="flex flex-wrap gap-1.5">
            {SHOWCASE_PRESETS.filter(
              (p) => p !== currentUniverse.user.login.toLowerCase()
            ).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  setOpponentInput(preset);
                  void loadChallenger(preset);
                }}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-slate-300 transition"
              >
                vs @{preset}
              </button>
            ))}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Fighters Split Arena */}
          {opponentUniverse && rightDna && outcome && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-11 gap-3 items-center">
                {/* Left Fighter */}
                <div
                  className={`sm:col-span-5 p-3.5 rounded-xl border transition ${
                    outcome.winner === 'left'
                      ? 'bg-sky-500/10 border-sky-400/40'
                      : 'bg-white/[0.025] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={currentUniverse.user.avatar_url}
                      alt={currentUniverse.user.login}
                      className="w-12 h-12 rounded-xl border border-white/15 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {outcome.winner === 'left' && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                        <span className="text-sm font-bold text-white truncate">
                          @{currentUniverse.user.login}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-sky-300">
                        {leftDna.rpgClass} • Lv.{leftDna.level}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                        Score: {outcome.leftPts} / 100
                      </div>
                    </div>
                  </div>
                </div>

                {/* VS Badge */}
                <div className="sm:col-span-1 flex justify-center">
                  <span className="px-2.5 py-1 rounded-full bg-slate-900 border border-white/15 font-mono text-xs font-bold text-amber-400">
                    VS
                  </span>
                </div>

                {/* Right Fighter */}
                <div
                  className={`sm:col-span-5 p-3.5 rounded-xl border transition ${
                    outcome.winner === 'right'
                      ? 'bg-emerald-500/10 border-emerald-400/40'
                      : 'bg-white/[0.025] border-white/10'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <img
                      src={opponentUniverse.user.avatar_url}
                      alt={opponentUniverse.user.login}
                      className="w-12 h-12 rounded-xl border border-white/15 bg-slate-800"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {outcome.winner === 'right' && <Crown className="w-4 h-4 text-amber-400 shrink-0" />}
                        <span className="text-sm font-bold text-white truncate">
                          @{opponentUniverse.user.login}
                        </span>
                      </div>
                      <div className="text-[11px] font-mono text-emerald-300">
                        {rightDna.rpgClass} • Lv.{rightDna.level}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400 tabular-nums">
                        Score: {outcome.rightPts} / 100
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Animated Battle Bars */}
              <div className="space-y-3 p-4 rounded-xl bg-slate-950/60 border border-white/10">
                {metrics.map((m) => {
                  const total = m.leftVal + m.rightVal || 1;
                  const leftPct = Math.max(8, Math.round((m.leftVal / total) * 100));
                  const rightPct = Math.max(8, 100 - leftPct);

                  return (
                    <div key={m.label} className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                        <span className={m.leftVal >= m.rightVal ? 'text-sky-300 font-semibold' : 'text-slate-400'}>
                          {m.leftDisplay}
                        </span>
                        <span className="text-slate-300 font-sans font-medium">{m.label}</span>
                        <span className={m.rightVal >= m.leftVal ? 'text-emerald-300 font-semibold' : 'text-slate-400'}>
                          {m.rightDisplay}
                        </span>
                      </div>

                      <div className="h-2.5 w-full rounded-full overflow-hidden flex bg-slate-900 gap-0.5">
                        <div
                          className="h-full bg-sky-400 transition-all duration-700 ease-out rounded-l-full"
                          style={{ width: animProgress ? `${leftPct}%` : '0%' }}
                        />
                        <div
                          className="h-full bg-emerald-400 transition-all duration-700 ease-out rounded-r-full"
                          style={{ width: animProgress ? `${rightPct}%` : '0%' }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Winner Banner */}
              <div className="flex items-center justify-center gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-400/25 text-xs font-medium text-amber-200">
                <Crown className="w-4 h-4 text-amber-400" />
                {outcome.winner === 'draw'
                  ? 'Deadlock Tie — both skylines hold equal telemetry weight.'
                  : outcome.winner === 'left'
                  ? `@${currentUniverse.user.login} claims the arena (${outcome.leftPts} vs ${outcome.rightPts}).`
                  : `@${opponentUniverse.user.login} claims the arena (${outcome.rightPts} vs ${outcome.leftPts}).`}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
