import {
  AiRepoAnalysis,
  ClusterTone,
  DiagramActor,
  DiagramCluster,
  DiagramEdge,
  DiagramGraph,
  DiagramNode,
  GitHubRepo,
  MindmapNode,
  TreeItem,
} from '../types/github';

export const CLUSTER_PALETTES: Record<
  ClusterTone,
  {
    fillLight: string;
    borderLight: string;
    titleLight: string;
    cardBorderLight: string;
    fillDark: string;
    borderDark: string;
    titleDark: string;
    accent: string;
  }
> = {
  blue: {
    fillLight: 'rgba(191, 219, 254, 0.45)',
    borderLight: '#93C5FD',
    titleLight: '#1D4ED8',
    cardBorderLight: '#93C5FD',
    fillDark: 'rgba(30, 58, 138, 0.22)',
    borderDark: 'rgba(96, 165, 250, 0.4)',
    titleDark: '#93C5FD',
    accent: '#3B82F6',
  },
  green: {
    fillLight: 'rgba(187, 247, 208, 0.45)',
    borderLight: '#86EFAC',
    titleLight: '#15803D',
    cardBorderLight: '#86EFAC',
    fillDark: 'rgba(20, 83, 45, 0.24)',
    borderDark: 'rgba(74, 222, 128, 0.4)',
    titleDark: '#86EFAC',
    accent: '#10B981',
  },
  rose: {
    fillLight: 'rgba(254, 205, 211, 0.45)',
    borderLight: '#FDA4AF',
    titleLight: '#BE123C',
    cardBorderLight: '#FDA4AF',
    fillDark: 'rgba(136, 19, 55, 0.22)',
    borderDark: 'rgba(251, 113, 133, 0.4)',
    titleDark: '#FDA4AF',
    accent: '#F43F5E',
  },
  amber: {
    fillLight: 'rgba(253, 230, 138, 0.42)',
    borderLight: '#FCD34D',
    titleLight: '#B45309',
    cardBorderLight: '#FCD34D',
    fillDark: 'rgba(120, 53, 15, 0.24)',
    borderDark: 'rgba(251, 191, 36, 0.4)',
    titleDark: '#FDE68A',
    accent: '#F59E0B',
  },
  violet: {
    fillLight: 'rgba(221, 214, 254, 0.45)',
    borderLight: '#C4B5FD',
    titleLight: '#6D28D9',
    cardBorderLight: '#C4B5FD',
    fillDark: 'rgba(76, 29, 149, 0.24)',
    borderDark: 'rgba(167, 139, 250, 0.4)',
    titleDark: '#DDD6FE',
    accent: '#8B5CF6',
  },
};

function groupFilesByTopFolder(files: string[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const file of files) {
    const parts = file.split('/');
    const key = parts.length > 1 ? parts[0] : '(root)';
    const list = map.get(key) || [];
    list.push(file);
    map.set(key, list);
  }
  return map;
}

function prettifyModuleTitle(raw: string): string {
  const clean = raw
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/[-_]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
  return clean.length > 22 ? `${clean.slice(0, 20)}…` : clean;
}

interface RawSpec {
  actors: { label: string; targetNodeId: string; edgeLabel: string }[];
  clusters: { id: string; title: string; tone: ClusterTone }[];
  nodes: { id: string; clusterId: string; label: string; fileHint: string; files: string[] }[];
  edges: { from: string; to: string; label?: string; dashed?: boolean }[];
}

