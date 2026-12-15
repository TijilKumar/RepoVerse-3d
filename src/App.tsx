import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Code2,
  Compass,
  Cpu,
  Dna,
  Folder,
  FolderOpen,
  Globe2,
  Hexagon,
  KeyRound,
  Layers,
  Loader2,
  Navigation,
  Network,
  Orbit,
  Palette,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Tag,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  AiRepoAnalysis,
  DiagramNode,
  GitHubRepo,
  RepoDeepData,
  ThemeId,
  ToastMessage,
  UniversePayload,
  ViewMode,
} from './types/github';
import { SHOWCASE_PRESETS, SHOWCASE_UNIVERSES } from './data/showcaseCache';
import {
  fetchRepoDeepData,
  fetchUniverse,
  getRateLimitInfo,
  GitHubRateLimitError,
} from './services/githubApi';
import {
  analyzeRepoWithGemini,
  checkGeminiAvailable,
  getCachedAiAnalysis,
} from './services/geminiApi';
import { buildGitDiagram } from './utils/gitDiagram';
import { analyzeDeveloperDna } from './utils/dnaAnalyzer';
import { formatCompactNumber, getLanguageColor } from './utils/languages';
import { applyThemeCssVars, SCENE_THEMES } from './utils/themes';
import { sfx } from './utils/sfx';
import { CameraPreset, Universe3D } from './components/Universe3D';
import { InspectorTab, RepoInspector } from './components/RepoInspector';
import { DnaModal } from './components/DnaModal';
import { BattleModal } from './components/BattleModal';
import { HoloCardModal } from './components/HoloCardModal';
import { TokenModal } from './components/TokenModal';
import { ToastContainer } from './components/Toast';

type MobileTab = 'world' | 'repos' | 'xray' | 'diagram' | 'studio';

