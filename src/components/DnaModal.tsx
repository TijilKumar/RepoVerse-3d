import React, { useMemo, useState } from 'react';
import { Flame, Sparkles, Trophy, X } from 'lucide-react';
import { DnaAxes, GitHubRepo, GitHubUser } from '../types/github';
import { analyzeDeveloperDna } from '../utils/dnaAnalyzer';
import { formatCompactNumber } from '../utils/languages';
import { sfx } from '../utils/sfx';

interface DnaModalProps {
  user: GitHubUser;
  repos: GitHubRepo[];
  onClose: () => void;
  onOpenHoloCard: () => void;
}

const AXIS_META: { key: keyof DnaAxes; label: string; short: string }[] = [
  { key: 'frontendCraft', label: 'Frontend Craft', short: 'FRONTEND' },
  { key: 'backendInfra', label: 'Backend & Infra', short: 'BACKEND' },
  { key: 'openSourceImpact', label: 'Open Source Impact', short: 'IMPACT' },
  { key: 'codeDiversity', label: 'Code Diversity', short: 'DIVERSITY' },
  { key: 'shippingCadence', label: 'Shipping Cadence', short: 'VELOCITY' },
];

export const DnaModal: React.FC<DnaModalProps> = ({ user, repos, onClose, onOpenHoloCard }) => {
  const dna = useMemo(() => analyzeDeveloperDna(user, repos), [user, repos]);
  const [tone, setTone] = useState<'roast' | 'praise'>('roast');

  // Compute 5-axis SVG Radar points
  const radarSize = 260;
  const cx = radarSize / 2;
  const cy = radarSize / 2;
  const maxR = 86;

  const getPoint = (idx: number, pct: number) => {
    const angle = (idx / 5) * Math.PI * 2 - Math.PI / 2;
    const r = (pct / 100) * maxR;
    return {
      x: cx + Math.cos(angle) * r,
      y: cy + Math.sin(angle) * r,
    };
  };

  const polygonPoints = AXIS_META.map((ax, i) => {
    const p = getPoint(i, dna.axes[ax.key]);
    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
  }).join(' ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-2xl rv-panel text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={user.avatar_url}
              alt={user.login}
              className="w-11 h-11 rounded-xl border border-white/15 bg-slate-800 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base font-bold text-white truncate">
                  {user.name || user.login}
                </h2>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-mono font-semibold bg-sky-500/15 text-sky-300 border border-sky-400/30">
                  {dna.rpgClass} • Lv.{dna.level}
                </span>
              </div>
              <div className="text-xs font-mono text-slate-400">
                @{user.login} • {dna.titleBadge}
              </div>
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

        <div className="p-5 space-y-5">
          {/* XP & Quick Stats */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              { k: 'Total Stars', v: formatCompactNumber(dna.totalStars) },
              { k: 'Total Forks', v: formatCompactNumber(dna.totalForks) },
              { k: 'Public Repos', v: String(user.public_repos) },
              { k: 'Avg Health', v: `${dna.avgHealthEstimate}/100` },
            ].map((s) => (
              <div key={s.k} className="p-3 rounded-xl bg-white/[0.03] border border-white/8">
                <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  {s.k}
                </div>
                <div className="mt-1 font-mono text-lg font-bold text-white tabular-nums">
                  {s.v}
                </div>
              </div>
            ))}
          </div>

          {/* 5-Axis Radar + Languages */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
            <div className="md:col-span-6 flex flex-col items-center p-3 rounded-xl bg-slate-950/60 border border-white/10">
              <svg width={radarSize} height={radarSize} viewBox={`0 0 ${radarSize} ${radarSize}`}>
                {/* Concentric pentagons */}
                {[25, 50, 75, 100].map((ring) => {
                  const pts = AXIS_META.map((_, i) => {
                    const p = getPoint(i, ring);
                    return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
                  }).join(' ');
                  return (
                    <polygon
                      key={ring}
                      points={pts}
                      fill="none"
                      stroke="rgba(148,163,184,0.18)"
                      strokeWidth="1"
                    />
                  );
                })}

                {/* Spokes + Labels */}
                {AXIS_META.map((ax, i) => {
                  const outer = getPoint(i, 100);
                  const labelPos = getPoint(i, 122);
                  return (
                    <g key={ax.key}>
                      <line
                        x1={cx}
                        y1={cy}
                        x2={outer.x}
                        y2={outer.y}
                        stroke="rgba(148,163,184,0.18)"
                        strokeWidth="1"
                      />
                      <text
                        x={labelPos.x}
                        y={labelPos.y + 3}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {ax.short}
                      </text>
                    </g>
                  );
                })}

                {/* Data Polygon */}
                <polygon
                  points={polygonPoints}
                  fill="rgba(56, 189, 248, 0.24)"
                  stroke="#38BDF8"
                  strokeWidth="2"
                />

                {/* Vertex Dots */}
                {AXIS_META.map((ax, i) => {
                  const p = getPoint(i, dna.axes[ax.key]);
                  return <circle key={ax.key} cx={p.x} cy={p.y} r="3.5" fill="#7DD3FC" />;
                })}
              </svg>
            </div>

            <div className="md:col-span-6 space-y-3">
              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10 space-y-2.5">
                <div className="text-xs font-semibold text-slate-200">5-Axis Breakdown</div>
                {AXIS_META.map((ax) => (
                  <div key={ax.key} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-slate-300">{ax.label}</span>
                      <span className="font-mono text-sky-300 tabular-nums">
                        {dna.axes[ax.key]}/100
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-900 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-sky-400"
                        style={{ width: `${dna.axes[ax.key]}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                <div className="text-xs font-semibold text-slate-200 mb-2">Primary Languages</div>
                <div className="flex flex-wrap gap-1.5">
                  {dna.topLanguages.map((l) => (
                    <span
                      key={l.name}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/10 text-[11px]"
                    >
                      <span className="w-2 h-2 rounded-full" style={{ backgroundColor: l.color }} />
                      <span className="text-slate-200">{l.name}</span>
                      <span className="font-mono text-slate-400">{l.pct}%</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Roast / Praise Toggle */}
          <div className="p-4 rounded-xl bg-slate-950/70 border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-semibold text-slate-100">
                Telemetry Commentary
              </div>
              <div className="inline-flex p-0.5 rounded-lg bg-slate-900 border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    setTone('roast');
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
                    tone === 'roast'
                      ? 'bg-rose-500/20 text-rose-300 border border-rose-400/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" />
                  Roast
                </button>
                <button
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    setTone('praise');
                  }}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
                    tone === 'praise'
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5" />
                  Praise
                </button>
              </div>
            </div>

            <ul className="space-y-2">
              {(tone === 'roast' ? dna.roasts : dna.praises).map((line, i) => (
                <li
                  key={i}
                  className="text-xs leading-relaxed text-slate-300 pl-3 border-l-2 border-white/15"
                >
                  {line}
                </li>
              ))}
            </ul>
          </div>

          {/* Action Footer */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                sfx.play('scan');
                onClose();
                onOpenHoloCard();
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 transition"
            >
              <Sparkles className="w-4 h-4" />
              Generate Holo-Card PNG
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