function buildHeuristicSpec(repo: GitHubRepo, allPaths: string[]): RawSpec {
  const frontendFiles: string[] = [];
  const stateFiles: string[] = [];
  const apiFiles: string[] = [];
  const dataFiles: string[] = [];
  const coreFiles: string[] = [];

  for (const p of allPaths) {
    const lower = p.toLowerCase();
    if (/(^|\/)(api|server|backend|controllers?|handlers?|routes?|functions?|edge|rpc|graphql)(\/|$)/.test(lower)) {
      apiFiles.push(p);
    } else if (/(^|\/)(db|database|prisma|supabase|drizzle|models?|schemas?|migrations?|sql|docker|\.github\/workflows|deploy)(\/|$)|dockerfile|docker-compose|vercel\.json/.test(lower)) {
      dataFiles.push(p);
    } else if (/(^|\/)(hooks?|store|stores|state|context|providers?|redux)(\/|$)/.test(lower)) {
      stateFiles.push(p);
    } else if (/(^|\/)(components?|pages?|views?|app|ui|screens?|styles?|layouts?)(\/|$)|\.(tsx|jsx|vue|svelte|html|css|scss)$/.test(lower)) {
      frontendFiles.push(p);
    } else {
      coreFiles.push(p);
    }
  }

  const clusters: RawSpec['clusters'] = [];
  const nodes: RawSpec['nodes'] = [];
  const edges: RawSpec['edges'] = [];

  const mkModules = (
    clusterId: string,
    files: string[],
    maxNodes: number,
    fallbackTitle: string
  ) => {
    const bySub = new Map<string, string[]>();
    for (const f of files) {
      const segs = f.split('/');
      const key =
        segs.length >= 3
          ? `${segs[0]}/${segs[1]}`
          : segs.length === 2
          ? segs[0]
          : segs[0];
      const arr = bySub.get(key) || [];
      arr.push(f);
      bySub.set(key, arr);
    }

    const sorted = Array.from(bySub.entries()).sort((a, b) => b[1].length - a[1].length);
    const chosen = sorted.slice(0, maxNodes);

    if (chosen.length === 0) {
      nodes.push({
        id: `${clusterId}_0`,
        clusterId,
        label: fallbackTitle,
        fileHint: files[0] || repo.name,
        files,
      });
      return;
    }

    chosen.forEach(([groupKey, groupFiles], idx) => {
      const sampleFile = groupFiles[0] || groupKey;
      const baseName = sampleFile.split('/').pop() || groupKey;
      nodes.push({
        id: `${clusterId}_${idx}`,
        clusterId,
        label:
          groupFiles.length === 1
            ? prettifyModuleTitle(baseName)
            : prettifyModuleTitle(groupKey.split('/').pop() || groupKey),
        fileHint: groupFiles.length === 1 ? sampleFile : `${groupKey}/ (${groupFiles.length} files)`,
        files: groupFiles,
      });
    });
  };

  // Top primary cluster: UI / Application Entry
  const primaryPool = [...frontendFiles, ...stateFiles];
  if (primaryPool.length > 0) {
    clusters.push({ id: 'c_spa', title: 'FRONTEND / APPLICATION LAYER', tone: 'blue' });
    const entryFile =
      frontendFiles.find((f) => /(app|index|main|page|layout)\.[jt]sx?$/i.test(f)) ||
      primaryPool[0];
    nodes.push({
      id: 'c_spa_entry',
      clusterId: 'c_spa',
      label: 'App Shell & Entry',
      fileHint: entryFile,
      files: [entryFile],
    });
    const restPrimary = primaryPool.filter((f) => f !== entryFile);
    if (restPrimary.length > 0) {
      mkModules('c_spa', restPrimary, 5, 'UI Modules');
    }
    // Connect entry to sub-modules inside c_spa
    nodes
      .filter((n) => n.clusterId === 'c_spa' && n.id !== 'c_spa_entry')
      .slice(0, 4)
      .forEach((target) => {
        edges.push({ from: 'c_spa_entry', to: target.id, label: 'renders' });
      });
  }

  // API / Services cluster
  if (apiFiles.length > 0) {
    clusters.push({ id: 'c_api', title: 'API / SERVICES', tone: 'green' });
    mkModules('c_api', apiFiles, 4, 'API Handlers');
  }

  // Core Engine / Domain cluster
  if (coreFiles.length > 0) {
    clusters.push({
      id: 'c_core',
      title: clusters.length === 0 ? `${repo.name.toUpperCase()} CORE` : 'CORE ENGINE & DOMAIN',
      tone: 'amber',
    });
    mkModules('c_core', coreFiles, clusters.length === 1 ? 6 : 4, 'Core Logic');
  }

  // Data / Infra cluster
  if (dataFiles.length > 0) {
    clusters.push({ id: 'c_data', title: 'DATA, AUTH & INFRA', tone: 'rose' });
    mkModules('c_data', dataFiles, 3, 'Storage & CI');
  }

  // Fallback if empty
  if (nodes.length === 0) {
    clusters.push({ id: 'c_core', title: repo.name.toUpperCase(), tone: 'blue' });
    nodes.push({
      id: 'c_core_0',
      clusterId: 'c_core',
      label: repo.name,
      fileHint: allPaths[0] || 'README.md',
      files: allPaths,
    });
  }

  // Inter-cluster semantic edges
  const spaNodes = nodes.filter((n) => n.clusterId === 'c_spa');
  const apiNodes = nodes.filter((n) => n.clusterId === 'c_api');
  const coreNodes = nodes.filter((n) => n.clusterId === 'c_core');
  const dataNodes = nodes.filter((n) => n.clusterId === 'c_data');

  const spaOut = spaNodes[spaNodes.length - 1];
  if (spaOut && apiNodes[0]) {
    edges.push({ from: spaOut.id, to: apiNodes[0].id, label: 'calls via HTTP' });
  }
  if (spaOut && coreNodes[0]) {
    edges.push({ from: spaOut.id, to: coreNodes[0].id, label: 'invokes' });
  }
  if (apiNodes[0] && coreNodes[0]) {
    edges.push({ from: apiNodes[0].id, to: coreNodes[0].id, label: 'delegates to' });
  }
  if (apiNodes[0] && dataNodes[0]) {
    edges.push({ from: apiNodes[0].id, to: dataNodes[0].id, label: 'reads / writes' });
  } else if (coreNodes[0] && dataNodes[0]) {
    edges.push({ from: coreNodes[0].id, to: dataNodes[0].id, label: 'persists to' });
  } else if (spaOut && dataNodes[0]) {
    edges.push({ from: spaOut.id, to: dataNodes[0].id, label: 'syncs state' });
  }

  const entryId = nodes[0].id;
  const actors: RawSpec['actors'] = [
    {
      label: primaryPool.length > 0 ? 'End User' : 'Developer / CLI',
      targetNodeId: entryId,
      edgeLabel: 'interacts with',
    },
  ];
  if (apiFiles.length > 0) {
    actors.push({
      label: 'External Client',
      targetNodeId: apiNodes[0]?.id || entryId,
      edgeLabel: 'requests',
    });
  }

  return { actors, clusters, nodes, edges };
}