export function App() {
  const [universe, setUniverse] = useState<UniversePayload>(SHOWCASE_UNIVERSES.torvalds);
  const [searchInput, setSearchInput] = useState('torvalds');
  const [loadingUniverse, setLoadingUniverse] = useState(false);

  const [viewMode, setViewMode] = useState<ViewMode>('city');
  const [themeId, setThemeId] = useState<ThemeId>('obsidian');
  const [autoTour, setAutoTour] = useState(false);
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [flythrough, setFlythrough] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('iso');
  const [resetSignal, setResetSignal] = useState(0);
  const [snapshotSignal, setSnapshotSignal] = useState(0);
  const [fps, setFps] = useState(60);

  // Explorer & Inspector states
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [statsFolderOpen, setStatsFolderOpen] = useState(true);
  const [highlightedRepo, setHighlightedRepo] = useState<GitHubRepo | null>(null);
  const [selectedRepo, setSelectedRepo] = useState<GitHubRepo | null>(null);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [selectedModule, setSelectedModule] = useState<DiagramNode | null>(null);
  const [deepCache, setDeepCache] = useState<Record<string, RepoDeepData>>({});
  const [loadingDeep, setLoadingDeep] = useState(false);
  const [inspectorWide, setInspectorWide] = useState(false);

  // Server-side Gemini AI state
  const [aiCache, setAiCache] = useState<Record<string, AiRepoAnalysis>>({});
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);

  const [repoFilter, setRepoFilter] = useState('');
  const [themeMenuOpen, setThemeMenuOpen] = useState(false);

  // Dedicated Mobile App Shell states
  const [mobileTab, setMobileTab] = useState<MobileTab>('world');
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileInspectorTab, setMobileInspectorTab] = useState<InspectorTab>('overview');
  const [showMobileLabels, setShowMobileLabels] = useState(false);

  // Modals
  const [dnaOpen, setDnaOpen] = useState(false);
  const [battleOpen, setBattleOpen] = useState(false);
  const [holoOpen, setHoloOpen] = useState(false);
  const [tokenOpen, setTokenOpen] = useState(false);
  const [muted, setMuted] = useState(() => sfx.isMuted());
  const [rateInfo, setRateInfo] = useState(() => getRateLimitInfo());

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const pushToast = useCallback((toast: Omit<ToastMessage, 'id'>) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    applyThemeCssVars(themeId);
  }, [themeId]);

  useEffect(() => {
    let active = true;
    checkGeminiAvailable()
      .then((available) => {
        if (active) setHasGeminiKey(available);
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const exitRepoCity = useCallback(() => {
    sfx.play('click');
    setSelectedRepo(null);
    setSelectedModule(null);
    setInspectorOpen(false);
    setResetSignal((s) => s + 1);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTyping = target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA';

      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !isTyping)) {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      } else if (e.key === 'Escape') {
        setThemeMenuOpen(false);
        setMobileSearchOpen(false);
        if (dnaOpen) setDnaOpen(false);
        else if (battleOpen) setBattleOpen(false);
        else if (holoOpen) setHoloOpen(false);
        else if (tokenOpen) setTokenOpen(false);
        else if (inspectorOpen) setInspectorOpen(false);
        else if (selectedRepo) exitRepoCity();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [dnaOpen, battleOpen, holoOpen, tokenOpen, inspectorOpen, selectedRepo, exitRepoCity]);

  const dna = useMemo(
    () => analyzeDeveloperDna(universe.user, universe.repos),
    [universe.user, universe.repos]
  );

  // Enter Level 2 Repo 3D City + Open X-Ray Inspector
  const enterRepoAndInspect = useCallback(
    async (
      repo: GitHubRepo,
      openDrawer = true,
      seedOverride?: Record<string, RepoDeepData>,
      isShowcaseSource = universe.source === 'showcase'
    ) => {
      setHighlightedRepo(repo);
      setSelectedRepo(repo);
      setSelectedModule(null);
      setInspectorOpen(openDrawer);
      setAutoTour(false);
      setFlythrough(false);
      setAiError(null);

      const cachedAi = getCachedAiAnalysis(repo.full_name);
      if (cachedAi) {
        setAiCache((prev) => ({ ...prev, [repo.full_name.toLowerCase()]: cachedAi }));
      }

      const key = `${repo.full_name.toLowerCase()}:${isShowcaseSource ? 'sc' : 'live'}`;
      if (deepCache[key]) return;

      setLoadingDeep(true);
      try {
        const deep = await fetchRepoDeepData(
          repo,
          seedOverride || universe.deepSeeds,
          isShowcaseSource
        );
        setDeepCache((prev) => ({ ...prev, [key]: deep }));
        setRateInfo(getRateLimitInfo());
      } finally {
        setLoadingDeep(false);
      }
    },
    [deepCache, universe.deepSeeds, universe.source]
  );

  const activeShowcaseRepo = selectedRepo || highlightedRepo || universe.repos[0] || null;

  const currentDeep = selectedRepo
    ? deepCache[
        `${selectedRepo.full_name.toLowerCase()}:${universe.source === 'showcase' ? 'sc' : 'live'}`
      ] || null
    : null;

  const currentAiAnalysis = activeShowcaseRepo
    ? aiCache[activeShowcaseRepo.full_name.toLowerCase()] || null
    : null;

  const interiorGraph = useMemo(() => {
    if (!selectedRepo || !currentDeep) return null;
    return buildGitDiagram(selectedRepo, currentDeep.tree, currentDeep.manifests, currentAiAnalysis);
  }, [selectedRepo, currentDeep, currentAiAnalysis]);

  const runGeminiForRepo = useCallback(
    async (repo: GitHubRepo, deep: RepoDeepData, force = false) => {
      const ready = await checkGeminiAvailable(true);
      setHasGeminiKey(ready);
      if (!ready) return;
      setAiLoading(true);
      setAiError(null);
      try {
        const analysis = await analyzeRepoWithGemini(repo, deep, { force });
        setAiCache((prev) => ({
          ...prev,
          [repo.full_name.toLowerCase()]: analysis,
        }));
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Server analysis unavailable.';
        setAiError(msg);
        if (force) {
          sfx.play('error');
          pushToast({
            type: 'error',
            title: 'Gemini Analysis Failed',
            description: msg,
          });
        }
      } finally {
        setAiLoading(false);
      }
    },
    [pushToast]
  );

  useEffect(() => {
    if (
      selectedRepo &&
      currentDeep &&
      hasGeminiKey &&
      !aiCache[selectedRepo.full_name.toLowerCase()] &&
      !aiLoading &&
      !aiError
    ) {
      void runGeminiForRepo(selectedRepo, currentDeep, false);
    }
  }, [selectedRepo, currentDeep, hasGeminiKey, aiCache, aiLoading, aiError, runGeminiForRepo]);

  const handleLoadTarget = async (target: string, forceLive = false) => {
    const clean = target.trim();
    if (!clean) return;
    setLoadingUniverse(true);
    setAutoTour(false);
    setFlythrough(false);
    setThemeMenuOpen(false);

    try {
      const { payload, warning } = await fetchUniverse(clean, { forceLive });
      setUniverse(payload);
      setSearchInput(payload.focusRepo || payload.user.login);
      setSelectedRepo(null);
      setHighlightedRepo(payload.repos[0] || null);
      setInspectorOpen(false);
      setSelectedModule(null);
      setRepoFilter('');
      setResetSignal((s) => s + 1);
      setRateInfo(getRateLimitInfo());
      sfx.play('scan');

      if (warning) {
        pushToast({
          type: 'warning',
          title: 'Using Offline Showcase Cache',
          description: warning,
        });
      }

      if (payload.focusRepo) {
        const match = payload.repos.find(
          (r) => r.full_name.toLowerCase() === payload.focusRepo!.toLowerCase()
        );
        if (match) {
          void enterRepoAndInspect(
            match,
            true,
            payload.deepSeeds,
            payload.source === 'showcase'
          );
        }
      }
    } catch (err) {
      sfx.play('error');
      setRateInfo(getRateLimitInfo());
      if (err instanceof GitHubRateLimitError) {
        pushToast({
          type: 'warning',
          title: 'GitHub Rate Limit Reached',
          description: 'Add a free GitHub Token (5,000 req/hr) in Token settings.',
        });
        setTokenOpen(true);
      } else {
        pushToast({
          type: 'error',
          title: 'Target Lookup Failed',
          description: err instanceof Error ? err.message : 'Check username or owner/repo spelling.',
        });
      }
    } finally {
      setLoadingUniverse(false);
    }
  };

  const filteredRepos = useMemo(() => {
    const q = repoFilter.trim().toLowerCase();
    return q
      ? universe.repos.filter(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            (r.language && r.language.toLowerCase().includes(q)) ||
            (r.description && r.description.toLowerCase().includes(q))
        )
      : universe.repos;
  }, [universe.repos, repoFilter]);

  const stepMobileTarget = useCallback(
    (delta: number) => {
      sfx.play('hover');
      if (selectedRepo && interiorGraph && interiorGraph.nodes.length > 0) {
        const nodes = interiorGraph.nodes;
        const currIdx = selectedModule ? nodes.findIndex((n) => n.id === selectedModule.id) : 0;
        const nextIdx = (currIdx + delta + nodes.length) % nodes.length;
        setSelectedModule(nodes[nextIdx]);
        return;
      }
      if (universe.repos.length > 0) {
        const currIdx = highlightedRepo
          ? universe.repos.findIndex((r) => r.id === highlightedRepo.id)
          : 0;
        const baseIdx = currIdx < 0 ? 0 : currIdx;
        const nextIdx = (baseIdx + delta + universe.repos.length) % universe.repos.length;
        setHighlightedRepo(universe.repos[nextIdx]);
      }
    },
    [selectedRepo, interiorGraph, selectedModule, universe.repos, highlightedRepo]
  );

  const openMobileInspector = useCallback(
    (inspTab: InspectorTab) => {
      const targetRepo = selectedRepo || activeShowcaseRepo;
      setMobileInspectorTab(inspTab);
      setMobileTab(inspTab === 'diagram' ? 'diagram' : 'xray');
      if (targetRepo && (!selectedRepo || selectedRepo.id !== targetRepo.id)) {
        void enterRepoAndInspect(targetRepo, false);
      }
    },
    [selectedRepo, activeShowcaseRepo, enterRepoAndInspect]
  );

  return (
    <div className="relative w-full h-[100dvh] overflow-hidden bg-[#060A13] text-slate-100 select-none md:select-auto">
      {/* FULLSCREEN 3D CIRCUIT BOARD CANVAS (Stays mounted for instant mobile tab switch) */}
      <div className="w-full h-full">
        <Universe3D
          user={universe.user}
          repos={universe.repos}
          viewMode={viewMode}
          themeId={themeId}
          selectedRepoId={selectedRepo?.id ?? null}
          highlightedRepoId={highlightedRepo?.id ?? null}
          autoTour={autoTour}
          autoOrbit={autoOrbit}
          flythrough={flythrough}
          cameraPreset={cameraPreset}
          resetSignal={resetSignal}
          snapshotSignal={snapshotSignal}
          showMobileLabels={showMobileLabels}
          onHighlightRepo={(repo) => setHighlightedRepo(repo)}
          onSelectRepo={(repo) => void enterRepoAndInspect(repo, false)}
          onOpenRepoCode={(repo) => void enterRepoAndInspect(repo, true)}
          onStopCameraModes={() => {
            setAutoTour(false);
            setFlythrough(false);
            setAutoOrbit(false);
          }}
          onFpsUpdate={setFps}
          interiorRepo={selectedRepo}
          interiorGraph={interiorGraph}
          selectedModuleId={selectedModule?.id ?? null}
          onSelectModule={(mod) => {
            setSelectedModule(mod);
            setInspectorOpen(true);
          }}
        />
      </div>

      {/* =====================================================================
          DESKTOP TOP HEADER BAR + FLOATING SUB-PILL DOCK
      ===================================================================== */}
      <header className="hidden md:block fixed top-0 left-0 right-0 z-30 pointer-events-none">
        {/* Row 1: Main Header */}
        <div className="pointer-events-auto h-12 px-4 flex items-center justify-between gap-3 bg-[#090E1A]/90 backdrop-blur-xl border-b border-white/[0.08]">
          {/* Left: Hexagon Brand + Breadcrumb */}
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center">
              <Hexagon className="w-4 h-4 text-sky-400" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-white">RepoVerse</span>
            <span className="text-slate-600">/</span>
            {selectedRepo ? (
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  onClick={exitRepoCity}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/[0.06] hover:bg-white/[0.12] text-xs font-mono text-slate-300 transition"
                >
                  <ArrowLeft className="w-3 h-3" />@{universe.user.login}
                </button>
                <span className="text-slate-600">/</span>
                <span className="text-xs font-mono font-medium text-sky-300 truncate max-w-[140px]">
                  {selectedRepo.name}
                </span>
              </div>
            ) : (
              <span className="text-xs font-mono text-slate-400">
                @{universe.user.login}
              </span>
            )}
          </div>

          {/* Center: Search Input + Load Button */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLoadTarget(searchInput, false);
            }}
            className="flex-1 max-w-md flex items-center gap-1.5 min-w-0"
          >
            <div className="relative flex-1 min-w-0">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search or load repo..."
                className="w-full pl-8 pr-10 py-1.5 rounded-lg bg-[#0E1525] border border-white/10 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
              />
              <span className="hidden lg:inline-flex absolute right-2 top-1/2 -translate-y-1/2 px-1 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[9.5px] text-slate-500 pointer-events-none">
                ⌘K
              </span>
            </div>
            <button
              type="submit"
              disabled={loadingUniverse}
              className="px-3.5 py-1.5 rounded-lg text-xs font-medium bg-sky-600 hover:bg-sky-500 text-white transition shrink-0 disabled:opacity-60"
            >
              {loadingUniverse ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Load'}
            </button>
          </form>

          {/* Right: Agents Status Pill + Utility Icons */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                void checkGeminiAvailable(true).then((ready) => {
                  setHasGeminiKey(ready);
                  pushToast({
                    type: ready ? 'success' : 'info',
                    title: ready ? 'Gemini 3.8 Flash Active' : 'Gemini Proxy Ready for Key',
                    description: ready
                      ? 'Click any building to view live AI analysis & GitDiagram.'
                      : 'Add GEMINI_API_KEY in .env.local to activate live Gemini analysis.',
                  });
                });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#0E1627] border border-sky-400/25 text-xs font-mono text-slate-200 hover:border-sky-400/50 transition"
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  hasGeminiKey ? 'bg-sky-400' : 'bg-amber-400'
                }`}
              />
              <span>Agents · 1</span>
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setTokenOpen(true);
              }}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition relative"
              title={`GitHub Token (${rateInfo.remaining}/${rateInfo.limit})`}
            >
              <KeyRound className="w-4 h-4" />
              <span
                className={`absolute top-1 right-1 w-1.5 h-1.5 rounded-full ${
                  rateInfo.hasToken ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setMuted(sfx.toggleMute())}
              className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition"
              title={muted ? 'Unmute SFX' : 'Mute SFX'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Row 2: Centered Floating Pill Sub-Toolbar (Desktop) */}
        <div className="hidden md:flex justify-center pt-2.5 px-4">
          <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1322]/90 backdrop-blur-xl border border-white/10 shadow-xl">
            {SHOWCASE_PRESETS.map((preset) => {
              const active = universe.user.login.toLowerCase() === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    void handleLoadTarget(preset, false);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition ${
                    active
                      ? 'bg-white/12 text-white border border-white/15'
                      : 'text-slate-400 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {preset}
                </button>
              );
            })}

            <div className="w-px h-4 bg-white/10 mx-1" />

            <button
              type="button"
              onClick={() => {
                if (activeShowcaseRepo) {
                  void enterRepoAndInspect(activeShowcaseRepo, true);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                hasGeminiKey
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/35'
                  : 'bg-white/5 text-slate-300 hover:text-white'
              }`}
            >
              <Sparkles className="w-3 h-3 text-sky-400" />
              AI: Gemini
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                if (selectedRepo) exitRepoCity();
                setViewMode('city');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                viewMode === 'city' && !selectedRepo
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Building2 className="w-3 h-3" />
              Campus
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                if (selectedRepo) exitRepoCity();
                setViewMode('galaxy');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                viewMode === 'galaxy' && !selectedRepo
                  ? 'bg-white/12 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Orbit className="w-3 h-3" />
              Orrery
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  sfx.play('click');
                  setThemeMenuOpen((v) => !v);
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
              >
                <Palette className="w-3 h-3" />
                {SCENE_THEMES[themeId].shortLabel}
              </button>

              {themeMenuOpen && (
                <div className="absolute left-0 mt-2 w-48 p-1 rounded-xl rv-panel z-50">
                  {(Object.keys(SCENE_THEMES) as ThemeId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        sfx.play('click');
                        setThemeId(id);
                        setThemeMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs ${
                        themeId === id
                          ? 'bg-white/15 text-white font-medium'
                          : 'text-slate-300 hover:bg-white/5'
                      }`}
                    >
                      <span>{SCENE_THEMES[id].label}</span>
                      <span
                        className="w-2.5 h-2.5 rounded-full border border-white/25"
                        style={{ backgroundColor: SCENE_THEMES[id].bgHex }}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setDnaOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
            >
              <Dna className="w-3 h-3" />
              DNA
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.play('battle');
                setBattleOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
            >
              <Swords className="w-3 h-3" />
              Battle
            </button>

            <button
              type="button"
              onClick={() => {
                sfx.play('scan');
                setHoloOpen(true);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
            >
              <Layers className="w-3 h-3" />
              Card
            </button>
          </div>
        </div>

      </header>

      {/* =====================================================================
          LEFT FLOATING EXPLORER PANEL (Desktop — Matches Screenshot!)
      ===================================================================== */}
      {sidebarOpen ? (
        <aside className="hidden md:flex fixed top-[106px] left-4 bottom-16 z-20 w-[248px] flex-col rounded-xl bg-[#0D1322]/85 backdrop-blur-xl border border-white/10 shadow-2xl overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span className="text-xs font-semibold text-white">Explorer</span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleLoadTarget(universe.user.login, true)}
                title="Refresh live GitHub data"
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <RefreshCw className={`w-3 h-3 ${loadingUniverse ? 'animate-spin' : ''}`} />
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-white"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {/* Repository Stats Summary */}
            <div className="px-2 py-1.5 rounded-lg bg-white/[0.025] border border-white/[0.06]">
              <div className="text-[10.5px] font-mono text-slate-400">Repository Stats</div>
              <div className="mt-1 flex items-center justify-between text-[11px] font-mono text-slate-200 tabular-nums">
                <span>★ {formatCompactNumber(dna.totalStars)}</span>
                <span>{universe.user.public_repos} repos</span>
                <span>{formatCompactNumber(universe.user.followers)} fol</span>
              </div>
            </div>

            {/* Collapsible @username Folder */}
            <div>
              <button
                type="button"
                onClick={() => setStatsFolderOpen((v) => !v)}
                className="w-full flex items-center gap-1.5 px-1.5 py-1 rounded text-xs font-medium text-slate-200 hover:bg-white/5"
              >
                {statsFolderOpen ? (
                  <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                )}
                {statsFolderOpen ? (
                  <FolderOpen className="w-3.5 h-3.5 text-sky-400" />
                ) : (
                  <Folder className="w-3.5 h-3.5 text-sky-400" />
                )}
                <span className="font-mono text-[11.5px] truncate">@{universe.user.login}</span>
              </button>

              {statsFolderOpen && (
                <div className="mt-1 pl-3 space-y-0.5">
                  {selectedRepo && interiorGraph ? (
                    <>
                      <button
                        type="button"
                        onClick={exitRepoCity}
                        className="w-full flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-mono text-sky-300 hover:bg-white/5"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        Back to all repos
                      </button>
                      {interiorGraph.nodes.map((node) => (
                        <button
                          key={node.id}
                          type="button"
                          onClick={() => {
                            sfx.play('click');
                            setSelectedModule(node);
                          }}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left text-[11px] transition ${
                            selectedModule?.id === node.id
                              ? 'bg-sky-500/20 text-white border border-sky-400/30'
                              : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: node.color }}
                            />
                            <span className="truncate">{node.label}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {node.files.length}
                          </span>
                        </button>
                      ))}
                    </>
                  ) : (
                    filteredRepos.map((r) => {
                      const active = activeShowcaseRepo?.id === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => {
                            sfx.play('scan');
                            void enterRepoAndInspect(r, false);
                          }}
                          onDoubleClick={() => void enterRepoAndInspect(r, true)}
                          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded text-left text-[11.5px] transition ${
                            active
                              ? 'bg-sky-500/18 text-white border border-sky-400/25'
                              : 'text-slate-300 hover:bg-white/5'
                          }`}
                        >
                          <span className="flex items-center gap-1.5 min-w-0">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: getLanguageColor(r.language) }}
                            />
                            <span className="truncate font-mono text-[11px]">{r.name}</span>
                          </span>
                          <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                            {formatCompactNumber(r.stargazers_count)}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Search Filter at Bottom */}
          <div className="p-2.5 border-t border-white/[0.08] shrink-0">
            <div className="relative">
              <Search className="w-3 h-3 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={repoFilter}
                onChange={(e) => setRepoFilter(e.target.value)}
                placeholder="Search Filter"
                className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-[#080C16] border border-white/10 text-[11px] font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/40"
              />
            </div>
          </div>
        </aside>
      ) : (
        <button
          type="button"
          onClick={() => setSidebarOpen(true)}
          className="hidden md:flex fixed top-[106px] left-4 z-20 items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0D1322]/90 border border-white/10 text-xs text-slate-300 hover:text-white"
        >
          <ChevronRight className="w-3.5 h-3.5" />
          Explorer
        </button>
      )}

      {/* =====================================================================
          RIGHT FLOATING AI AGENT COMPACT CARD OR FULL REPO INSPECTOR DRAWER
      ===================================================================== */}
      {selectedRepo && inspectorOpen ? (
        <aside
          className={`hidden md:flex fixed top-[106px] right-4 bottom-16 z-30 flex-col rounded-xl bg-[#0D1322]/94 backdrop-blur-xl border border-white/12 shadow-2xl transition-all duration-200 ${
            inspectorWide ? 'w-[700px] max-w-[calc(100vw-2rem)]' : 'w-[475px] max-w-[calc(100vw-2rem)]'
          }`}
        >
          <RepoInspector
            repo={selectedRepo}
            deep={currentDeep}
            loading={loadingDeep}
            aiAnalysis={currentAiAnalysis}
            aiLoading={aiLoading}
            aiError={aiError}
            hasGeminiKey={hasGeminiKey}
            onRunGemini={() => {
              if (selectedRepo && currentDeep) {
                void runGeminiForRepo(selectedRepo, currentDeep, true);
              }
            }}
            onClose={() => setInspectorOpen(false)}
            expandedWidth={inspectorWide}
            onToggleExpand={() => setInspectorWide((w) => !w)}
          />
        </aside>
      ) : (
        activeShowcaseRepo && (
          <aside className="hidden md:flex fixed top-[106px] right-4 z-20 w-[260px] flex-col rounded-xl bg-[#0D1322]/85 backdrop-blur-xl border border-white/10 shadow-2xl overflow-hidden">
            <div className="px-3.5 py-2.5 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                <span className="text-xs font-semibold text-white">AI Agent (Gemini)</span>
              </div>
              <button
                type="button"
                onClick={() => void enterRepoAndInspect(activeShowcaseRepo, true)}
                className="text-slate-400 hover:text-white"
                title="Expand X-Ray & GitDiagram"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3.5 space-y-2.5">
              <div className="text-[11px] text-slate-400">
                {aiLoading ? 'Analyzing:' : selectedRepo ? 'Active Repo:' : 'Target Node:'}
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {activeShowcaseRepo.name}{' '}
                <span className="text-slate-400 font-normal">
                  · {activeShowcaseRepo.language || 'Code'} · ★{' '}
                  {formatCompactNumber(activeShowcaseRepo.stargazers_count)}
                </span>
              </div>

              {/* Mini Syntax Preview Box (Matches Screenshot!) */}
              <div className="p-2.5 rounded-lg bg-[#070B14] border border-white/[0.06] font-mono text-[10px] leading-4 text-slate-400 space-y-1">
                {currentAiAnalysis ? (
                  <p className="font-sans text-[11px] text-slate-300 line-clamp-3 leading-snug">
                    {currentAiAnalysis.summary}
                  </p>
                ) : (
                  <>
                    <div className="text-sky-300 truncate">
                      // {activeShowcaseRepo.full_name}
                    </div>
                    <div className="text-slate-500 truncate">
                      branch: {activeShowcaseRepo.default_branch}
                    </div>
                    <div className="text-emerald-300/80 truncate">
                      {hasGeminiKey ? 'gemini-3.8-flash: ready' : 'heuristic: mapped'}
                    </div>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  sfx.play('scan');
                  void enterRepoAndInspect(activeShowcaseRepo, true);
                }}
                className="w-full py-1.5 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-xs font-medium text-sky-200 transition"
              >
                Open X-Ray &amp; GitDiagram →
              </button>
            </div>
          </aside>
        )
      )}

      {/* =====================================================================
          BOTTOM HUD ROW (Controls Left · Color Legend Center · 60 FPS Right)
      ===================================================================== */}
      <footer className="hidden md:flex fixed bottom-3 left-4 right-4 z-20 items-center justify-between gap-3 pointer-events-none">
        {/* Bottom-Left Camera Controls */}
        <div className="pointer-events-auto inline-flex items-center gap-1 p-1 rounded-xl bg-[#0D1322]/90 backdrop-blur-xl border border-white/10 shadow-xl">
          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setAutoTour(false);
              setFlythrough(false);
              setAutoOrbit(false);
              setCameraPreset('iso');
              setResetSignal((s) => s + 1);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
          >
            <RotateCcw className="w-3 h-3" />
            Reset View
          </button>

          {!selectedRepo && (
            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setFlythrough(false);
                setAutoOrbit(false);
                setAutoTour((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
                autoTour ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Compass className={`w-3 h-3 ${autoTour ? 'animate-spin' : ''}`} />
              Tour
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setAutoTour(false);
              setAutoOrbit(false);
              setFlythrough((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
              flythrough ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Navigation className="w-3 h-3" />
            Flythrough
          </button>

          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setAutoTour(false);
              setFlythrough(false);
              setAutoOrbit((v) => !v);
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium transition ${
              autoOrbit ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Orbit className="w-3 h-3" />
            Auto-Orbit
          </button>

          <div className="h-3.5 w-px bg-white/10 mx-0.5" />

          {(['iso', 'horizon', 'top'] as const).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                sfx.play('click');
                setAutoTour(false);
                setFlythrough(false);
                setCameraPreset(preset);
                setResetSignal((s) => s + 1);
              }}
              className={`px-2 py-1 rounded-lg text-[10.5px] font-mono uppercase tracking-wider transition ${
                cameraPreset === preset
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/25'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
              title={`Switch camera to ${preset} angle`}
            >
              {preset}
            </button>
          ))}

          <div className="h-3.5 w-px bg-white/10 mx-0.5" />

          <button
            type="button"
            onClick={() => {
              sfx.play('scan');
              setSnapshotSignal((s) => s + 1);
              pushToast({ type: 'success', title: '3D PNG Snapshot Saved' });
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/5 transition"
            title="Download high-res 3D PNG snapshot"
          >
            <Camera className="w-3 h-3" />
            Snap
          </button>
        </div>

        {/* Bottom-Center Legend Pill */}
        <div className="pointer-events-auto hidden lg:inline-flex items-center gap-4 px-4 py-1.5 rounded-xl bg-[#0D1322]/90 backdrop-blur-xl border border-white/10 shadow-xl text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-sky-400" />
            {selectedRepo ? 'UI / Client (Blue)' : 'UI / TypeScript (Blue)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-rose-400" />
            {selectedRepo ? 'Data & Assets (Red)' : 'Systems / C++ (Red)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-amber-400" />
            {selectedRepo ? 'API & Logic (Yellow)' : 'JS / Python / Rust (Yellow)'}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-slate-600" />
            Config / Archived
          </span>
        </div>

        {/* Bottom-Right WebGL Telemetry Pill */}
        <div className="pointer-events-auto px-3 py-1.5 rounded-xl bg-[#0D1322]/90 backdrop-blur-xl border border-white/10 shadow-xl font-mono text-[11px] text-slate-400 tabular-nums">
          {fps} FPS · WebGL 2 · {selectedRepo ? 'Repo Circuit' : 'Isometric Board'}
        </div>
      </footer>

      {/* =====================================================================
          DEDICATED MOBILE NATIVE APP SHELL (< 768px — Completely Separate UI)
      ===================================================================== */}

      {/* Mobile Slim Top App Bar */}
      <header className="md:hidden fixed top-0 left-0 right-0 z-30 h-[52px] px-3 flex items-center justify-between gap-2 bg-[#080D19]/92 backdrop-blur-xl border-b border-white/[0.08]">
        {selectedRepo ? (
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={exitRepoCity}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.07] active:scale-95 text-xs font-medium text-slate-200 border border-white/10 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              City
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: getLanguageColor(selectedRepo.language) }}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {selectedRepo.name}
                </span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 truncate">
                @{universe.user.login} · ★ {formatCompactNumber(selectedRepo.stargazers_count)}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
              <Hexagon className="w-4 h-4 text-sky-400" />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate flex items-center gap-1.5">
                <span>@{universe.user.login}</span>
              </div>
              <div className="text-[10px] font-mono text-slate-400 tabular-nums">
                ★ {formatCompactNumber(dna.totalStars)} · {universe.repos.length} repos
              </div>
            </div>
          </div>
        )}

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setMobileSearchOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#10182B] border border-white/12 text-xs text-slate-200 active:scale-95"
            aria-label="Search GitHub user or repo"
          >
            {loadingUniverse ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
            ) : (
              <Search className="w-3.5 h-3.5 text-sky-400" />
            )}
            <span className="font-mono text-[11px]">Search</span>
          </button>

          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              if (selectedRepo) exitRepoCity();
              setViewMode((v) => (v === 'city' ? 'galaxy' : 'city'));
              setMobileTab('world');
            }}
            className="p-2 rounded-xl bg-[#10182B] border border-white/12 text-slate-200 active:scale-95"
            aria-label="Switch 3D mode"
            title={viewMode === 'city' ? 'Switch to Orrery' : 'Switch to Campus'}
          >
            {viewMode === 'city' ? (
              <Orbit className="w-4 h-4 text-sky-300" />
            ) : (
              <Building2 className="w-4 h-4 text-sky-300" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              void checkGeminiAvailable(true).then((ready) => {
                setHasGeminiKey(ready);
                pushToast({
                  type: ready ? 'success' : 'info',
                  title: ready ? 'Gemini 3.8 Flash Active' : 'Gemini Proxy Ready',
                  description: ready
                    ? 'AI X-Ray & Ask Gemini enabled.'
                    : 'Configure GEMINI_API_KEY in .env.local.',
                });
              });
            }}
            className="p-2 rounded-xl bg-[#10182B] border border-white/12 relative active:scale-95"
            aria-label="Gemini status"
          >
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span
              className={`absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full ${
                hasGeminiKey ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
          </button>
        </div>
      </header>

      {/* Mobile World Stage Floating Overlay (Only active on 'world' tab) */}
      {mobileTab === 'world' && (
        <div className="md:hidden pointer-events-none fixed inset-x-0 top-[52px] bottom-[68px] z-20 flex flex-col justify-between p-3">
          {/* Top Horizontal Scroll Presets Bar */}
          <div className="pointer-events-auto flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {SHOWCASE_PRESETS.map((preset) => {
              const active = universe.user.login.toLowerCase() === preset && !selectedRepo;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    void handleLoadTarget(preset, false);
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-mono shrink-0 transition active:scale-95 ${
                    active
                      ? 'bg-sky-500/25 text-sky-100 border border-sky-400/45 shadow-sm'
                      : 'bg-[#0C1220]/85 backdrop-blur-md text-slate-300 border border-white/10'
                  }`}
                >
                  @{preset}
                </button>
              );
            })}
            <span className="px-2.5 py-1.5 rounded-full bg-[#0C1220]/80 border border-white/10 font-mono text-[10px] text-slate-400 shrink-0 tabular-nums">
              {fps} FPS
            </span>
          </div>

          {/* Right Vertical Compact Camera Rail */}
          <div className="pointer-events-auto self-end my-auto flex flex-col gap-1.5 p-1 rounded-2xl bg-[#0B1120]/85 backdrop-blur-xl border border-white/12 shadow-xl">
            {(['iso', 'horizon', 'top'] as const).map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => {
                  sfx.play('click');
                  setAutoTour(false);
                  setFlythrough(false);
                  setCameraPreset(preset);
                  setResetSignal((s) => s + 1);
                }}
                className={`px-2 py-1.5 rounded-xl font-mono text-[9.5px] uppercase tracking-wider transition ${
                  cameraPreset === preset
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/35'
                    : 'text-slate-400 active:bg-white/10'
                }`}
              >
                {preset === 'horizon' ? 'side' : preset}
              </button>
            ))}
            <div className="h-px bg-white/10 mx-1" />
            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setAutoTour(false);
                setFlythrough(false);
                setAutoOrbit((v) => !v);
              }}
              className={`p-2 rounded-xl flex justify-center transition ${
                autoOrbit ? 'bg-sky-500/25 text-sky-200' : 'text-slate-300'
              }`}
              title="Auto-Orbit"
            >
              <Orbit className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setAutoTour(false);
                setFlythrough(false);
                setAutoOrbit(false);
                setCameraPreset('iso');
                setResetSignal((s) => s + 1);
              }}
              className="p-2 rounded-xl flex justify-center text-slate-300 active:bg-white/10"
              title="Reset Camera"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.play('click');
                setShowMobileLabels((v) => !v);
              }}
              className={`p-2 rounded-xl flex justify-center transition ${
                showMobileLabels ? 'bg-sky-500/25 text-sky-200 border border-sky-400/35' : 'text-slate-300'
              }`}
              title="Toggle 3D Building Labels"
            >
              <Tag className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                sfx.play('scan');
                setSnapshotSignal((s) => s + 1);
                pushToast({ type: 'success', title: '3D PNG Snapshot Saved' });
              }}
              className="p-2 rounded-xl flex justify-center text-slate-300 active:bg-white/10"
              title="Save PNG Snapshot"
            >
              <Camera className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Bottom Floating Target Card (with Prev/Next Tower Stepper) */}
          {activeShowcaseRepo && (
            <div className="pointer-events-auto rounded-2xl bg-[#0B1120]/92 backdrop-blur-xl border border-white/12 p-2.5 shadow-2xl">
              {selectedRepo && selectedModule ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => stepMobileTarget(-1)}
                      className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 active:scale-95"
                      aria-label="Previous module"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepMobileTarget(1)}
                      className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 active:scale-95"
                      aria-label="Next module"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: selectedModule.color }}
                      />
                      <span className="text-xs font-semibold text-white truncate">
                        {selectedModule.label}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] font-mono text-slate-400 truncate">
                      {selectedModule.files.length} files · {selectedModule.fileHint}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openMobileInspector('overview')}
                    className="px-3 py-1.5 rounded-xl bg-sky-600 text-xs font-medium text-white shrink-0 active:scale-95"
                  >
                    X-Ray
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => stepMobileTarget(-1)}
                      className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 active:scale-95"
                      aria-label="Previous repo building"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => stepMobileTarget(1)}
                      className="p-1.5 rounded-lg bg-white/5 border border-white/10 text-slate-300 active:scale-95"
                      aria-label="Next repo building"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: getLanguageColor(activeShowcaseRepo.language) }}
                      />
                      <span className="text-xs font-semibold text-white truncate">
                        {activeShowcaseRepo.name}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] font-mono text-slate-400 truncate tabular-nums">
                      {activeShowcaseRepo.language || 'Code'} · ★{' '}
                      {formatCompactNumber(activeShowcaseRepo.stargazers_count)} · 1-tap peek / 2-tap 3D
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {!selectedRepo && (
                      <button
                        type="button"
                        onClick={() => {
                          sfx.play('scan');
                          void enterRepoAndInspect(activeShowcaseRepo, false);
                        }}
                        className="px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-[11px] font-medium text-white active:scale-95"
                      >
                        3D
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        sfx.play('click');
                        openMobileInspector('overview');
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-sky-600 text-[11px] font-medium text-white active:scale-95"
                    >
                      X-Ray
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Fullscreen Views for Repos / X-Ray / Diagram / Studio */}
      {mobileTab !== 'world' && (
        <section className="md:hidden fixed inset-x-0 top-[52px] bottom-[68px] z-20 bg-[#070B14] flex flex-col overflow-hidden">
          {mobileTab === 'repos' && (
            <div className="flex-1 min-h-0 flex flex-col">
              {/* Profile / Repo Stats Banner */}
              <div className="px-4 py-3 border-b border-white/10 bg-[#0B1120] flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={universe.user.avatar_url}
                    alt={universe.user.login}
                    className="w-9 h-9 rounded-xl border border-white/15 bg-slate-800 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {selectedRepo ? `${selectedRepo.name} Modules` : `@${universe.user.login}`}
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-400 tabular-nums">
                      ★ {formatCompactNumber(dna.totalStars)} · {universe.user.public_repos} repos ·{' '}
                      {formatCompactNumber(universe.user.followers)} fol
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleLoadTarget(universe.user.login, true)}
                  className="p-2 rounded-xl bg-white/5 border border-white/10 text-slate-300"
                  aria-label="Refresh GitHub data"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingUniverse ? 'animate-spin' : ''}`} />
                </button>
              </div>

              {/* Filter Search */}
              <div className="p-3 border-b border-white/[0.06] shrink-0">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={repoFilter}
                    onChange={(e) => setRepoFilter(e.target.value)}
                    placeholder={
                      selectedRepo ? 'Filter architecture modules…' : 'Filter repositories by name or language…'
                    }
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#0D1424] border border-white/10 text-xs font-mono text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
                  />
                </div>
              </div>

              {/* List */}
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {selectedRepo && interiorGraph ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        exitRepoCity();
                      }}
                      className="w-full flex items-center gap-2 px-3 py-2.5 rounded-xl bg-sky-500/12 border border-sky-400/25 text-xs font-mono text-sky-200"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      Back to @{universe.user.login} repositories
                    </button>
                    {interiorGraph.nodes.map((node) => (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => {
                          sfx.play('click');
                          setSelectedModule(node);
                          setMobileTab('world');
                        }}
                        className={`w-full flex items-center justify-between gap-3 p-3 rounded-xl border text-left transition ${
                          selectedModule?.id === node.id
                            ? 'bg-sky-500/15 border-sky-400/35'
                            : 'bg-[#0D1322] border-white/[0.08]'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: node.color }}
                            />
                            <span className="text-xs font-semibold text-white truncate">
                              {node.label}
                            </span>
                          </div>
                          <div className="mt-1 text-[10.5px] font-mono text-slate-400 truncate">
                            {node.fileHint}
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded-lg bg-white/5 font-mono text-[10.5px] text-slate-300 shrink-0">
                          {node.files.length} files
                        </span>
                      </button>
                    ))}
                  </>
                ) : (
                  filteredRepos.map((r) => {
                    const active = activeShowcaseRepo?.id === r.id;
                    return (
                      <div
                        key={r.id}
                        className={`p-3 rounded-xl border transition ${
                          active
                            ? 'bg-sky-500/12 border-sky-400/35'
                            : 'bg-[#0D1322] border-white/[0.08]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: getLanguageColor(r.language) }}
                              />
                              <span className="text-xs font-semibold text-white truncate">
                                {r.name}
                              </span>
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400 line-clamp-2">
                              {r.description || `${r.language || 'Source'} repository`}
                            </p>
                          </div>
                          <span className="font-mono text-[11px] text-slate-300 shrink-0 tabular-nums">
                            ★ {formatCompactNumber(r.stargazers_count)}
                          </span>
                        </div>
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              sfx.play('scan');
                              void enterRepoAndInspect(r, false);
                              setMobileTab('world');
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-white/[0.06] border border-white/10 text-[11px] font-medium text-slate-200"
                          >
                            3D City
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              sfx.play('click');
                              void enterRepoAndInspect(r, false);
                              setMobileInspectorTab('overview');
                              setMobileTab('xray');
                            }}
                            className="flex-1 py-1.5 rounded-lg bg-sky-600/90 text-[11px] font-medium text-white"
                          >
                            Inspect X-Ray
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {(mobileTab === 'xray' || mobileTab === 'diagram') && activeShowcaseRepo && (
            <div className="flex-1 min-h-0 flex flex-col bg-[#090E1A]">
              <RepoInspector
                repo={selectedRepo || activeShowcaseRepo}
                deep={currentDeep}
                loading={loadingDeep}
                aiAnalysis={currentAiAnalysis}
                aiLoading={aiLoading}
                aiError={aiError}
                hasGeminiKey={hasGeminiKey}
                onRunGemini={() => {
                  const target = selectedRepo || activeShowcaseRepo;
                  if (target && currentDeep) {
                    void runGeminiForRepo(target, currentDeep, true);
                  }
                }}
                onClose={exitRepoCity}
                externalTab={mobileInspectorTab}
                onTabChange={(t) => {
                  setMobileInspectorTab(t);
                  setMobileTab(t === 'diagram' ? 'diagram' : 'xray');
                }}
                hideHeaderClose
              />
            </div>
          )}

          {mobileTab === 'studio' && (
            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              {/* Visualization Mode */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                  3D Visualization Engine
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('click');
                      if (selectedRepo) exitRepoCity();
                      setViewMode('city');
                      setMobileTab('world');
                    }}
                    className={`p-3 rounded-2xl border text-left transition ${
                      viewMode === 'city'
                        ? 'bg-sky-500/15 border-sky-400/40 text-white'
                        : 'bg-[#0D1322] border-white/10 text-slate-300'
                    }`}
                  >
                    <Building2 className="w-5 h-5 text-sky-400 mb-1.5" />
                    <div className="text-xs font-semibold">Cyber Campus</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">PCB City Diorama</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('click');
                      if (selectedRepo) exitRepoCity();
                      setViewMode('galaxy');
                      setMobileTab('world');
                    }}
                    className={`p-3 rounded-2xl border text-left transition ${
                      viewMode === 'galaxy'
                        ? 'bg-sky-500/15 border-sky-400/40 text-white'
                        : 'bg-[#0D1322] border-white/10 text-slate-300'
                    }`}
                  >
                    <Orbit className="w-5 h-5 text-sky-400 mb-1.5" />
                    <div className="text-xs font-semibold">Celestial Orrery</div>
                    <div className="text-[10.5px] text-slate-400 mt-0.5">Solar Constellation</div>
                  </button>
                </div>
              </div>

              {/* Visual Themes */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                  Visual Theme
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  {(Object.keys(SCENE_THEMES) as ThemeId[]).map((id) => {
                    const t = SCENE_THEMES[id];
                    const active = themeId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          sfx.play('click');
                          setThemeId(id);
                        }}
                        className={`flex items-center justify-between gap-2 p-3 rounded-xl border text-left ${
                          active
                            ? 'bg-white/12 border-sky-400/45 text-white'
                            : 'bg-[#0D1322] border-white/10 text-slate-300'
                        }`}
                      >
                        <span className="text-xs font-medium truncate">{t.label}</span>
                        <span
                          className="w-4 h-4 rounded-full border border-white/30 shrink-0"
                          style={{ backgroundColor: t.accentHex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Developer Features */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                  Developer Intelligence
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('click');
                      setDnaOpen(true);
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    <Dna className="w-4 h-4 text-sky-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Developer DNA</div>
                      <div className="text-[10px] text-slate-400">RPG Radar & Roast</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('battle');
                      setBattleOpen(true);
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    <Swords className="w-4 h-4 text-rose-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">VS Battle</div>
                      <div className="text-[10px] text-slate-400">Compare 2 Devs</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('scan');
                      setHoloOpen(true);
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">Holo-Card PNG</div>
                      <div className="text-[10px] text-slate-400">Trading Card Export</div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('scan');
                      setSnapshotSignal((s) => s + 1);
                      pushToast({ type: 'success', title: '3D PNG Snapshot Saved' });
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    <Camera className="w-4 h-4 text-emerald-400 shrink-0" />
                    <div>
                      <div className="text-xs font-semibold text-white">3D Snapshot</div>
                      <div className="text-[10px] text-slate-400">Save Scene PNG</div>
                    </div>
                  </button>
                </div>
              </div>

              {/* System Controls */}
              <div>
                <div className="text-[11px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                  API &amp; Audio
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      sfx.play('click');
                      setTokenOpen(true);
                    }}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    <KeyRound className="w-4 h-4 text-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white">GitHub Token</div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {rateInfo.remaining}/{rateInfo.limit} left
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMuted(sfx.toggleMute())}
                    className="flex items-center gap-2.5 p-3 rounded-xl bg-[#0D1322] border border-white/10 text-left"
                  >
                    {muted ? (
                      <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                    ) : (
                      <Volume2 className="w-4 h-4 text-sky-400 shrink-0" />
                    )}
                    <div>
                      <div className="text-xs font-semibold text-white">Web Audio SFX</div>
                      <div className="text-[10px] text-slate-400">{muted ? 'Muted' : 'Enabled'}</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Mobile Bottom Navigation Dock */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 h-[68px] pb-[env(safe-area-inset-bottom)] px-2 flex items-center justify-around bg-[#080D19]/95 backdrop-blur-xl border-t border-white/[0.08]">
        {(
          [
            { id: 'world', label: '3D World', icon: Globe2 },
            { id: 'repos', label: selectedRepo ? 'Modules' : 'Repos', icon: Cpu },
            { id: 'xray', label: 'X-Ray', icon: Code2 },
            { id: 'diagram', label: 'Diagram', icon: Network },
            { id: 'studio', label: 'Studio', icon: SlidersHorizontal },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = mobileTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                sfx.play('click');
                if (item.id === 'xray') {
                  openMobileInspector(
                    mobileInspectorTab === 'diagram' ? 'overview' : mobileInspectorTab
                  );
                } else if (item.id === 'diagram') {
                  openMobileInspector('diagram');
                } else {
                  setMobileTab(item.id);
                }
              }}
              className={`flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl transition ${
                active ? 'text-sky-300 bg-sky-500/12' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="text-[10px] font-medium tracking-tight">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Mobile Spotlight Search Overlay */}
      {mobileSearchOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/75 backdrop-blur-md p-4 flex flex-col justify-start pt-14"
          onClick={() => setMobileSearchOpen(false)}
        >
          <div
            className="w-full rounded-2xl bg-[#0C1220] border border-white/15 p-4 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">
                Load GitHub Profile or Repository
              </span>
              <button
                type="button"
                onClick={() => setMobileSearchOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white bg-white/5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setMobileSearchOpen(false);
                setMobileTab('world');
                void handleLoadTarget(searchInput, false);
              }}
              className="flex items-center gap-2"
            >
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="@username or owner/repo"
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#070B14] border border-white/15 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-sky-400/50"
                />
              </div>
              <button
                type="submit"
                disabled={loadingUniverse}
                className="px-4 py-2.5 rounded-xl bg-sky-600 text-xs font-semibold text-white shrink-0"
              >
                {loadingUniverse ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Load'}
              </button>
            </form>

            <div>
              <div className="text-[10.5px] font-mono uppercase tracking-wider text-slate-400 mb-2">
                Instant Showcases
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SHOWCASE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      sfx.play('click');
                      setMobileSearchOpen(false);
                      setMobileTab('world');
                      void handleLoadTarget(preset, false);
                    }}
                    className={`px-3 py-2 rounded-xl border text-left font-mono text-xs ${
                      universe.user.login.toLowerCase() === preset
                        ? 'bg-sky-500/20 border-sky-400/40 text-sky-100'
                        : 'bg-white/[0.04] border-white/10 text-slate-300'
                    }`}
                  >
                    @{preset}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODALS */}
      {dnaOpen && (
        <DnaModal
          user={universe.user}
          repos={universe.repos}
          onClose={() => setDnaOpen(false)}
          onOpenHoloCard={() => setHoloOpen(true)}
        />
      )}

      {battleOpen && (
        <BattleModal currentUniverse={universe} onClose={() => setBattleOpen(false)} />
      )}

      {holoOpen && (
        <HoloCardModal
          user={universe.user}
          repos={universe.repos}
          themeId={themeId}
          onClose={() => setHoloOpen(false)}
        />
      )}

      {tokenOpen && (
        <TokenModal
          onClose={() => setTokenOpen(false)}
          onTokenChanged={() => {
            setRateInfo(getRateLimitInfo());
            pushToast({
              type: 'success',
              title: 'GitHub Token Updated',
              description: getRateLimitInfo().hasToken
                ? '5,000 req/hr quota enabled for this session.'
                : 'Reverted to standard unauthenticated quota.',
            });
          }}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
