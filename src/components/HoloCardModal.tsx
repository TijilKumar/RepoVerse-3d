import React, { useEffect, useMemo, useState } from 'react';
import { Download, Loader2, Share2, X } from 'lucide-react';
import { GitHubRepo, GitHubUser, ThemeId } from '../types/github';
import { analyzeDeveloperDna } from '../utils/dnaAnalyzer';
import { renderHoloCardPng } from '../utils/holoCard';
import { formatCompactNumber } from '../utils/languages';
import { sfx } from '../utils/sfx';

interface HoloCardModalProps {
  user: GitHubUser;
  repos: GitHubRepo[];
  themeId: ThemeId;
  onClose: () => void;
}

export const HoloCardModal: React.FC<HoloCardModalProps> = ({
  user,
  repos,
  themeId,
  onClose,
}) => {
  const dna = useMemo(() => analyzeDeveloperDna(user, repos), [user, repos]);
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [generating, setGenerating] = useState(true);

  useEffect(() => {
    let active = true;
    setGenerating(true);
    renderHoloCardPng({ user, repos, dna, themeId })
      .then((url) => {
        if (active) {
          setDataUrl(url);
          setGenerating(false);
        }
      })
      .catch(() => {
        if (active) setGenerating(false);
      });
    return () => {
      active = false;
    };
  }, [user, repos, dna, themeId]);

  const handleDownload = () => {
    if (!dataUrl) return;
    sfx.play('scan');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = `${user.login}-repoverse-holocard.png`;
    a.click();
  };

  const shareText = encodeURIComponent(
    `Just explored @${user.login}'s 3D GitHub Universe on RepoVerse 3D — ${dna.rpgClass} Lv.${dna.level} (${formatCompactNumber(dna.totalStars)} stars across ${user.public_repos} repos).`
  );

  const shareXUrl = `https://twitter.com/intent/tweet?text=${shareText}`;
  const shareLinkedInUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(user.html_url)}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-2xl rv-panel text-slate-100">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
          <div>
            <h2 className="text-sm font-bold text-white">Developer Holo-Card</h2>
            <p className="text-[11px] font-mono text-slate-400">
              High-DPI Canvas PNG • Ready for sharing
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 flex flex-col items-center gap-4">
          <div className="w-full max-w-[330px] aspect-[960/1320] rounded-2xl overflow-hidden border border-white/10 bg-slate-950 flex items-center justify-center">
            {generating || !dataUrl ? (
              <div className="flex flex-col items-center gap-2 text-xs font-mono text-slate-400">
                <Loader2 className="w-5 h-5 animate-spin text-sky-400" />
                Rendering Canvas Holo-Card…
              </div>
            ) : (
              <img
                src={dataUrl}
                alt={`${user.login} Holo-Card`}
                className="w-full h-full object-contain"
              />
            )}
          </div>

          <div className="w-full flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={!dataUrl}
              onClick={handleDownload}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 transition disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              Download PNG
            </button>

            <a
              href={shareXUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share on X
            </a>

            <a
              href={shareLinkedInUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
            >
              <Share2 className="w-3.5 h-3.5" />
              LinkedIn
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