function layoutGitDiagram(
  spec: RawSpec,
  allPaths: string[],
  aiPowered: boolean,
  summaryText: string
): DiagramGraph {
  const CARD_W = 166;
  const CARD_H = 54;
  const CARD_GAP_X = 22;
  const CARD_GAP_Y = 26;
  const CLUSTER_PAD_X = 24;
  const CLUSTER_PAD_TOP = 42;
  const CLUSTER_PAD_BOTTOM = 22;

  // Group nodes by cluster
  const clusterNodesMap = new Map<string, RawSpec['nodes']>();
  for (const c of spec.clusters) {
    clusterNodesMap.set(c.id, []);
  }
  for (const n of spec.nodes) {
    const list = clusterNodesMap.get(n.clusterId);
    if (list) list.push(n);
    else if (spec.clusters[0]) {
      clusterNodesMap.get(spec.clusters[0].id)!.push(n);
    }
  }

  const activeClusters = spec.clusters.filter((c) => (clusterNodesMap.get(c.id)?.length || 0) > 0);

  // Layout policy:
  // Cluster 0 sits on top tier (wide horizontal zone, up to 4 cards per row).
  // Remaining clusters sit side-by-side on lower tier (2 cards per row each) for classic GitDiagram silhouette!
  const topCluster = activeClusters[0];
  const bottomClusters = activeClusters.slice(1);

  const measureClusterBox = (cId: string, maxCols: number) => {
    const list = clusterNodesMap.get(cId) || [];
    const cols = Math.min(maxCols, Math.max(1, list.length));
    const rows = Math.ceil(list.length / cols);
    const width = CLUSTER_PAD_X * 2 + cols * CARD_W + (cols - 1) * CARD_GAP_X;
    const height = CLUSTER_PAD_TOP + rows * CARD_H + (rows - 1) * CARD_GAP_Y + CLUSTER_PAD_BOTTOM;
    return { width, height, cols, rows, list };
  };

  const bottomDims = bottomClusters.map((c) => ({
    cluster: c,
    ...measureClusterBox(c.id, bottomClusters.length >= 3 ? 2 : 3),
  }));

  const bottomGapX = 36;
  const totalBottomWidth =
    bottomDims.reduce((sum, d) => sum + d.width, 0) +
    Math.max(0, bottomDims.length - 1) * bottomGapX;

  const topDim = topCluster ? measureClusterBox(topCluster.id, 4) : null;
  const canvasWidth = Math.max(960, (topDim?.width || 0) + 120, totalBottomWidth + 100);

  const placedClusters: DiagramCluster[] = [];
  const placedNodes: DiagramNode[] = [];

  const actorsY = 46;
  const topClusterY = spec.actors.length > 0 ? 128 : 48;

  const placeClusterAndNodes = (
    c: { id: string; title: string; tone: ClusterTone },
    dim: ReturnType<typeof measureClusterBox>,
    cx: number,
    cy: number
  ) => {
    placedClusters.push({
      id: c.id,
      title: c.title,
      tone: c.tone,
      x: Math.round(cx),
      y: Math.round(cy),
      width: Math.round(dim.width),
      height: Math.round(dim.height),
    });

    const accent = CLUSTER_PALETTES[c.tone].accent;
    dim.list.forEach((n, idx) => {
      const row = Math.floor(idx / dim.cols);
      const col = idx % dim.cols;
      const itemsInThisRow =
        row === dim.rows - 1 ? dim.list.length - row * dim.cols : dim.cols;
      const rowContentW = itemsInThisRow * CARD_W + (itemsInThisRow - 1) * CARD_GAP_X;
      const rowStartX = cx + (dim.width - rowContentW) / 2;

      const nx = rowStartX + col * (CARD_W + CARD_GAP_X);
      const ny = cy + CLUSTER_PAD_TOP + row * (CARD_H + CARD_GAP_Y);

      placedNodes.push({
        id: n.id,
        clusterId: c.id,
        label: n.label,
        fileHint: n.fileHint,
        x: Math.round(nx),
        y: Math.round(ny),
        width: CARD_W,
        height: CARD_H,
        color: accent,
        files: n.files.length > 0 ? n.files : allPaths.slice(0, 8),
      });
    });
  };

  let nextTierY = topClusterY;
  if (topCluster && topDim) {
    const topW = Math.max(topDim.width, Math.min(canvasWidth - 100, 740));
    const topX = (canvasWidth - topW) / 2;
    placeClusterAndNodes(topCluster, { ...topDim, width: topW }, topX, topClusterY);
    nextTierY = topClusterY + topDim.height + 76;
  }

  let maxBottomY = nextTierY;
  if (bottomDims.length > 0) {
    let curX = (canvasWidth - totalBottomWidth) / 2;
    for (const d of bottomDims) {
      placeClusterAndNodes(d.cluster, d, curX, nextTierY);
      curX += d.width + bottomGapX;
      maxBottomY = Math.max(maxBottomY, nextTierY + d.height);
    }
  }

  const canvasHeight = Math.max(580, maxBottomY + 64);

  // Place Actors centered at top
  const actors: DiagramActor[] = spec.actors.slice(0, 2).map((a, i, arr) => {
    const spacing = 110;
    const totalW = (arr.length - 1) * spacing;
    const ax = canvasWidth / 2 - totalW / 2 + i * spacing;
    const validTarget = placedNodes.some((n) => n.id === a.targetNodeId)
      ? a.targetNodeId
      : placedNodes[0]?.id || '';
    return {
      id: `actor_${i}`,
      label: a.label,
      x: Math.round(ax),
      y: actorsY,
      r: 24,
      targetNodeId: validTarget,
      edgeLabel: a.edgeLabel || 'uses',
    };
  });

  // Validated Edges
  const nodeIds = new Set(placedNodes.map((n) => n.id));
  const edges: DiagramEdge[] = spec.edges
    .filter((e) => nodeIds.has(e.from) && nodeIds.has(e.to) && e.from !== e.to)
    .map((e, i) => ({
      id: `edge_${i}_${e.from}_${e.to}`,
      from: e.from,
      to: e.to,
      label: e.label,
      dashed: e.dashed,
    }));

  // Build Mindmap
  const topGroups = Array.from(groupFilesByTopFolder(allPaths).entries()).sort(
    (a, b) => b[1].length - a[1].length
  );
  const tones: ClusterTone[] = ['blue', 'green', 'amber', 'rose', 'violet'];
  const mindmap: MindmapNode[] = topGroups.slice(0, 10).map(([folder, folderFiles], idx) => {
    const subMap = new Map<string, string[]>();
    for (const f of folderFiles) {
      const parts = f.split('/');
      const sub = parts.length > 2 ? parts[1] : parts[parts.length - 1];
      const arr = subMap.get(sub) || [];
      arr.push(f);
      subMap.set(sub, arr);
    }
    const accent = CLUSTER_PALETTES[tones[idx % tones.length]].accent;
    return {
      id: `mm-${idx}`,
      label: folder === '(root)' ? 'root/' : `${folder}/`,
      count: folderFiles.length,
      color: accent,
      files: folderFiles,
      children: Array.from(subMap.entries())
        .slice(0, 5)
        .map(([subName, subFiles], cIdx) => ({
          id: `mm-${idx}-${cIdx}`,
          label: subName,
          count: subFiles.length,
          color: accent,
          files: subFiles,
        })),
    };
  });

  // Build Mermaid flowchart TD
  const mermaidLines = ['flowchart TD'];
  for (const c of placedClusters) {
    const subId = c.id.replace(/[^a-zA-Z0-9_]/g, '_');
    mermaidLines.push(`  subgraph ${subId}["${c.title}"]`);
    for (const n of placedNodes.filter((pn) => pn.clusterId === c.id)) {
      const nid = n.id.replace(/[^a-zA-Z0-9_]/g, '_');
      mermaidLines.push(`    ${nid}["${n.label}<br/>${n.fileHint}"]`);
    }
    mermaidLines.push('  end');
  }
  for (const e of edges) {
    const fid = e.from.replace(/[^a-zA-Z0-9_]/g, '_');
    const tid = e.to.replace(/[^a-zA-Z0-9_]/g, '_');
    mermaidLines.push(e.label ? `  ${fid} -->|${e.label}| ${tid}` : `  ${fid} --> ${tid}`);
  }

  return {
    actors,
    clusters: placedClusters,
    nodes: placedNodes,
    edges,
    width: Math.round(canvasWidth),
    height: Math.round(canvasHeight),
    mermaid: mermaidLines.join('\n'),
    mindmap,
    summary: summaryText,
    aiPowered,
  };
}

