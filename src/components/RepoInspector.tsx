import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  ExternalLink,
  FileCode2,
  FileText,
  Folder,
  FolderOpen,
  GitCommit,
  Loader2,
  Network,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { AiRepoAnalysis, GitHubRepo, RepoDeepData, TreeItem } from '../types/github';
import { fetchFileContent } from '../services/githubApi';
import { askGeminiAboutRepo } from '../services/geminiApi';
import {
  formatCompactNumber,
  formatRelativeDate,
  formatRepoSize,
  getLanguageColor,
} from '../utils/languages';
import { gradeColor } from '../utils/healthAnalyzer';
import { GitDiagramView } from './GitDiagramView';
import { sfx } from '../utils/sfx';

export type InspectorTab = 'overview' | 'files' | 'diagram' | 'pulse';

interface RepoInspectorProps {
  repo: GitHubRepo;
  deep: RepoDeepData | null;
  loading: boolean;
  aiAnalysis: AiRepoAnalysis | null;
  aiLoading: boolean;
  aiError?: string | null;
  hasGeminiKey: boolean;
  onRunGemini: () => void;
  onClose: () => void;
  expandedWidth?: boolean;
  onToggleExpand?: () => void;
  externalTab?: InspectorTab;
  onTabChange?: (tab: InspectorTab) => void;
  hideHeaderClose?: boolean;
}

interface TreeNode {
  name: string;
  path: string;
  type: 'blob' | 'tree';
  size?: number;
  children: TreeNode[];
}

function buildHierarchy(items: TreeItem[]): TreeNode[] {
  const root: TreeNode = { name: '', path: '', type: 'tree', children: [] };

  for (const item of items) {
    const parts = item.path.split('/').filter(Boolean);
    let current = root;
    let runningPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      runningPath = runningPath ? `${runningPath}/${part}` : part;
      const isLast = i === parts.length - 1;
      const nodeType: 'blob' | 'tree' = isLast ? item.type : 'tree';

      let existing = current.children.find((c) => c.name === part);
      if (!existing) {
        existing = {
          name: part,
          path: runningPath,
          type: nodeType,
          size: isLast ? item.size : undefined,
          children: [],
        };
        current.children.push(existing);
      }
      current = existing;
    }
  }

  const sortNodes = (nodes: TreeNode[]) => {
    nodes.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'tree' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) {
      if (n.children.length > 0) sortNodes(n.children);
    }
  };

  sortNodes(root.children);
  return root.children;
}

