import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  GitBranch,
  Loader2,
  Maximize2,
  Moon,
  Network,
  RotateCcw,
  Sparkles,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { AiRepoAnalysis, DiagramGraph, DiagramNode, GitHubRepo, RepoDeepData } from '../types/github';
import { buildGitDiagram, CLUSTER_PALETTES } from '../utils/gitDiagram';
import { sfx } from '../utils/sfx';

interface GitDiagramViewProps {
  repo: GitHubRepo;
  deep: RepoDeepData;
  aiAnalysis: AiRepoAnalysis | null;
  aiLoading: boolean;
  hasGeminiKey: boolean;
  onRunGemini: () => void;
  onInspectFile: (path: string) => void;
}

type DiagramSubMode = 'architecture' | 'mindmap';

export const GitDiagramView: React.FC<GitDiagramViewProps> = ({
  repo,
  deep,
  aiAnalysis,
  aiLoading,
  hasGeminiKey,
  onRunGemini,
  onInspectFile,
}) => {
  const graph: DiagramGraph = useMemo(
    () => buildGitDiagram(repo, deep.tree, deep.manifests, aiAnalysis),
    [repo, deep.tree, deep.manifests, aiAnalysis]
  );

  const [subMode, setSubMode] = useState<DiagramSubMode>('architecture');
  const [paperCanvas, setPaperCanvas] = useState(true); // Matches reference crisp lavender-paper architecture diagram
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedMindId, setSelectedMindId] = useState<string | null>(graph.mindmap[0]?.id || null);
  const [copiedMermaid, setCopiedMermaid] = useState(false);

  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ active: boolean; startX: number; startY: number; origX: number; origY: number }>({
    active: false,
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
  });

  const svgRef = useRef<SVGSVGElement | null>(null);

  const selectedNode: DiagramNode | undefined = useMemo(
    () => graph.nodes.find((n) => n.id === selectedNodeId) || graph.nodes[0],
    [graph.nodes, selectedNodeId]
  );

  const selectedMindNode = useMemo(
    () => graph.mindmap.find((m) => m.id === selectedMindId) || graph.mindmap[0],
    [graph.mindmap, selectedMindId]
  );

  const connectedEdgeIds = useMemo(() => {
    if (!selectedNode) return new Set<string>();
    return new Set(
      graph.edges
        .filter((e) => e.from === selectedNode.id || e.to === selectedNode.id)
        .map((e) => e.id)
    );
  }, [graph.edges, selectedNode]);

  const handleCopyMermaid = async () => {
    try {
      await navigator.clipboard.writeText(graph.mermaid);
      sfx.play('scan');
      setCopiedMermaid(true);
      window.setTimeout(() => setCopiedMermaid(false), 1800);
    } catch {
      // ignore
    }
  };

  const serializeSvgWithDimensions = () => {
    if (!svgRef.current) return null;
    const clone = svgRef.current.cloneNode(true) as SVGSVGElement;
    const w = subMode === 'architecture' ? graph.width : 960;
    const h = subMode === 'architecture' ? graph.height : 520;
    clone.setAttribute('width', String(w));
    clone.setAttribute('height', String(h));
    const serializer = new XMLSerializer();
    return { svgString: serializer.serializeToString(clone), width: w, height: h };
  };

  const handleExportSvg = () => {
    const serialized = serializeSvgWithDimensions();
    if (!serialized) return;
    sfx.play('click');
    const blob = new Blob([serialized.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${repo.name}-gitdiagram.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPng = () => {
    const serialized = serializeSvgWithDimensions();
    if (!serialized) return;
    sfx.play('scan');
    const svgBlob = new Blob([serialized.svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);

    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = 2000;
      canvas.height = Math.round((serialized.height / serialized.width) * 2000);
      const ctx = canvas.getContext('2d')!;
      ctx.fillStyle = paperCanvas ? '#F3EFFB' : '#0B0F1A';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      const pngUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `${repo.name}-gitdiagram.png`;
      a.click();
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, [data-node="true"]')) return;
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const resetViewport = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const bgColor = paperCanvas ? '#F3EFFB' : '#0A0E17';
  const edgeBaseColor = paperCanvas ? '#64748B' : '#64748B';
  const edgeActiveColor = paperCanvas ? '#2563EB' : '#60A5FA';

  return (
    <div className="flex flex-col gap-3">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-black/40 border border-white/10">
          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setSubMode('architecture');
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${
              subMode === 'architecture'
                ? 'bg-white/15 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Network className="w-3.5 h-3.5" />
            Architecture
          </button>
          <button
            type="button"
            onClick={() => {
              sfx.play('click');
              setSubMode('mindmap');
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${
              subMode === 'mindmap'
                ? 'bg-white/15 text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            Mindmap
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Gemini AI Architecture Refresh (shown when owner key is configured) */}
          {hasGeminiKey && (
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => {
                sfx.play('click');
                onRunGemini();
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition ${
                graph.aiPowered
                  ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25'
                  : 'bg-blue-500/15 border-blue-400/35 text-blue-200 hover:bg-blue-500/25'
              } disabled:opacity-60`}
            >
              {aiLoading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              {aiLoading ? 'Analyzing…' : graph.aiPowered ? 'Re-run Gemini' : 'Analyze with Gemini'}
            </button>
          )}

          <button
            type="button"
            onClick={() => setPaperCanvas((v) => !v)}
            title={paperCanvas ? 'Switch to dark canvas' : 'Switch to paper canvas'}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300"
          >
            {paperCanvas ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={handleCopyMermaid}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
          >
            {copiedMermaid ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            Mermaid
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
          >
            <Download className="w-3.5 h-3.5" />
            SVG
          </button>
          <button
            type="button"
            onClick={handleExportPng}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-medium bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            PNG
          </button>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-slate-400">
        <span className="truncate">{graph.summary}</span>
        {aiAnalysis ? (
          <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-400/25 text-emerald-300 text-[10px] shrink-0">
            {aiAnalysis.model}
          </span>
        ) : (
          <span className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 text-[10px] shrink-0">
            {hasGeminiKey ? 'Gemini Ready' : 'Heuristic Map'}
          </span>
        )}
      </div>

      {/* Pan & Zoom Diagram Viewport */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="relative w-full h-[380px] md:h-[430px] rounded-xl border border-white/12 overflow-hidden cursor-grab active:cursor-grabbing select-none"
        style={{ backgroundColor: bgColor }}
      >
        {/* Zoom Controls */}
        <div className="absolute right-2.5 top-2.5 z-10 flex items-center gap-1 p-1 rounded-lg bg-slate-900/90 border border-white/15 shadow-lg">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.18).toFixed(2))))}
            className="p-1.5 rounded hover:bg-white/10 text-slate-200"
            title="Zoom in"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="px-1 font-mono text-[10px] text-slate-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.55, Number((z - 0.18).toFixed(2))))}
            className="p-1.5 rounded hover:bg-white/10 text-slate-200"
            title="Zoom out"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetViewport}
            className="p-1.5 rounded hover:bg-white/10 text-slate-200"
            title="Reset pan & zoom"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>

        <div
          className="w-full h-full origin-center transition-transform duration-75"
          style={{
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          }}
        >
          {subMode === 'architecture' ? (
            <svg
              ref={svgRef}
              viewBox={`0 0 ${graph.width} ${graph.height}`}
              className="w-full h-full"
              xmlns="http://www.w3.org/2000/svg"
            >
              <defs>
                <marker
                  id="gd-arrow"
                  markerWidth="7"
                  markerHeight="7"
                  refX="6"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M0,0.5 L0,6.5 L6.5,3.5 z" fill={edgeBaseColor} />
                </marker>
                <marker
                  id="gd-arrow-active"
                  markerWidth="8"
                  markerHeight="8"
                  refX="6.5"
                  refY="3.5"
                  orient="auto"
                >
                  <path d="M0,0.5 L0,6.5 L7,3.5 z" fill={edgeActiveColor} />
                </marker>
              </defs>

              <rect width={graph.width} height={graph.height} fill={bgColor} />

              {/* 1. Subsystem Zone Containers */}
              {graph.clusters.map((cluster) => {
                const pal = CLUSTER_PALETTES[cluster.tone];
                return (
                  <g key={cluster.id}>
                    <rect
                      x={cluster.x}
                      y={cluster.y}
                      width={cluster.width}
                      height={cluster.height}
                      rx="14"
                      fill={paperCanvas ? pal.fillLight : pal.fillDark}
                      stroke={paperCanvas ? pal.borderLight : pal.borderDark}
                      strokeWidth="1.5"
                    />
                    <text
                      x={cluster.x + 16}
                      y={cluster.y + 22}
                      fill={paperCanvas ? pal.titleLight : pal.titleDark}
                      fontSize="11"
                      fontWeight="700"
                      letterSpacing="0.06em"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {cluster.title}
                    </text>
                  </g>
                );
              })}

              {/* 2. Actor-to-Entry Orthogonal Connectors */}
              {graph.actors.map((actor) => {
                const target = graph.nodes.find((n) => n.id === actor.targetNodeId);
                if (!target) return null;
                const ax = actor.x;
                const ay = actor.y + actor.r;
                const tx = target.x + target.width / 2;
                const ty = target.y - 3;
                const midY = ay + (ty - ay) * 0.45;
                const d = `M ${ax} ${ay} L ${ax} ${midY} L ${tx} ${midY} L ${tx} ${ty}`;

                return (
                  <g key={`ae-${actor.id}`}>
                    <path
                      d={d}
                      fill="none"
                      stroke={edgeBaseColor}
                      strokeWidth="1.35"
                      strokeDasharray={actor.id === 'actor_1' ? '4 4' : undefined}
                      markerEnd="url(#gd-arrow)"
                    />
                    <g transform={`translate(${(ax + tx) / 2}, ${midY})`}>
                      <rect
                        x="-42"
                        y="-9"
                        width="84"
                        height="17"
                        rx="4"
                        fill={bgColor}
                      />
                      <text
                        textAnchor="middle"
                        y="3"
                        fill={paperCanvas ? '#475569' : '#94A3B8'}
                        fontSize="9.5"
                        fontFamily="Inter, sans-serif"
                      >
                        {actor.edgeLabel}
                      </text>
                    </g>
                  </g>
                );
              })}

              {/* 3. Orthogonal Manhattan Edges between Module Cards */}
              {graph.edges.map((edge, idx) => {
                const from = graph.nodes.find((n) => n.id === edge.from);
                const to = graph.nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;

                const active = connectedEdgeIds.has(edge.id);
                const sameCluster = from.clusterId === to.clusterId;

                const x1 = from.x + from.width / 2 + ((idx % 3) - 1) * 8;
                const y1 = from.y + from.height;
                const x2 = to.x + to.width / 2 + ((idx % 3) - 1) * 8;
                const y2 = to.y - 3;

                let d = '';
                let labelX = (x1 + x2) / 2;
                let labelY = (y1 + y2) / 2;

                if (to.y > from.y + from.height + 6) {
                  const busOffset = ((idx % 5) - 2) * 7;
                  const midY = y1 + (y2 - y1) * 0.5 + busOffset;
                  d = `M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`;
                  labelY = midY;
                } else {
                  // Lateral or upward detour around cluster edge
                  const sideOffset = sameCluster ? 16 : 26 + (idx % 4) * 8;
                  const routeY = Math.max(from.y + from.height, to.y + to.height) + sideOffset;
                  d = `M ${x1} ${y1} L ${x1} ${routeY} L ${x2} ${routeY} L ${x2} ${to.y + to.height + 3}`;
                  labelY = routeY;
                }

                return (
                  <g key={edge.id}>
                    <path
                      d={d}
                      fill="none"
                      stroke={active ? edgeActiveColor : edgeBaseColor}
                      strokeWidth={active ? 2.1 : 1.25}
                      opacity={selectedNodeId && !active ? 0.38 : 0.9}
                      className={active ? 'rv-edge-flow' : ''}
                      markerEnd={active ? 'url(#gd-arrow-active)' : 'url(#gd-arrow)'}
                    />
                    {edge.label && (
                      <g transform={`translate(${labelX}, ${labelY})`}>
                        <rect
                          x="-44"
                          y="-9"
                          width="88"
                          height="17"
                          rx="4"
                          fill={bgColor}
                        />
                        <text
                          textAnchor="middle"
                          y="3"
                          fill={active ? edgeActiveColor : paperCanvas ? '#475569' : '#94A3B8'}
                          fontSize="9.5"
                          fontWeight={active ? '600' : '400'}
                          fontFamily="Inter, sans-serif"
                        >
                          {edge.label.length > 16 ? `${edge.label.slice(0, 14)}…` : edge.label}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}

              {/* 4. Actor Circles */}
              {graph.actors.map((actor) => (
                <g key={actor.id} transform={`translate(${actor.x}, ${actor.y})`}>
                  <circle
                    r={actor.r}
                    fill={paperCanvas ? '#EDE9FE' : '#1E1B4B'}
                    stroke={paperCanvas ? '#7C3AED' : '#A78BFA'}
                    strokeWidth="1.5"
                  />
                  <text
                    textAnchor="middle"
                    y="3"
                    fill={paperCanvas ? '#3B0764' : '#EDE9FE'}
                    fontSize="9"
                    fontWeight="600"
                    fontFamily="Inter, sans-serif"
                  >
                    {actor.label.length > 12 ? `${actor.label.slice(0, 10)}…` : actor.label}
                  </text>
                </g>
              ))}

              {/* 5. Component Module Cards (Bold Title + Filename Subtitle) */}
              {graph.nodes.map((node) => {
                const isSelected = selectedNode?.id === node.id;
                const cluster = graph.clusters.find((c) => c.id === node.clusterId);
                const pal = CLUSTER_PALETTES[cluster?.tone || 'blue'];

                return (
                  <g
                    key={node.id}
                    data-node="true"
                    transform={`translate(${node.x}, ${node.y})`}
                    onClick={() => {
                      sfx.play('click');
                      setSelectedNodeId(node.id);
                    }}
                    style={{ cursor: 'pointer' }}
                  >
                    <rect
                      width={node.width}
                      height={node.height}
                      rx="8"
                      fill={paperCanvas ? '#FFFFFF' : '#111827'}
                      stroke={
                        isSelected
                          ? pal.accent
                          : paperCanvas
                          ? pal.cardBorderLight
                          : 'rgba(255,255,255,0.18)'
                      }
                      strokeWidth={isSelected ? 2.2 : 1.2}
                    />
                    <text
                      x={node.width / 2}
                      y="23"
                      textAnchor="middle"
                      fill={paperCanvas ? '#0F172A' : '#F8FAFC'}
                      fontSize="11.5"
                      fontWeight="600"
                      fontFamily="Inter, sans-serif"
                    >
                      {node.label.length > 22 ? `${node.label.slice(0, 20)}…` : node.label}
                    </text>
                    <text
                      x={node.width / 2}
                      y="40"
                      textAnchor="middle"
                      fill={paperCanvas ? '#64748B' : '#94A3B8'}
                      fontSize="9.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {node.fileHint.length > 24 ? `${node.fileHint.slice(0, 22)}…` : node.fileHint}
                    </text>
                  </g>
                );
              })}

              {/* Reference Signature Watermark */}
              <text
                x={graph.width - 18}
                y={graph.height - 14}
                textAnchor="end"
                fill={paperCanvas ? '#64748B' : '#475569'}
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                gitdiagram // {repo.full_name}
              </text>
            </svg>
          ) : (
            /* Folder Mindmap Mode */
            <svg
              ref={svgRef}
              viewBox="0 0 960 520"
              className="w-full h-full"
              xmlns="http://www.w3.org/2000/svg"
            >
              <rect width="960" height="520" fill={bgColor} />
              {graph.mindmap.map((item, idx) => {
                const total = Math.max(1, graph.mindmap.length);
                const angle = (idx / total) * Math.PI * 2 - Math.PI / 2;
                const cx = 480;
                const cy = 260;
                const nx = cx + Math.cos(angle) * 270;
                const ny = cy + Math.sin(angle) * 175;
                const active = selectedMindNode?.id === item.id;

                return (
                  <g key={item.id}>
                    <path
                      d={`M ${cx} ${cy} Q ${(cx + nx) / 2} ${cy}, ${nx} ${ny}`}
                      fill="none"
                      stroke={active ? item.color : 'rgba(148,163,184,0.38)'}
                      strokeWidth={active ? 2.2 : 1.3}
                      className={active ? 'rv-edge-flow' : ''}
                    />
                    <g
                      data-node="true"
                      transform={`translate(${nx - 66}, ${ny - 20})`}
                      onClick={() => {
                        sfx.play('click');
                        setSelectedMindId(item.id);
                      }}
                      style={{ cursor: 'pointer' }}
                    >
                      <rect
                        width="132"
                        height="40"
                        rx="9"
                        fill={paperCanvas ? '#FFFFFF' : '#111827'}
                        stroke={active ? item.color : paperCanvas ? '#CBD5E1' : 'rgba(255,255,255,0.18)'}
                        strokeWidth={active ? 2.2 : 1.2}
                      />
                      <text
                        x="66"
                        y="18"
                        textAnchor="middle"
                        fill={paperCanvas ? '#0F172A' : '#F8FAFC'}
                        fontSize="11.5"
                        fontWeight="600"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {item.label.length > 14 ? `${item.label.slice(0, 12)}…` : item.label}
                      </text>
                      <text
                        x="66"
                        y="32"
                        textAnchor="middle"
                        fill={item.color}
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {item.count} files
                      </text>
                    </g>
                  </g>
                );
              })}

              <g transform="translate(480, 260)">
                <rect
                  x="-76"
                  y="-26"
                  width="152"
                  height="52"
                  rx="12"
                  fill={paperCanvas ? '#FFFFFF' : '#111827'}
                  stroke="#3B82F6"
                  strokeWidth="2"
                />
                <text
                  textAnchor="middle"
                  y="-2"
                  fill={paperCanvas ? '#0F172A' : '#F8FAFC'}
                  fontSize="13.5"
                  fontWeight="700"
                  fontFamily="Inter, sans-serif"
                >
                  {repo.name.length > 16 ? `${repo.name.slice(0, 14)}…` : repo.name}
                </text>
                <text
                  textAnchor="middle"
                  y="15"
                  fill="#3B82F6"
                  fontSize="10"
                  fontFamily="JetBrains Mono, monospace"
                >
                  ROOT TREE
                </text>
              </g>
            </svg>
          )}
        </div>
      </div>

      {/* Selected Node Mapped Files */}
      {((subMode === 'architecture' && selectedNode) || (subMode === 'mindmap' && selectedMindNode)) && (
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{
                  backgroundColor:
                    subMode === 'architecture' ? selectedNode!.color : selectedMindNode!.color,
                }}
              />
              <span className="text-xs font-semibold text-slate-100 truncate">
                {subMode === 'architecture' ? selectedNode!.label : selectedMindNode!.label}
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400 shrink-0 tabular-nums">
              {subMode === 'architecture'
                ? `${selectedNode!.files.length} files`
                : `${selectedMindNode!.files.length} files`}
            </span>
          </div>

          <div className="max-h-32 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 pr-1">
            {(subMode === 'architecture' ? selectedNode!.files : selectedMindNode!.files)
              .slice(0, 20)
              .map((filePath) => (
                <button
                  key={filePath}
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    onInspectFile(filePath);
                  }}
                  className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-black/25 hover:bg-white/[0.07] border border-white/5 text-left transition group"
                >
                  <FileCode2 className="w-3.5 h-3.5 text-slate-400 group-hover:text-blue-400 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-300 group-hover:text-white truncate">
                    {filePath}
                  </span>
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
};