export function buildGitDiagram(
  repo: GitHubRepo,
  tree: TreeItem[],
  manifests: Record<string, string>,
  aiAnalysis?: AiRepoAnalysis | null
): DiagramGraph {
  const blobs = tree.filter((t) => t.type === 'blob').map((t) => t.path);
  const allPaths = blobs.length > 0 ? blobs : tree.map((t) => t.path);

  if (aiAnalysis && aiAnalysis.nodes.length > 0 && aiAnalysis.clusters.length > 0) {
    const spec: RawSpec = {
      actors: aiAnalysis.actors,
      clusters: aiAnalysis.clusters,
      nodes: aiAnalysis.nodes,
      edges: aiAnalysis.edges.map((e) => ({ from: e.from, to: e.to, label: e.label })),
    };
    return layoutGitDiagram(
      spec,
      allPaths,
      true,
      `${aiAnalysis.architecturePattern} • ${aiAnalysis.nodes.length} Gemini-mapped modules`
    );
  }

  const spec = buildHeuristicSpec(repo, allPaths);
  const runtimeHint = manifests['package.json']
    ? 'JS / TypeScript'
    : manifests['Cargo.toml']
    ? 'Rust Workspace'
    : manifests['go.mod']
    ? 'Go Module'
    : manifests['requirements.txt']
    ? 'Python Stack'
    : repo.language || 'Polyglot';

  return layoutGitDiagram(
    spec,
    allPaths,
    false,
    `${runtimeHint} • ${spec.nodes.length} modules across ${allPaths.length} files`
  );
}
