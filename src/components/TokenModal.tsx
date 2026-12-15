import React, { useState } from 'react';
import { KeyRound, ShieldAlert, Trash2, X } from 'lucide-react';
import { getRateLimitInfo, getStoredToken, setStoredToken } from '../services/githubApi';
import { sfx } from '../utils/sfx';

interface TokenModalProps {
  onClose: () => void;
  onTokenChanged: () => void;
}

export const TokenModal: React.FC<TokenModalProps> = ({ onClose, onTokenChanged }) => {
  const [tokenInput, setTokenInput] = useState(getStoredToken());
  const rate = getRateLimitInfo();

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setStoredToken(tokenInput);
    sfx.play('scan');
    onTokenChanged();
    onClose();
  };

  const handleClear = () => {
    setTokenInput('');
    setStoredToken('');
    sfx.play('click');
    onTokenChanged();
  };

  const resetMinutes =
    rate.resetAt > Date.now() ? Math.ceil((rate.resetAt - Date.now()) / 60000) : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl rv-panel text-slate-100">
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-slate-300" />
            <h2 className="text-sm font-semibold text-white">GitHub API Token (5,000 req/hr)</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4">
          <div className="p-3 rounded-xl bg-white/[0.03] border border-white/10 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-400">Rate Quota</span>
            <span className="text-slate-100 tabular-nums">
              {rate.remaining} / {rate.limit} left
              {resetMinutes !== null ? ` · resets in ${resetMinutes}m` : ''}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-300">
              Personal Access Token (optional, public read-only)
            </label>
            <input
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              placeholder="ghp_... or github_pat_..."
              className="w-full px-3 py-2.5 rounded-xl bg-black/50 border border-white/15 text-xs font-mono text-slate-100 focus:outline-none focus:border-white/40"
            />
          </div>

          <div className="flex items-start gap-2 text-[11px] text-slate-400 leading-relaxed">
            <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              Stored strictly in <code className="text-slate-200">sessionStorage</code> and sent only to <code className="text-slate-200">api.github.com</code>.
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            {getStoredToken() ? (
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-300 hover:bg-rose-500/10 border border-rose-500/20 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Token
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 hover:bg-white/10 transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-white text-slate-950 hover:bg-slate-200 transition"
              >
                Save Token
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
