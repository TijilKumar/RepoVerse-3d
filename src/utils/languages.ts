export const LANGUAGE_COLORS: Record<string, string> = {
  TypeScript: '#3178C6',
  JavaScript: '#F7DF1E',
  Python: '#3572A5',
  Rust: '#DEA584',
  Go: '#00ADD8',
  'C++': '#F34B7D',
  C: '#555555',
  'C#': '#178600',
  Java: '#B07219',
  HTML: '#E34C26',
  CSS: '#563D7C',
  SCSS: '#C6538C',
  Shell: '#89E051',
  Swift: '#F05138',
  Kotlin: '#A97BFF',
  Dart: '#00B4AB',
  Ruby: '#701516',
  PHP: '#4F5D95',
  Vue: '#41B883',
  Svelte: '#FF3E00',
  Lua: '#000080',
  Zig: '#EC915C',
  Elixir: '#6E4A7E',
  Haskell: '#5E5086',
  Scala: '#C22D40',
  GLSL: '#5686A5',
  ShaderLab: '#222C37',
  Dockerfile: '#384D54',
  Makefile: '#427819',
  MDX: '#FCB32C',
  Jupyter: '#DA5B0B',
  'Jupyter Notebook': '#DA5B0B',
  Astro: '#FF5A03',
  Solidity: '#AA6746',
  SQL: '#E38C00',
  R: '#198CE7',
  Assembly: '#6E4C13',
  Markdown: '#083FA1',
};

export function getLanguageColor(language: string | null | undefined): string {
  if (!language) return '#64748B';
  return LANGUAGE_COLORS[language] || '#94A3B8';
}

export function formatCompactNumber(num: number): string {
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(num);
}

export function formatRepoSize(kb: number): string {
  if (kb >= 1024 * 1024) return `${(kb / (1024 * 1024)).toFixed(1)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(1)} MB`;
  return `${kb} KB`;
}

export function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return 'unknown';
  const days = Math.floor(diffMs / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return '1d ago';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(months / 12);
  return `${years}y ago`;
}

export function daysSince(iso: string): number {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs)) return 9999;
  return Math.max(0, Math.floor(diffMs / 86_400_000));
}