function renderSimpleMarkdown(md: string): string {
  const escaped = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  return escaped
    .replace(
      /```[\w-]*\n([\s\S]*?)```/g,
      '<pre class="my-2 p-3 rounded-lg bg-black/60 border border-white/10 overflow-x-auto font-mono text-[11px] text-slate-200"><code>$1</code></pre>'
    )
    .replace(/^### (.*)$/gm, '<h3 class="text-sm font-semibold text-slate-100 mt-3 mb-1">$1</h3>')
    .replace(/^## (.*)$/gm, '<h2 class="text-base font-semibold text-white mt-4 mb-1.5">$1</h2>')
    .replace(/^# (.*)$/gm, '<h1 class="text-lg font-bold text-white mb-2">$1</h1>')
    .replace(/^> (.*)$/gm, '<blockquote class="pl-3 border-l-2 border-white/25 text-slate-400 italic my-1.5">$1</blockquote>')
    .replace(/\*\*(.*?)\*\*/g, '<strong class="text-slate-100 font-semibold">$1</strong>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noreferrer" class="text-blue-400 underline underline-offset-2">$1</a>')
    .replace(/`([^`]+)`/g, '<code class="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[11px] text-blue-300">$1</code>')
    .replace(/^- (.*)$/gm, '<li class="ml-4 list-disc text-slate-300 my-0.5">$1</li>')
    .replace(/\n\n/g, '<br/>');
}

function formatCodeLine(line: string): { text: string; tone: string } {
  const trimmed = line.trimStart();
  if (trimmed.startsWith('//') || trimmed.startsWith('#') || trimmed.startsWith('/*') || trimmed.startsWith('*')) {
    return { text: line, tone: 'text-slate-500 italic' };
  }
  if (/^(import|export|from|const|let|var|function|async|await|return|class|interface|type|def|fn|pub|struct|package)\b/.test(trimmed)) {
    return { text: line, tone: 'text-blue-200' };
  }
  return { text: line, tone: 'text-slate-200' };
}

export const RepoInspector: React.FC<RepoInspectorProps> = ({
  repo,
  deep,
  loading,
  aiAnalysis,
  aiLoading,
  aiError,
  hasGeminiKey,
  onRunGemini,
  onClose,
  expandedWidth,
  onToggleExpand,
  externalTab,
  onTabChange,
  hideHeaderClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>(externalTab || 'overview');
  const [fileQuery, setFileQuery] = useState('');
  const [openFolders, setOpenFolders] = useState<Set<string>>(new Set(['src', 'packages', 'app']));
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null);
  const [activeFileContent, setActiveFileContent] = useState<string>('');
  const [fileLoading, setFileLoading] = useState(false);
  const [mdRendered, setMdRendered] = useState(true);
  const [copiedClone, setCopiedClone] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  // Interactive Ask Gemini Q&A state
  const [qaInput, setQaInput] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaAnswer, setQaAnswer] = useState<{ q: string; a: string; model: string } | null>(null);
  const [qaError, setQaError] = useState<string | null>(null);

  useEffect(() => {
    if (externalTab) {
      setTab(externalTab);
    }
  }, [externalTab]);

  useEffect(() => {
    setActiveFilePath(null);
    setActiveFileContent('');
    setFileQuery('');
    setQaAnswer(null);
    setQaError(null);
    setQaInput('');
  }, [repo.full_name]);

  const handleAskGemini = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deep || !qaInput.trim() || qaLoading) return;
    const question = qaInput.trim();
    setQaLoading(true);
    setQaError(null);
    try {
      const res = await askGeminiAboutRepo(repo, deep, question);
      setQaAnswer({ q: question, a: res.answer, model: res.model });
      setQaInput('');
      sfx.play('scan');
    } catch (err) {
      sfx.play('error');
      setQaError(err instanceof Error ? err.message : 'Gemini Q&A failed.');
    } finally {
      setQaLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'files' && !activeFilePath && deep) {
      const readmeItem = deep.tree.find((t) => /^readme(\.[a-z0-9]+)?$/i.test(t.path));
      if (readmeItem) {
        void openFile(readmeItem.path);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, deep]);

  const openFile = async (path: string) => {
    setActiveFilePath(path);
    setMdRendered(/\.md$/i.test(path));

    if (deep?.manifests) {
      if (deep.manifests[path]) {
        setActiveFileContent(deep.manifests[path]);
        return;
      }
      if (/^readme(\.[a-z0-9]+)?$/i.test(path) && deep.manifests['README.md']) {
        setActiveFileContent(deep.manifests['README.md']);
        return;
      }
    }

    setFileLoading(true);
    try {
      const content = await fetchFileContent(repo.full_name, path, repo.default_branch || 'HEAD');
      setActiveFileContent(content);
    } catch {
      setActiveFileContent(
        `// Preview unavailable offline or rate-limited for "${path}".\n// Open directly on GitHub: ${repo.html_url}/blob/${repo.default_branch}/${path}`
      );
    } finally {
      setFileLoading(false);
    }
  };

  const handleInspectFromDiagram = (path: string) => {
    setTab('files');
    onTabChange?.('files');
    void openFile(path);
  };

  const languageBreakdown = useMemo(() => {
    if (!deep) return [];
    const entries = Object.entries(deep.languages);
    const total = entries.reduce((sum, [, val]) => sum + val, 0) || 1;
    return entries
      .sort((a, b) => b[1] - a[1])
      .slice(0, 7)
      .map(([name, bytes]) => ({
        name,
        pct: Math.max(0.5, Number(((bytes / total) * 100).toFixed(1))),
        color: getLanguageColor(name),
      }));
  }, [deep]);

  const filteredTree = useMemo(() => {
    if (!deep) return [];
    const q = fileQuery.trim().toLowerCase();
    if (!q) return buildHierarchy(deep.tree);
    return deep.tree.filter((item) => item.type === 'blob' && item.path.toLowerCase().includes(q));
  }, [deep, fileQuery]);

  const toggleFolder = (folderPath: string) => {
    setOpenFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) next.delete(folderPath);
      else next.add(folderPath);
      return next;
    });
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      const isOpen = openFolders.has(node.path);
      if (node.type === 'tree') {
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleFolder(node.path)}
              style={{ paddingLeft: `${8 + depth * 14}px` }}
              className="w-full flex items-center gap-1.5 py-1.5 pr-2 rounded-md text-left text-xs text-slate-300 hover:bg-white/5 transition"
            >
              {isOpen ? (
                <ChevronDown className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              {isOpen ? (
                <FolderOpen className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              ) : (
                <Folder className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              )}
              <span className="font-mono text-[11.5px] truncate">{node.name}</span>
            </button>
            {isOpen && node.children.length > 0 && <div>{renderTreeNodes(node.children, depth + 1)}</div>}
          </div>
        );
      }

      const active = activeFilePath === node.path;
      return (
        <button
          key={node.path}
          type="button"
          onClick={() => {
            sfx.play('click');
            void openFile(node.path);
          }}
          style={{ paddingLeft: `${22 + depth * 14}px` }}
          className={`w-full flex items-center justify-between gap-2 py-1.5 pr-2 rounded-md text-left text-xs transition ${
            active
              ? 'bg-white/15 text-white border border-white/20'
              : 'text-slate-300 hover:bg-white/5'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
            <span className="font-mono text-[11.5px] truncate">{node.name}</span>
          </span>
          {node.size !== undefined && (
            <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
              {node.size >= 1024 ? `${(node.size / 1024).toFixed(1)}k` : `${node.size}B`}
            </span>
          )}
        </button>
      );
    });
  };

  const handleCopyClone = async () => {
    try {
      await navigator.clipboard.writeText(`git clone ${repo.html_url}.git`);
      sfx.play('click');
      setCopiedClone(true);
      window.setTimeout(() => setCopiedClone(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(activeFileContent);
      sfx.play('click');
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const lines = useMemo(() => activeFileContent.split('\n').slice(0, 500), [activeFileContent]);

  const ringR = 22;
  const ringCirc = 2 * Math.PI * ringR;
  const healthPct = deep ? deep.health.score : 0;
  const ringOffset = ringCirc - (healthPct / 100) * ringCirc;

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-white/10 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0"
                style={{ backgroundColor: getLanguageColor(repo.language) }}
              />
              <h2 className="text-base font-semibold text-white truncate">{repo.name}</h2>
              {deep && (
                <span
                  className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono uppercase border ${
                    deep.source === 'live'
                      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
                      : deep.source === 'cache'
                      ? 'bg-blue-500/12 text-blue-300 border-blue-400/25'
                      : 'bg-amber-500/12 text-amber-300 border-amber-400/25'
                  }`}
                >
                  {deep.source}
                </span>
              )}
              {repo.archived && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono uppercase bg-white/10 text-slate-300">
                  Archived
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400 line-clamp-2">
              {repo.description || 'No description provided for this repository.'}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onToggleExpand && (
              <button
                type="button"
                onClick={onToggleExpand}
                className="hidden md:inline-flex px-2 py-1 rounded-lg text-[11px] font-mono text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                {expandedWidth ? 'Compact' : 'Wide'}
              </button>
            )}
            <a
              href={repo.html_url}
              target="_blank"
              rel="noreferrer"
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              title="Open on GitHub"
            >
              <ExternalLink className="w-4 h-4" />
            </a>
            {!hideHeaderClose && (
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
                aria-label="Close inspector"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Clean Hairline Underline Tabs */}
        <div className="mt-3 flex items-center gap-4 border-b border-white/10 -mb-3 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'overview', label: 'Overview', icon: ShieldCheck },
              { id: 'files', label: 'Files', icon: Code2 },
              { id: 'diagram', label: 'GitDiagram', icon: Network },
              { id: 'pulse', label: 'Activity', icon: Activity },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  sfx.play('click');
                  setTab(item.id);
                  onTabChange?.(item.id);
                }}
                className={`flex items-center gap-1.5 pb-2.5 pt-1 text-xs font-medium border-b-2 transition shrink-0 whitespace-nowrap ${
                  active
                    ? 'border-white text-white'
                    : 'border-transparent text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {loading && !deep ? (
          <div className="space-y-3">
            <div className="h-24 rounded-xl rv-skeleton" />
            <div className="h-36 rounded-xl rv-skeleton" />
            <div className="h-28 rounded-xl rv-skeleton" />
          </div>
        ) : !deep ? (
          <div className="p-4 rounded-xl border border-white/10 bg-white/5 text-xs text-slate-400">
            Select a repository to inspect its architecture and telemetry.
          </div>
        ) : (
          <>
            {/* TAB 1: OVERVIEW & GEMINI BRIEF */}
            {tab === 'overview' && (
              <div className="space-y-4">
                {/* Gemini AI Architecture & Codebase Q&A */}
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />
                      <span className="text-xs font-semibold text-slate-100 truncate">
                        Gemini AI Codebase Analysis
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono border shrink-0 ${
                          hasGeminiKey
                            ? 'bg-emerald-500/12 text-emerald-300 border-emerald-400/25'
                            : 'bg-amber-500/12 text-amber-300 border-amber-400/25'
                        }`}
                      >
                        {hasGeminiKey ? 'Connected' : 'Key Not Set'}
                      </span>
                    </div>
                    {hasGeminiKey && (
                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => {
                          sfx.play('click');
                          onRunGemini();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-white/10 hover:bg-white/15 text-white transition disabled:opacity-60 shrink-0"
                      >
                        {aiLoading ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Sparkles className="w-3 h-3 text-blue-300" />
                        )}
                        {aiLoading ? 'Analyzing…' : aiAnalysis ? 'Re-analyze' : 'Analyze Repo'}
                      </button>
                    )}
                  </div>

                  {!hasGeminiKey && !aiAnalysis ? (
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      Add <code className="text-slate-200">GEMINI_API_KEY=...</code> in{' '}
                      <code className="text-slate-200">.env.local</code> to activate live Gemini 3.8
                      Flash architecture briefs, AI GitDiagrams, and codebase Q&amp;A (key stays
                      strictly server-side).
                    </p>
                  ) : aiLoading && !aiAnalysis ? (
                    <div className="space-y-2">
                      <div className="h-3.5 w-3/4 rounded rv-skeleton" />
                      <div className="h-3.5 w-5/6 rounded rv-skeleton" />
                    </div>
                  ) : aiError && !aiAnalysis ? (
                    <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-[11px] font-mono text-rose-300">
                      {aiError}
                    </div>
                  ) : aiAnalysis ? (
                    <div className="space-y-2.5">
                      <div className="inline-block px-2 py-0.5 rounded bg-blue-500/15 border border-blue-400/25 font-mono text-[10.5px] text-blue-200">
                        {aiAnalysis.architecturePattern}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-300">{aiAnalysis.summary}</p>
                      {aiAnalysis.highlights.length > 0 && (
                        <ul className="space-y-1">
                          {aiAnalysis.highlights.map((h, i) => (
                            <li key={i} className="text-[11.5px] text-slate-300 flex items-start gap-2">
                              <span className="text-emerald-400 mt-0.5">•</span>
                              <span>{h}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {aiAnalysis.risks.length > 0 && (
                        <div className="pt-1.5 border-t border-white/8 space-y-1">
                          {aiAnalysis.risks.map((r, i) => (
                            <div key={i} className="text-[11px] text-amber-200/80 flex items-start gap-2">
                              <span className="text-amber-400">!</span>
                              <span>{r}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Interactive Ask Gemini Q&A (active when server key configured) */}
                  {hasGeminiKey && (
                    <div className="pt-2 border-t border-white/[0.08] space-y-2">
                      <form onSubmit={handleAskGemini} className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={qaInput}
                          onChange={(e) => setQaInput(e.target.value)}
                          placeholder={`Ask Gemini about ${repo.name}…`}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0B0D12] border border-white/10 text-[11px] text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                        />
                        <button
                          type="submit"
                          disabled={qaLoading || !qaInput.trim()}
                          className="p-1.5 rounded-lg bg-white text-slate-950 hover:bg-slate-200 transition disabled:opacity-40 shrink-0"
                          title="Ask Gemini"
                        >
                          {qaLoading ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </form>

                      {qaLoading && (
                        <div className="text-[11px] font-mono text-slate-400">
                          Thinking with Gemini 3.8 Flash…
                        </div>
                      )}

                      {qaError && (
                        <div className="text-[11px] text-rose-300 font-mono">{qaError}</div>
                      )}

                      {qaAnswer && (
                        <div className="p-2.5 rounded-lg bg-[#0B0D12] border border-white/10 space-y-1">
                          <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                            <span className="truncate">Q: {qaAnswer.q}</span>
                            <span className="shrink-0 ml-2">{qaAnswer.model}</span>
                          </div>
                          <p className="text-[11.5px] leading-relaxed text-slate-200 whitespace-pre-wrap">
                            {qaAnswer.a}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Metrics Grid */}
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {[
                    { k: 'Stars', v: formatCompactNumber(repo.stargazers_count) },
                    { k: 'Forks', v: formatCompactNumber(repo.forks_count) },
                    { k: 'Watchers', v: formatCompactNumber(repo.watchers_count) },
                    { k: 'Issues', v: formatCompactNumber(repo.open_issues_count) },
                    { k: 'Size', v: formatRepoSize(repo.size) },
                    { k: 'Updated', v: formatRelativeDate(repo.pushed_at) },
                  ].map((stat) => (
                    <div
                      key={stat.k}
                      className="px-2.5 py-2 rounded-xl bg-white/[0.025] border border-white/8"
                    >
                      <div className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                        {stat.k}
                      </div>
                      <div className="mt-0.5 font-mono text-sm font-semibold text-slate-100 tabular-nums">
                        {stat.v}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Metadata row */}
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-400">
                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                    License: {repo.license?.spdx_id || 'None'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                    Branch: {repo.default_branch}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                    Created: {new Date(repo.created_at).getFullYear()}
                  </span>
                </div>

                {/* Language Bar */}
                {languageBreakdown.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                    <div className="flex items-center justify-between text-xs font-medium text-slate-300 mb-2">
                      <span>Languages</span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {languageBreakdown.length} detected
                      </span>
                    </div>
                    <div className="h-2 w-full rounded-full overflow-hidden flex bg-black/40">
                      {languageBreakdown.map((lang) => (
                        <div
                          key={lang.name}
                          style={{ width: `${lang.pct}%`, backgroundColor: lang.color }}
                        />
                      ))}
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1.5">
                      {languageBreakdown.map((lang) => (
                        <div key={lang.name} className="flex items-center gap-1.5 text-[11px]">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: lang.color }}
                          />
                          <span className="text-slate-200">{lang.name}</span>
                          <span className="font-mono text-slate-400 tabular-nums">{lang.pct}%</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Production Readiness Health Score */}
                <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="flex items-center justify-between gap-3 mb-3">
                    <div>
                      <div className="text-xs font-semibold text-slate-100">
                        Production Readiness
                      </div>
                      <p className="text-[11px] text-slate-400">
                        Root tree, CI workflows, test coverage &amp; cadence
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="relative w-13 h-13 flex items-center justify-center">
                        <svg className="w-13 h-13 -rotate-90" width="52" height="52" viewBox="0 0 56 56">
                          <circle
                            cx="28"
                            cy="28"
                            r={ringR}
                            fill="none"
                            stroke="rgba(255,255,255,0.08)"
                            strokeWidth="4.5"
                          />
                          <circle
                            cx="28"
                            cy="28"
                            r={ringR}
                            fill="none"
                            stroke={gradeColor(deep.health.grade)}
                            strokeWidth="4.5"
                            strokeLinecap="round"
                            strokeDasharray={ringCirc}
                            strokeDashoffset={ringOffset}
                          />
                        </svg>
                        <span className="absolute font-mono text-xs font-bold text-white tabular-nums">
                          {deep.health.score}
                        </span>
                      </div>
                      <div
                        className="w-9 h-9 rounded-lg flex items-center justify-center font-mono text-sm font-bold border"
                        style={{
                          color: gradeColor(deep.health.grade),
                          borderColor: `${gradeColor(deep.health.grade)}55`,
                          backgroundColor: `${gradeColor(deep.health.grade)}15`,
                        }}
                      >
                        {deep.health.grade}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {deep.health.checks.map((chk) => (
                      <div
                        key={chk.id}
                        className="flex items-start gap-2 p-2 rounded-lg bg-black/30 border border-white/5"
                      >
                        {chk.passed ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 mt-0.5 shrink-0" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5 text-slate-500 mt-0.5 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1 text-[11.5px]">
                            <span className={chk.passed ? 'text-slate-200 font-medium' : 'text-slate-400'}>
                              {chk.label}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                              {chk.points}/{chk.maxPoints}
                            </span>
                          </div>
                          <div className="text-[10.5px] text-slate-500 truncate">{chk.detail}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Stack Radar */}
                <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-semibold text-slate-100">Detected Stack</span>
                    <span className="text-[10.5px] font-mono text-slate-500">Manifests &amp; tree</span>
                  </div>
                  {deep.stack.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {deep.stack.map((item) => (
                        <span
                          key={item.name}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] bg-black/35 border border-white/10 text-slate-200"
                        >
                          <span className="font-medium">{item.name}</span>
                          {item.version && (
                            <span className="font-mono text-[10px] text-slate-500">{item.version}</span>
                          )}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">No dependency manifest detected at root.</p>
                  )}
                </div>
              </div>
            )}

            {/* TAB 2: FILE EXPLORER & CODE VIEWER */}
            {tab === 'files' && (
              <div className="flex flex-col gap-3">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileQuery}
                    onChange={(e) => setFileQuery(e.target.value)}
                    placeholder={`Filter ${deep.tree.length} repository paths…`}
                    className="w-full pl-8 pr-3 py-2 rounded-xl bg-black/45 border border-white/10 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-white/30"
                  />
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  <div className="lg:col-span-5 max-h-60 lg:max-h-[420px] overflow-y-auto rounded-xl border border-white/10 bg-black/35 p-2">
                    {fileQuery.trim()
                      ? (filteredTree as TreeItem[]).slice(0, 80).map((item) => (
                          <button
                            key={item.path}
                            type="button"
                            onClick={() => {
                              sfx.play('click');
                              void openFile(item.path);
                            }}
                            className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-left font-mono text-[11px] transition ${
                              activeFilePath === item.path
                                ? 'bg-white/15 text-white'
                                : 'text-slate-300 hover:bg-white/5'
                            }`}
                          >
                            <FileCode2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span className="truncate">{item.path}</span>
                          </button>
                        ))
                      : renderTreeNodes(filteredTree as TreeNode[])}
                  </div>

                  <div className="lg:col-span-7 rounded-xl border border-white/10 bg-[#07090E] overflow-hidden flex flex-col min-h-[260px] max-h-[420px]">
                    <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-black/40">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        <span className="font-mono text-[11px] text-slate-200 truncate">
                          {activeFilePath || 'Select a file to inspect'}
                        </span>
                      </div>

                      {activeFilePath && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="font-mono text-[10px] text-slate-500 hidden sm:inline tabular-nums">
                            {lines.length}L
                          </span>
                          {/\.md$/i.test(activeFilePath) && (
                            <button
                              type="button"
                              onClick={() => setMdRendered((v) => !v)}
                              className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-slate-300"
                            >
                              {mdRendered ? 'Raw' : 'Preview'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={handleCopyCode}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-slate-300"
                          >
                            {copiedCode ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                            {copiedCode ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex-1 overflow-auto p-3 text-xs">
                      {fileLoading ? (
                        <div className="space-y-2">
                          <div className="h-4 w-3/4 rounded rv-skeleton" />
                          <div className="h-4 w-5/6 rounded rv-skeleton" />
                          <div className="h-4 w-2/3 rounded rv-skeleton" />
                        </div>
                      ) : !activeFilePath ? (
                        <div className="h-full flex items-center justify-center text-slate-500 font-mono text-[11px]">
                          Click any file from the tree to read source lines.
                        </div>
                      ) : /\.md$/i.test(activeFilePath) && mdRendered ? (
                        <div
                          className="prose prose-invert max-w-none text-xs leading-relaxed text-slate-300"
                          dangerouslySetInnerHTML={{
                            __html: renderSimpleMarkdown(activeFileContent.slice(0, 12000)),
                          }}
                        />
                      ) : (
                        <table className="w-full font-mono text-[11px] leading-5 border-collapse">
                          <tbody>
                            {lines.map((line, i) => {
                              const formatted = formatCodeLine(line);
                              return (
                                <tr key={i} className="hover:bg-white/[0.03]">
                                  <td className="select-none pr-3 text-right text-slate-600 align-top w-8 tabular-nums">
                                    {i + 1}
                                  </td>
                                  <td className={`${formatted.tone} whitespace-pre`}>
                                    {formatted.text || ' '}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 3: GITDIAGRAM */}
            {tab === 'diagram' && (
              <GitDiagramView
                repo={repo}
                deep={deep}
                aiAnalysis={aiAnalysis}
                aiLoading={aiLoading}
                hasGeminiKey={hasGeminiKey}
                onRunGemini={onRunGemini}
                onInspectFile={handleInspectFromDiagram}
              />
            )}

            {/* TAB 4: ACTIVITY */}
            {tab === 'pulse' && (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-black/35 border border-white/10 flex items-center justify-between gap-2">
                  <code className="font-mono text-[11px] text-slate-300 truncate">
                    git clone {repo.html_url}.git
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyClone}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] text-slate-200 shrink-0"
                  >
                    {copiedClone ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                    {copiedClone ? 'Copied' : 'Clone'}
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100 mb-2.5">
                    <GitCommit className="w-4 h-4 text-slate-300" />
                    Recent Commits
                  </div>
                  <div className="space-y-2">
                    {deep.commits.length > 0 ? (
                      deep.commits.map((c) => (
                        <a
                          key={c.sha}
                          href={c.htmlUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-start gap-2.5 p-2.5 rounded-lg bg-black/30 hover:bg-white/[0.05] border border-white/5 transition"
                        >
                          {c.authorAvatar ? (
                            <img
                              src={c.authorAvatar}
                              alt={c.authorName}
                              className="w-6 h-6 rounded-full border border-white/10 shrink-0 mt-0.5"
                              loading="lazy"
                            />
                          ) : (
                            <div className="w-6 h-6 rounded-full bg-slate-800 border border-white/10 shrink-0 mt-0.5 flex items-center justify-center text-[10px] font-mono text-slate-300">
                              {c.authorName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs text-slate-200 font-medium truncate">
                                {c.message}
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                {c.sha}
                              </span>
                            </div>
                            <div className="mt-1 flex items-center gap-2 text-[10.5px] font-mono text-slate-500">
                              <span>{c.authorLogin || c.authorName}</span>
                              <span>•</span>
                              <span>{formatRelativeDate(c.date)}</span>
                            </div>
                          </div>
                        </a>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500">No recent commit history returned.</p>
                    )}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.025] border border-white/10">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-100 mb-2.5">
                    <Users className="w-4 h-4 text-slate-300" />
                    Top Contributors
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {deep.contributors.length > 0 ? (
                      deep.contributors.map((contrib) => (
                        <a
                          key={contrib.login}
                          href={contrib.html_url}
                          target="_blank"
                          rel="noreferrer"
                          className="flex items-center gap-2.5 p-2 rounded-lg bg-black/30 hover:bg-white/[0.05] border border-white/5 transition"
                        >
                          <img
                            src={contrib.avatar_url}
                            alt={contrib.login}
                            className="w-7 h-7 rounded-full border border-white/10 bg-slate-800"
                            loading="lazy"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-slate-200 truncate">
                              @{contrib.login}
                            </div>
                            <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                              {contrib.contributions.toLocaleString()} commits
                            </div>
                          </div>
                        </a>
                      ))
                    ) : (
                      <p className="text-xs text-slate-500">Contributor stats unavailable.</p>
                    )}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
