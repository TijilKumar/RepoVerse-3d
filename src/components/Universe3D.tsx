import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Code2, ExternalLink } from 'lucide-react';
import {
  DiagramGraph,
  DiagramNode,
  GitHubRepo,
  GitHubUser,
  ThemeId,
  ViewMode,
} from '../types/github';
import { formatCompactNumber, formatRepoSize } from '../utils/languages';
import { CLUSTER_PALETTES } from '../utils/gitDiagram';
import { SCENE_THEMES } from '../utils/themes';
import { sfx } from '../utils/sfx';

export type CameraPreset = 'iso' | 'horizon' | 'top';

interface Universe3DProps {
  user: GitHubUser;
  repos: GitHubRepo[];
  viewMode: ViewMode;
  themeId: ThemeId;
  selectedRepoId: number | null;
  highlightedRepoId: number | null;
  autoTour: boolean;
  autoOrbit: boolean;
  flythrough: boolean;
  cameraPreset: CameraPreset;
  resetSignal: number;
  snapshotSignal?: number;
  onHighlightRepo?: (repo: GitHubRepo) => void;
  showMobileLabels?: boolean;
  onSelectRepo: (repo: GitHubRepo) => void;
  onOpenRepoCode: (repo: GitHubRepo) => void;
  onStopCameraModes?: () => void;
  onFpsUpdate?: (fps: number) => void;
  interiorRepo?: GitHubRepo | null;
  interiorGraph?: DiagramGraph | null;
  selectedModuleId?: string | null;
  onSelectModule?: (node: DiagramNode) => void;
}

type CubePaletteKind = 'blue' | 'amber' | 'red' | 'obsidian';

const CUBE_PALETTES: Record<
  CubePaletteKind,
  { shell: string; glow: string; edge: string; isDark: boolean }
> = {
  blue: { shell: '#1468A8', glow: '#38BDF8', edge: '#BAE6FD', isDark: false },
  amber: { shell: '#B4690E', glow: '#FBBF24', edge: '#FEF08A', isDark: false },
  red: { shell: '#BE123C', glow: '#FB7185', edge: '#FECDD3', isDark: false },
  obsidian: { shell: '#181E29', glow: '#334155', edge: '#475569', isDark: true },
};

function classifyRepoColor(repo: GitHubRepo): CubePaletteKind {
  if (repo.archived) return 'obsidian';
  const lang = (repo.language || '').toLowerCase();
  if (!lang || (repo.stargazers_count === 0 && repo.forks_count === 0 && repo.size < 200)) {
    return 'obsidian';
  }
  if (['typescript', 'c', 'go', 'css', 'html', 'vue', 'svelte', 'dart'].includes(lang)) {
    return 'blue';
  }
  if (['javascript', 'python', 'rust', 'shell', 'makefile', 'assembly'].includes(lang)) {
    return 'amber';
  }
  if (['c++', 'ruby', 'java', 'swift', 'glsl', 'kotlin', 'php', 'c#'].includes(lang)) {
    return 'red';
  }
  return repo.stargazers_count >= 10 ? 'blue' : 'obsidian';
}

function classifyClusterColor(tone: string, fileCount: number): CubePaletteKind {
  if (fileCount <= 1 && tone === 'violet') return 'obsidian';
  if (tone === 'blue') return 'blue';
  if (tone === 'amber' || tone === 'green') return 'amber';
  if (tone === 'rose') return 'red';
  return 'obsidian';
}

interface DistrictAnchor {
  id: string;
  title: string;
  accent: string;
  worldPos: THREE.Vector3;
}

interface TowerItem {
  id: string;
  repo?: GitHubRepo;
  moduleNode?: DiagramNode;
  palette: CubePaletteKind;
  group: THREE.Group;
  riseGroup: THREE.Group;
  riseDelay: number;
  hitMesh: THREE.Mesh;
  topAnchor: THREE.Vector3;
  focusPoint: THREE.Vector3;
  cameraOffset: THREE.Vector3;
  haloGroup: THREE.Group;
  orbitRadius?: number;
  orbitAngle?: number;
  orbitSpeed?: number;
  orbitTiltX?: number;
  orbitTiltZ?: number;
  moons?: { mesh: THREE.Mesh; radius: number; angle: number; speed: number }[];
}

function createArchitecturalInteriorTexture(glowHex: string, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#04070E';
  ctx.fillRect(0, 0, 256, 512);

  let rng = (Math.abs(seed) * 9301 + 49297) % 233280;
  const next = () => {
    rng = (rng * 9301 + 49297) % 233280;
    return rng / 233280;
  };

  const cols = 8;
  const rows = 26;
  const cellW = 256 / cols;
  const cellH = 512 / rows;

  for (let r = 0; r < rows; r++) {
    ctx.fillStyle = '#020408';
    ctx.fillRect(0, r * cellH, 256, 4);

    if (r > 0 && r % 8 === 0) {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(0, r * cellH + 4, 256, cellH - 4);
      continue;
    }

    const floorActivity = next();
    for (let c = 0; c < cols; c++) {
      const x = c * cellW + 3;
      const y = r * cellH + 5;
      const w = cellW - 6;
      const h = cellH - 7;
      const roll = next();

      if (roll * 0.65 + floorActivity * 0.35 > 0.5) {
        const isBrightRoom = roll > 0.85;
        ctx.fillStyle = isBrightRoom ? '#F8FAFC' : glowHex;
        ctx.globalAlpha = isBrightRoom ? 0.9 : 0.44 + roll * 0.4;
        ctx.fillRect(x, y, w, h);

        ctx.fillStyle = '#FFFFFF';
        ctx.globalAlpha = 0.52;
        ctx.fillRect(x + 2, y + 1, w - 4, 2);
      } else {
        ctx.fillStyle = 'rgba(148, 163, 184, 0.06)';
        ctx.globalAlpha = 1;
        ctx.fillRect(x, y, w, h);
      }
    }
  }
  ctx.globalAlpha = 1;

  ctx.fillStyle = 'rgba(2, 6, 14, 0.72)';
  for (let c = 0; c <= cols; c++) {
    ctx.fillRect(c * cellW - 1.5, 0, 3, 512);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCurtainWallTextures(): {
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const bCanvas = document.createElement('canvas');
  const rCanvas = document.createElement('canvas');
  bCanvas.width = rCanvas.width = w;
  bCanvas.height = rCanvas.height = h;

  const bCtx = bCanvas.getContext('2d')!;
  const rCtx = rCanvas.getContext('2d')!;

  // Smooth glass window baseline
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#121212'; // mirror glass (~0.07 roughness)
  rCtx.fillRect(0, 0, w, h);

  // Horizontal brushed aluminum spandrel beams
  const floors = 16;
  const fh = h / floors;
  for (let r = 0; r < floors; r++) {
    const y = r * fh;
    bCtx.fillStyle = '#D8D8D8';
    bCtx.fillRect(0, y, w, 5);
    rCtx.fillStyle = '#525252'; // satin anodized aluminum mullion
    rCtx.fillRect(0, y, w, 5);
  }

  // Vertical glass curtain-wall mullions
  const cols = 8;
  const cw = w / cols;
  for (let c = 0; c <= cols; c++) {
    const x = c * cw;
    bCtx.fillStyle = '#C8C8C8';
    bCtx.fillRect(x - 1.5, 0, 3, h);
    rCtx.fillStyle = '#484848';
    rCtx.fillRect(x - 1.5, 0, 3, h);
  }

  const bump = new THREE.CanvasTexture(bCanvas);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;

  const roughness = new THREE.CanvasTexture(rCanvas);
  roughness.wrapS = THREE.RepeatWrapping;
  roughness.wrapT = THREE.RepeatWrapping;

  return { bump, roughness };
}

function createCircuitBoardTextures(
  width: number,
  depth: number,
  positions: { x: number; z: number; color: string }[],
  links: { x1: number; z1: number; x2: number; z2: number; color: string }[],
  isLight: boolean
): {
  diffuse: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  roughness: THREE.CanvasTexture;
} {
  const size = 1024;
  const diffCanvas = document.createElement('canvas');
  const emCanvas = document.createElement('canvas');
  const bumpCanvas = document.createElement('canvas');
  const roughCanvas = document.createElement('canvas');
  [diffCanvas, emCanvas, bumpCanvas, roughCanvas].forEach((c) => {
    c.width = size;
    c.height = size;
  });

  const dCtx = diffCanvas.getContext('2d')!;
  const eCtx = emCanvas.getContext('2d')!;
  const bCtx = bumpCanvas.getContext('2d')!;
  const rCtx = roughCanvas.getContext('2d')!;

  dCtx.fillStyle = isLight ? '#DFE5EE' : '#080C15';
  dCtx.fillRect(0, 0, size, size);

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  // Matte solder mask baseline roughness (~0.36)
  rCtx.fillStyle = '#5C5C5C';
  rCtx.fillRect(0, 0, size, size);

  const toPxX = (x: number) => ((x + width / 2) / width) * size;
  const toPxY = (z: number) => ((z + depth / 2) / depth) * size;

  const step = size / 14;
  dCtx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.1)' : 'rgba(148, 163, 184, 0.08)';
  dCtx.lineWidth = 1.4;
  eCtx.strokeStyle = isLight ? '#000000' : 'rgba(56, 189, 248, 0.22)';
  eCtx.lineWidth = 1.2;
  bCtx.strokeStyle = '#202020'; // etched seams
  bCtx.lineWidth = 2;

  for (let i = step; i < size; i += step) {
    [dCtx, eCtx, bCtx].forEach((ctx) => {
      ctx.beginPath();
      ctx.moveTo(i, 36);
      ctx.lineTo(i, size - 36);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(36, i);
      ctx.lineTo(size - 36, i);
      ctx.stroke();
    });
  }

  // Orthogonal circuit bus traces: dual-rail motherboard copper tracks + gold solder vias
  for (const link of links) {
    const x1 = toPxX(link.x1);
    const y1 = toPxY(link.z1);
    const x2 = toPxX(link.x2);
    const y2 = toPxY(link.z2);
    const midY = (y1 + y2) / 2;

    const tracePath = (ctx: CanvasRenderingContext2D, off = 0) => {
      ctx.beginPath();
      ctx.moveTo(x1 + off, y1);
      ctx.lineTo(x1 + off, midY + off);
      ctx.lineTo(x2 + off, midY + off);
      ctx.lineTo(x2 + off, y2);
      ctx.stroke();
    };

    // Subtle secondary micro-rail trace
    bCtx.strokeStyle = '#787878';
    bCtx.lineWidth = 1.6;
    tracePath(bCtx, 5.5);
    rCtx.strokeStyle = '#242424';
    rCtx.lineWidth = 1.6;
    tracePath(rCtx, 5.5);

    eCtx.strokeStyle = link.color;
    eCtx.globalAlpha = 0.85;
    eCtx.lineWidth = 2.6;
    tracePath(eCtx, 0);

    bCtx.strokeStyle = '#D6D6D6';
    bCtx.lineWidth = 4.4;
    tracePath(bCtx, 0);

    rCtx.strokeStyle = '#101010'; // mirror-glossy copper trace
    rCtx.lineWidth = 4.4;
    tracePath(rCtx, 0);

    // Solder via pad rings at mid-bends
    [
      [x1, midY],
      [x2, midY],
    ].forEach(([vx, vy]) => {
      eCtx.fillStyle = link.color;
      eCtx.beginPath();
      eCtx.arc(vx, vy, 3.2, 0, Math.PI * 2);
      eCtx.fill();

      dCtx.fillStyle = isLight ? '#94A3B8' : '#EAB308';
      dCtx.beginPath();
      dCtx.arc(vx, vy, 2.8, 0, Math.PI * 2);
      dCtx.fill();
    });
  }
  eCtx.globalAlpha = 1;

  // Hardware Engineering Silkscreen Perimeter Ruler & Fiducial Markers
  dCtx.strokeStyle = isLight ? 'rgba(15,23,42,0.28)' : 'rgba(148,163,184,0.24)';
  dCtx.fillStyle = isLight ? 'rgba(15,23,42,0.45)' : 'rgba(148,163,184,0.34)';
  dCtx.font = '600 10px monospace';
  for (let tick = 48; tick < size - 48; tick += 28) {
    const major = ((tick - 48) / 28) % 4 === 0;
    dCtx.lineWidth = major ? 1.5 : 0.8;
    dCtx.beginPath();
    dCtx.moveTo(tick, 18);
    dCtx.lineTo(tick, major ? 30 : 24);
    dCtx.moveTo(tick, size - 18);
    dCtx.lineTo(tick, size - (major ? 30 : 24));
    dCtx.stroke();
    if (major) {
      dCtx.fillText(`0x${((tick - 48) % 256).toString(16).toUpperCase().padStart(2, '0')}`, tick - 10, 42);
    }
  }
  [
    [42, 42],
    [size - 42, 42],
    [42, size - 42],
    [size - 42, size - 42],
  ].forEach(([fx, fy]) => {
    dCtx.strokeStyle = isLight ? '#475569' : '#EAB308';
    dCtx.lineWidth = 1.6;
    dCtx.beginPath();
    dCtx.arc(fx, fy, 9, 0, Math.PI * 2);
    dCtx.moveTo(fx - 13, fy);
    dCtx.lineTo(fx + 13, fy);
    dCtx.moveTo(fx, fy - 13);
    dCtx.lineTo(fx, fy + 13);
    dCtx.stroke();
  });

  // Socket pads & micro-via solder dots
  for (const p of positions) {
    const px = toPxX(p.x);
    const py = toPxY(p.z);
    eCtx.strokeStyle = p.color;
    eCtx.globalAlpha = 0.72;
    eCtx.lineWidth = 2.2;
    eCtx.strokeRect(px - 22, py - 22, 44, 44);

    bCtx.strokeStyle = '#DCDCDC';
    bCtx.lineWidth = 3;
    bCtx.strokeRect(px - 22, py - 22, 44, 44);

    rCtx.fillStyle = '#141414';
    rCtx.fillRect(px - 22, py - 22, 44, 44);
  }
  eCtx.globalAlpha = 1;

  const diffuse = new THREE.CanvasTexture(diffCanvas);
  diffuse.colorSpace = THREE.SRGBColorSpace;
  const emissive = new THREE.CanvasTexture(emCanvas);
  emissive.colorSpace = THREE.SRGBColorSpace;
  const bump = new THREE.CanvasTexture(bumpCanvas);
  const roughness = new THREE.CanvasTexture(roughCanvas);

  return { diffuse, emissive, bump, roughness };
}

function createRoundedBoardShape(w: number, d: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const hw = w / 2;
  const hd = d / 2;
  s.moveTo(-hw + r, -hd);
  s.lineTo(hw - r, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + r);
  s.lineTo(hw, hd - r);
  s.quadraticCurveTo(hw, hd, hw - r, hd);
  s.lineTo(-hw + r, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - r);
  s.lineTo(-hw, -hd + r);
  s.quadraticCurveTo(-hw, -hd, -hw + r, -hd);
  return s;
}

function createSoftHaloTexture(hexColor: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, '#FFFFFF');
  grad.addColorStop(0.22, hexColor);
  grad.addColorStop(0.55, `${hexColor}55`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlanetTexture(accentHex: string, isLight: boolean, seed: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = isLight ? '#E2E8F0' : '#09101E';
  ctx.fillRect(0, 0, 256, 128);

  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, accentHex);
  grad.addColorStop(0.45, '#0F172A');
  grad.addColorStop(0.65, accentHex);
  grad.addColorStop(1, '#09101E');
  ctx.globalAlpha = 0.78;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  ctx.globalAlpha = 1;

  let rng = (Math.abs(seed) * 7919 + 104729) % 233280;
  const next = () => {
    rng = (rng * 9301 + 49297) % 233280;
    return rng / 233280;
  };
  for (let i = 0; i < 18; i++) {
    ctx.fillStyle = next() > 0.5 ? accentHex : '#F8FAFC';
    ctx.globalAlpha = 0.12 + next() * 0.16;
    ctx.fillRect(0, next() * 128, 256, 2 + next() * 6);
  }
  ctx.globalAlpha = 1;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function computeSpiralCoordinates(index: number): { gx: number; gz: number } {
  if (index === 0) return { gx: 0, gz: 0 };
  let x = 0;
  let z = 0;
  let dx = 1;
  let dz = 0;
  let segLen = 1;
  let segPassed = 0;
  for (let i = 0; i < index; i++) {
    x += dx;
    z += dz;
    segPassed++;
    if (segPassed === segLen) {
      segPassed = 0;
      const temp = dx;
      dx = -dz;
      dz = temp;
      if (dz === 0) segLen++;
    }
  }
  return { gx: x, gz: z };
}

function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

export const Universe3D: React.FC<Universe3DProps> = ({
  user,
  repos,
  viewMode,
  themeId,
  selectedRepoId,
  highlightedRepoId,
  autoTour,
  autoOrbit,
  flythrough,
  cameraPreset,
  resetSignal,
  snapshotSignal,
  onHighlightRepo,
  showMobileLabels = false,
  onSelectRepo,
  onOpenRepoCode,
  onStopCameraModes,
  onFpsUpdate,
  interiorRepo,
  interiorGraph,
  selectedModuleId,
  onSelectModule,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const calloutRef = useRef<HTMLDivElement | null>(null);
  const mobileCalloutRef = useRef<HTMLDivElement | null>(null);
  const districtLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const landmarkLabelRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const [calloutItem, setCalloutItem] = useState<
    | { kind: 'repo'; repo: GitHubRepo }
    | { kind: 'module'; node: DiagramNode }
    | null
  >(null);
  const [districtBadges, setDistrictBadges] = useState<
    { id: string; title: string; accent: string }[]
  >([]);
  const [landmarkBadges, setLandmarkBadges] = useState<
    { id: string; label: string; accent: string }[]
  >([]);

  const onHighlightRepoRef = useRef(onHighlightRepo);
  onHighlightRepoRef.current = onHighlightRepo;
  const onSelectRepoRef = useRef(onSelectRepo);
  onSelectRepoRef.current = onSelectRepo;
  const onOpenRepoCodeRef = useRef(onOpenRepoCode);
  onOpenRepoCodeRef.current = onOpenRepoCode;
  const onSelectModuleRef = useRef(onSelectModule);
  onSelectModuleRef.current = onSelectModule;
  const onStopModesRef = useRef(onStopCameraModes);
  onStopModesRef.current = onStopCameraModes;
  const onFpsRef = useRef(onFpsUpdate);
  onFpsRef.current = onFpsUpdate;

  const activeHighlightIdRef = useRef<number | string | null>(null);
  const autoOrbitRef = useRef(autoOrbit);
  autoOrbitRef.current = autoOrbit;
  const flythroughRef = useRef(flythrough);
  flythroughRef.current = flythrough;
  const showMobileLabelsRef = useRef(showMobileLabels);
  showMobileLabelsRef.current = showMobileLabels;

  const isInteriorMode = Boolean(interiorRepo && interiorGraph);

  const engineRef = useRef<{
    flyToId: (id: string) => void;
    applyPreset: (preset: CameraPreset) => void;
    capturePng: () => void;
  } | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const theme = SCENE_THEMES[themeId];
    const scene = new THREE.Scene();
    const bgHex = theme.isLight ? theme.bgHex : themeId === 'obsidian' ? '#04070F' : theme.bgHex;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.0072);

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 600;
    const initAspect = width / height;

    const getPortraitScale = (asp: number) =>
      asp < 0.95 ? Math.min(1.85, 1.04 / Math.sqrt(Math.max(0.36, asp))) : 1;

    const camera = new THREE.PerspectiveCamera(initAspect < 0.8 ? 46 : 38, initAspect, 0.1, 340);

    const getPresetVectors = (preset: CameraPreset) => {
      const pScale = getPortraitScale(camera.aspect);
      const scaleFromTarget = (pos: THREE.Vector3, target: THREE.Vector3) =>
        pos.clone().sub(target).multiplyScalar(pScale).add(target);

      if (viewMode === 'galaxy' && !isInteriorMode) {
        const target = new THREE.Vector3(0, 0, 0);
        const rawPos =
          preset === 'top'
            ? new THREE.Vector3(0, 48, 4)
            : preset === 'horizon'
            ? new THREE.Vector3(24, 6, 26)
            : new THREE.Vector3(0, 24, 42);
        return { pos: scaleFromTarget(rawPos, target), target };
      }
      if (preset === 'horizon') {
        const target = new THREE.Vector3(0, 2.8, 0);
        return {
          pos: scaleFromTarget(new THREE.Vector3(16.5, 4.4, 18.5), target),
          target,
        };
      }
      if (preset === 'top') {
        const target = new THREE.Vector3(0, 0.5, 0);
        return {
          pos: scaleFromTarget(new THREE.Vector3(0, 35, 5), target),
          target,
        };
      }
      const target = new THREE.Vector3(0, 1.3, 0);
      return {
        pos: scaleFromTarget(new THREE.Vector3(23, 17.5, 23), target),
        target,
      };
    };

    const initVecs = getPresetVectors(cameraPreset);
    if (isInteriorMode) {
      const pScale = getPortraitScale(initAspect);
      camera.position.set(31 * pScale, 23 * pScale, 31 * pScale);
    } else {
      camera.position.copy(initVecs.pos);
    }

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = theme.isLight ? 1.0 : 1.08;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envRT = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envRT.texture;
    scene.environmentIntensity = theme.isLight ? 0.55 : 0.3;

    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);

    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      theme.isLight ? 0.08 : 0.27,
      0.42,
      theme.isLight ? 0.94 : 0.87
    );
    composer.addPass(bloomPass);
    composer.addPass(new OutputPass());

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.055;
    controls.rotateSpeed = 0.7;
    controls.zoomSpeed = 0.85;
    controls.minDistance = 6;
    controls.maxDistance = 105;
    controls.maxPolarAngle =
      isInteriorMode || viewMode === 'city' ? Math.PI * 0.46 : Math.PI * 0.92;
    controls.autoRotate = autoOrbitRef.current;
    controls.autoRotateSpeed = 0.85;
    controls.target.copy(initVecs.target);
    controls.update();

    const disposableGeos: THREE.BufferGeometry[] = [];
    const disposableMats: THREE.Material[] = [];
    const disposableTexs: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      disposableGeos.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      disposableMats.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      disposableTexs.push(t);
      return t;
    };

    // Custom GLSL Studio Cyclorama Sky Dome
    const skyGeo = trackGeo(new THREE.SphereGeometry(180, 32, 24));
    const skyMat = trackMat(
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          zenithColor: { value: new THREE.Color(theme.isLight ? '#DDE3EC' : '#020409') },
          horizonColor: { value: new THREE.Color(bgHex) },
          glowColor: { value: new THREE.Color(theme.accentHex) },
          isLight: { value: theme.isLight ? 1.0 : 0.0 },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 zenithColor;
          uniform vec3 horizonColor;
          uniform vec3 glowColor;
          uniform float isLight;
          varying vec3 vWorldPos;
          void main() {
            float h = normalize(vWorldPos).y;
            float horizonBand = exp(-abs(h) * 5.2);
            vec3 col = mix(horizonColor, zenithColor, clamp(abs(h) * 1.4, 0.0, 1.0));
            col += glowColor * horizonBand * (isLight > 0.5 ? 0.04 : 0.1);
            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    scene.add(new THREE.Mesh(skyGeo, skyMat));

    // Studio Lighting Rig
    const hemi = new THREE.HemisphereLight('#BFDBFE', '#03060E', theme.isLight ? 0.95 : 0.36);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight('#F8FAFC', theme.isLight ? 1.25 : 0.98);
    keyLight.position.set(18, 36, 16);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.width = 2048;
    keyLight.shadow.mapSize.height = 2048;
    keyLight.shadow.camera.near = 6;
    keyLight.shadow.camera.far = 110;
    const sd = 34;
    keyLight.shadow.camera.left = -sd;
    keyLight.shadow.camera.right = sd;
    keyLight.shadow.camera.top = sd;
    keyLight.shadow.camera.bottom = -sd;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const centerLight = new THREE.PointLight('#38BDF8', theme.isLight ? 0.6 : 2.3, 24, 1.6);
    centerLight.position.set(0, 4.5, 0);
    scene.add(centerLight);

    const leftRimLight = new THREE.PointLight('#0EA5E9', theme.isLight ? 0.3 : 1.35, 38, 1.6);
    leftRimLight.position.set(-14, 7, 10);
    scene.add(leftRimLight);

    const rightAmberLight = new THREE.PointLight('#F59E0B', theme.isLight ? 0.25 : 1.15, 38, 1.6);
    rightAmberLight.position.set(14, 7, -10);
    scene.add(rightAmberLight);

    // Atmospheric Soft Bokeh Dust Particles (Custom GLSL radial depth discs)
    let bokehUniforms: { uTime: { value: number }; uSize: { value: number }; uOpacity: { value: number } } | null = null;
    if (!theme.isLight) {
      const pCount = viewMode === 'galaxy' && !isInteriorMode ? 1800 : 480;
      const pPos = new Float32Array(pCount * 3);
      const pSeed = new Float32Array(pCount);
      for (let i = 0; i < pCount; i++) {
        pSeed[i] = Math.random();
        if (viewMode === 'galaxy' && !isInteriorMode) {
          const arm = i % 3;
          const r = 6 + Math.pow(Math.random(), 0.78) * 85;
          const angle = (arm / 3) * Math.PI * 2 + r * 0.1 + (Math.random() - 0.5) * 0.85;
          pPos[i * 3] = Math.cos(angle) * r;
          pPos[i * 3 + 1] = (Math.random() - 0.5) * (8 + r * 0.06);
          pPos[i * 3 + 2] = Math.sin(angle) * r;
        } else {
          const r = 18 + Math.random() * 72;
          const th = Math.random() * Math.PI * 2;
          pPos[i * 3] = Math.cos(th) * r;
          pPos[i * 3 + 1] = (Math.random() - 0.15) * 32;
          pPos[i * 3 + 2] = Math.sin(th) * r;
        }
      }
      const pGeo = trackGeo(new THREE.BufferGeometry());
      pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
      pGeo.setAttribute('aSeed', new THREE.BufferAttribute(pSeed, 1));
      bokehUniforms = {
        uTime: { value: 0 },
        uSize: { value: viewMode === 'galaxy' && !isInteriorMode ? 24.0 : 18.0 },
        uOpacity: { value: viewMode === 'galaxy' && !isInteriorMode ? 0.62 : 0.36 },
      };
      const pMat = trackMat(
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: {
            uTime: bokehUniforms.uTime,
            uSize: bokehUniforms.uSize,
            uOpacity: bokehUniforms.uOpacity,
            uColor: { value: new THREE.Color('#7DD3FC') },
          },
          vertexShader: `
            attribute float aSeed;
            uniform float uTime;
            uniform float uSize;
            varying float vAlpha;
            void main() {
              vec3 pos = position;
              pos.y += sin(uTime * 0.45 + aSeed * 12.0) * 0.45;
              vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
              gl_PointSize = uSize * (0.65 + aSeed * 0.7) * (18.0 / max(10.0, -mvPos.z));
              vAlpha = 0.55 + 0.45 * sin(uTime * 1.1 + aSeed * 20.0);
              gl_Position = projectionMatrix * mvPos;
            }
          `,
          fragmentShader: `
            uniform vec3 uColor;
            uniform float uOpacity;
            varying float vAlpha;
            void main() {
              float d = length(gl_PointCoord - vec2(0.5));
              if (d > 0.5) discard;
              float soft = smoothstep(0.5, 0.08, d);
              gl_FragColor = vec4(uColor, soft * vAlpha * uOpacity);
            }
          `,
        })
      );
      scene.add(new THREE.Points(pGeo, pMat));
    }

    const curtainMaps = createCurtainWallTextures();
    trackTex(curtainMaps.bump);
    trackTex(curtainMaps.roughness);

    const towers: TowerItem[] = [];
    const hitMeshes: THREE.Mesh[] = [];
    const districtAnchors: DistrictAnchor[] = [];
    const beacons: { mesh: THREE.Mesh; phase: number }[] = [];
    const rotatingArrays: THREE.Object3D[] = [];
    const boardPackets: {
      mesh: THREE.Mesh;
      x1: number;
      z1: number;
      x2: number;
      z2: number;
      progress: number;
      speed: number;
    }[] = [];
    const conduitAnims: {
      fromId: string;
      toId: string;
      curve: THREE.QuadraticBezierCurve3;
      tubeMat: THREE.MeshBasicMaterial;
      pulses: { mesh: THREE.Mesh; offset: number; speed: number }[];
    }[] = [];
    let coreStarGroup: THREE.Group | null = null;
    let solarShaderUniforms: { uTime: { value: number } } | null = null;

    const glowPoolTextures: Record<CubePaletteKind, THREE.CanvasTexture> = {
      blue: trackTex(createSoftHaloTexture('#38BDF8')),
      amber: trackTex(createSoftHaloTexture('#FBBF24')),
      red: trackTex(createSoftHaloTexture('#FB7185')),
      obsidian: trackTex(createSoftHaloTexture('#334155')),
    };

    const buildCrystalTower = (
      id: string,
      px: number,
      pz: number,
      w: number,
      h: number,
      kind: CubePaletteKind,
      seed: number,
      userData: Record<string, unknown>,
      isHero = false,
      isActiveRecent = false
    ) => {
      const pal = CUBE_PALETTES[kind];
      const group = new THREE.Group();
      group.position.set(px, 0, pz);

      const riseGroup = new THREE.Group();
      riseGroup.scale.y = 0.02; // animates smoothly upward on spawn!
      group.add(riseGroup);

      // Subtle Colored Pool Reflection Decal on Glossy Board
      if (!pal.isDark && !theme.isLight) {
        const poolGeo = trackGeo(
          new THREE.PlaneGeometry(w * (isHero ? 3.1 : 2.0), w * (isHero ? 3.1 : 2.0))
        );
        const poolMat = trackMat(
          new THREE.MeshBasicMaterial({
            map: glowPoolTextures[kind],
            transparent: true,
            opacity: isHero ? 0.34 : 0.16,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
          })
        );
        const pool = new THREE.Mesh(poolGeo, poolMat);
        pool.rotation.x = -Math.PI / 2;
        pool.position.y = 0.27;
        group.add(pool);
      }

      const darkMetalMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: theme.isLight ? '#94A3B8' : '#0E1420',
          roughness: 0.28,
          metalness: 0.84,
        })
      );

      // Two-Tiered Machined Metallic Base Plinth
      const ped1 = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 1.18, 0.1, w * 1.18)),
        darkMetalMat
      );
      ped1.position.y = 0.31;
      ped1.receiveShadow = true;
      group.add(ped1);

      const ped2 = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w * 1.06, 0.1, w * 1.06)),
        darkMetalMat
      );
      ped2.position.y = 0.41;
      ped2.castShadow = true;
      ped2.receiveShadow = true;
      group.add(ped2);

      const baseTopY = 0.46;

      // Illuminated Ground-Floor Glass Atrium Lobby on taller towers
      if (!pal.isDark && h >= 2.0) {
        const lobby = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.84, 0.26, w * 0.84)),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: '#F8FAFC',
              emissive: new THREE.Color(pal.glow),
              emissiveIntensity: 0.95,
              roughness: 0.15,
            })
          )
        );
        lobby.position.y = baseTopY + 0.14;
        riseGroup.add(lobby);
      }

      const glassMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          color: pal.shell,
          emissive: new THREE.Color(pal.glow),
          emissiveIntensity: pal.isDark ? 0.03 : isHero ? 0.36 : 0.2,
          roughness: pal.isDark ? 0.3 : 0.18,
          metalness: pal.isDark ? 0.82 : 0.14,
          bumpMap: pal.isDark ? null : curtainMaps.bump,
          bumpScale: pal.isDark ? 0 : 0.025,
          roughnessMap: pal.isDark ? null : curtainMaps.roughness,
          transparent: !pal.isDark,
          opacity: pal.isDark ? 1 : 0.62,
          clearcoat: pal.isDark ? 0.48 : 1.0,
          clearcoatRoughness: 0.04,
          ior: 1.52,
          reflectivity: 0.98,
          envMapIntensity: 1.65,
          wireframe: theme.wireframeMode,
        })
      );

      // Vertical Structural Elevator / Data Core Spine visible behind architectural glass
      if (!pal.isDark && h >= 1.8) {
        const spine = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(w * 0.08, w * 0.1, h * 0.92, 6)),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: '#F8FAFC',
              emissive: new THREE.Color(pal.glow),
              emissiveIntensity: isHero ? 1.15 : 0.55,
              roughness: 0.2,
            })
          )
        );
        spine.position.y = baseTopY + h * 0.48;
        riseGroup.add(spine);
      }

      const edgeMat = trackMat(
        new THREE.LineBasicMaterial({
          color: pal.isDark ? '#334155' : pal.edge,
          transparent: true,
          opacity: pal.isDark ? 0.36 : 0.56,
        })
      );

      const windowTex = pal.isDark
        ? null
        : trackTex(createArchitecturalInteriorTexture(pal.glow, seed));
      if (windowTex) {
        windowTex.repeat.set(1, Math.max(1, Math.round(h / 2.2)));
      }
      const interiorMat = windowTex
        ? trackMat(
            new THREE.MeshStandardMaterial({
              map: windowTex,
              emissive: new THREE.Color(pal.glow),
              emissiveMap: windowTex,
              emissiveIntensity: isHero ? 1.12 : 0.64,
              roughness: 0.24,
              transparent: true,
              opacity: 0.94,
            })
          )
        : darkMetalMat;

      let hitMesh: THREE.Mesh;
      let roofY = baseTopY + h;
      const archType = pal.isDark ? 99 : isHero ? 0 : Math.abs(seed) % 4;

      if (archType === 99) {
        const rackShape = createRoundedBoardShape(w * 0.92, w * 0.92, 0.1);
        const bodyGeo = trackGeo(
          new THREE.ExtrudeGeometry(rackShape, {
            depth: Math.max(0.4, h - 0.1),
            bevelEnabled: true,
            bevelThickness: 0.05,
            bevelSize: 0.05,
            bevelSegments: 2,
          })
        );
        bodyGeo.rotateX(-Math.PI / 2);
        hitMesh = new THREE.Mesh(bodyGeo, glassMat);
        hitMesh.position.y = baseTopY + 0.05;
        hitMesh.castShadow = true;
        hitMesh.receiveShadow = true;
        hitMesh.userData = userData;
        riseGroup.add(hitMesh);

        const finGeo = trackGeo(new THREE.BoxGeometry(w * 0.98, 0.04, w * 0.98));
        const finMat = trackMat(
          new THREE.MeshStandardMaterial({ color: '#273042', roughness: 0.35, metalness: 0.85 })
        );
        for (let y = 0.24; y < h - 0.12; y += 0.24) {
          const fin = new THREE.Mesh(finGeo, finMat);
          fin.position.y = baseTopY + y;
          riseGroup.add(fin);
        }

        const led = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.42, 0.03, 0.06)),
          trackMat(
            new THREE.MeshStandardMaterial({
              color: '#38BDF8',
              emissive: new THREE.Color('#38BDF8'),
              emissiveIntensity: 0.75,
            })
          )
        );
        led.position.set(0, roofY + 0.02, w * 0.28);
        riseGroup.add(led);
      } else if (archType === 1 && h >= 1.8) {
        const bladeW = w * 0.38;
        const bladeD = w * 0.88;
        const offsetX = w * 0.26;
        const bladeGeo = trackGeo(new THREE.BoxGeometry(bladeW, h, bladeD));

        const hitGeo = trackGeo(new THREE.BoxGeometry(w * 0.96, h, bladeD));
        hitMesh = new THREE.Mesh(
          hitGeo,
          trackMat(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
        );
        hitMesh.position.y = baseTopY + h / 2;
        hitMesh.userData = userData;
        riseGroup.add(hitMesh);

        [-offsetX, offsetX].forEach((bx) => {
          const blade = new THREE.Mesh(bladeGeo, glassMat);
          blade.position.set(bx, baseTopY + h / 2, 0);
          blade.castShadow = true;
          blade.receiveShadow = true;
          riseGroup.add(blade);

          const bEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(bladeGeo)), edgeMat);
          bEdges.position.copy(blade.position);
          riseGroup.add(bEdges);

          const core = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(bladeW * 0.72, h * 0.88, bladeD * 0.82)),
            interiorMat
          );
          core.position.copy(blade.position);
          riseGroup.add(core);
        });

        const bridgeGeo = trackGeo(new THREE.BoxGeometry(w * 0.42, 0.14, bladeD * 0.44));
        [0.45, 0.76].forEach((ratio) => {
          const bridge = new THREE.Mesh(bridgeGeo, darkMetalMat);
          bridge.position.y = baseTopY + h * ratio;
          bridge.castShadow = true;
          riseGroup.add(bridge);
        });
      } else if (archType === 2) {
        const rad = w * 0.49;
        const bodyGeo = trackGeo(new THREE.CylinderGeometry(rad * 0.94, rad, h, 8));
        hitMesh = new THREE.Mesh(bodyGeo, glassMat);
        hitMesh.position.y = baseTopY + h / 2;
        hitMesh.castShadow = true;
        hitMesh.receiveShadow = true;
        hitMesh.userData = userData;
        riseGroup.add(hitMesh);

        const edges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(bodyGeo, 20)), edgeMat);
        edges.position.copy(hitMesh.position);
        riseGroup.add(edges);

        const core = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(rad * 0.72, rad * 0.76, h * 0.88, 8)),
          interiorMat
        );
        core.position.copy(hitMesh.position);
        riseGroup.add(core);

        const collarGeo = trackGeo(new THREE.CylinderGeometry(rad * 1.02, rad * 1.02, 0.045, 8));
        const floors = Math.min(7, Math.floor(h / 0.95));
        for (let f = 1; f <= floors; f++) {
          const collar = new THREE.Mesh(collarGeo, darkMetalMat);
          collar.position.y = baseTopY + f * 0.95;
          riseGroup.add(collar);
        }
      } else {
        const lowerH = h >= 2.6 ? h * 0.54 : h;
        const upperH = h >= 2.6 ? h * 0.46 : 0;

        const lowerShape = createRoundedBoardShape(w * 0.94, w * 0.94, 0.12);
        const lowerGeo = trackGeo(
          new THREE.ExtrudeGeometry(lowerShape, {
            depth: Math.max(0.35, lowerH - 0.1),
            bevelEnabled: true,
            bevelThickness: 0.05,
            bevelSize: 0.05,
            bevelSegments: 2,
          })
        );
        lowerGeo.rotateX(-Math.PI / 2);

        hitMesh = new THREE.Mesh(lowerGeo, glassMat);
        hitMesh.position.y = baseTopY + 0.05;
        hitMesh.castShadow = true;
        hitMesh.receiveShadow = true;
        hitMesh.userData = userData;
        riseGroup.add(hitMesh);

        const lEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(lowerGeo, 24)), edgeMat);
        lEdges.position.copy(hitMesh.position);
        riseGroup.add(lEdges);

        const lowerCore = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(w * 0.7, lowerH * 0.86, w * 0.7)),
          interiorMat
        );
        lowerCore.position.y = baseTopY + lowerH / 2;
        riseGroup.add(lowerCore);

        const colSize = Math.max(0.055, w * 0.06);
        const colGeo = trackGeo(new THREE.BoxGeometry(colSize, lowerH, colSize));
        const colOff = w * 0.47;
        [
          [-colOff, -colOff],
          [colOff, -colOff],
          [-colOff, colOff],
          [colOff, colOff],
        ].forEach(([cx, cz]) => {
          const col = new THREE.Mesh(colGeo, darkMetalMat);
          col.position.set(cx, baseTopY + lowerH / 2, cz);
          col.castShadow = true;
          riseGroup.add(col);
        });

        const slabGeo = trackGeo(new THREE.BoxGeometry(w * 1.0, 0.035, w * 1.0));
        for (let fy = 0.95; fy < lowerH - 0.15; fy += 0.95) {
          const slab = new THREE.Mesh(slabGeo, darkMetalMat);
          slab.position.y = baseTopY + fy;
          riseGroup.add(slab);
        }

        if (upperH > 0) {
          const upperW = w * 0.76;
          const upperBaseY = baseTopY + lowerH;

          const deck = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(w * 0.98, 0.09, w * 0.98)),
            darkMetalMat
          );
          deck.position.y = upperBaseY + 0.045;
          riseGroup.add(deck);

          const upperShape = createRoundedBoardShape(upperW * 0.94, upperW * 0.94, 0.1);
          const upperGeo = trackGeo(
            new THREE.ExtrudeGeometry(upperShape, {
              depth: Math.max(0.3, upperH - 0.1),
              bevelEnabled: true,
              bevelThickness: 0.04,
              bevelSize: 0.04,
              bevelSegments: 2,
            })
          );
          upperGeo.rotateX(-Math.PI / 2);

          const upperTower = new THREE.Mesh(upperGeo, glassMat);
          upperTower.position.y = upperBaseY + 0.09;
          upperTower.castShadow = true;
          upperTower.receiveShadow = true;
          upperTower.userData = userData;
          riseGroup.add(upperTower);
          hitMeshes.push(upperTower);

          const uEdges = new THREE.LineSegments(
            trackGeo(new THREE.EdgesGeometry(upperGeo, 24)),
            edgeMat
          );
          uEdges.position.copy(upperTower.position);
          riseGroup.add(uEdges);

          const upperCore = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(upperW * 0.68, upperH * 0.84, upperW * 0.68)),
            interiorMat
          );
          upperCore.position.y = upperBaseY + 0.09 + upperH / 2;
          riseGroup.add(upperCore);

          const uSlabGeo = trackGeo(new THREE.BoxGeometry(upperW * 0.98, 0.03, upperW * 0.98));
          for (let fy = 0.85; fy < upperH - 0.15; fy += 0.85) {
            const slab = new THREE.Mesh(uSlabGeo, darkMetalMat);
            slab.position.y = upperBaseY + 0.09 + fy;
            riseGroup.add(slab);
          }

          if (archType === 3) {
            const finGeo = trackGeo(new THREE.BoxGeometry(0.04, upperH * 0.92, 0.07));
            [-upperW * 0.2, 0, upperW * 0.2].forEach((fx) => {
              const fin = new THREE.Mesh(finGeo, darkMetalMat);
              fin.position.set(fx, upperBaseY + 0.09 + upperH / 2, upperW * 0.49);
              riseGroup.add(fin);
            });
          }
        }
      }

      let topHeight = roofY;
      if (!pal.isDark) {
        const crownW = h >= 2.6 && archType !== 1 && archType !== 2 ? w * 0.78 : w * 0.96;
        const crownRim = new THREE.Mesh(
          trackGeo(new THREE.BoxGeometry(crownW, 0.09, crownW)),
          darkMetalMat
        );
        crownRim.position.y = roofY + 0.045;
        crownRim.castShadow = true;
        riseGroup.add(crownRim);
        topHeight = roofY + 0.09;

        if (h >= 2.2) {
          const pentW = crownW * 0.58;
          const pentH = Math.min(0.52, 0.22 + h * 0.045);
          const pent = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(pentW, pentH, pentW)),
            darkMetalMat
          );
          pent.position.y = topHeight + pentH / 2;
          pent.castShadow = true;
          riseGroup.add(pent);
          topHeight += pentH;

          const trim = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(pentW * 1.03, 0.035, pentW * 1.03)),
            trackMat(
              new THREE.MeshStandardMaterial({
                color: pal.edge,
                emissive: new THREE.Color(pal.glow),
                emissiveIntensity: isHero ? 1.35 : 0.72,
              })
            )
          );
          trim.position.y = topHeight + 0.018;
          riseGroup.add(trim);

          if (isHero) {
            // Rotating Rooftop Telemetry Dish Array + Dual-Axis Holographic Gyroscope
            const dishGroup = new THREE.Group();
            dishGroup.position.set(-pentW * 0.2, topHeight + 0.16, pentW * 0.2);
            const dishRing = new THREE.Mesh(
              trackGeo(new THREE.TorusGeometry(0.18, 0.025, 8, 24)),
              darkMetalMat
            );
            dishRing.rotation.x = Math.PI * 0.35;
            dishGroup.add(dishRing);
            riseGroup.add(dishGroup);
            rotatingArrays.push(dishGroup);

            const gyroRing = new THREE.Mesh(
              trackGeo(new THREE.TorusGeometry(crownW * 0.68, 0.02, 8, 48)),
              trackMat(
                new THREE.MeshStandardMaterial({
                  color: '#E0F2FE',
                  emissive: new THREE.Color(pal.glow),
                  emissiveIntensity: 1.4,
                })
              )
            );
            gyroRing.position.y = topHeight + 0.45;
            gyroRing.rotation.x = Math.PI * 0.42;
            riseGroup.add(gyroRing);
            rotatingArrays.push(gyroRing);

            // Soft Ascending Atmospheric Beam Core
            const beamGeo = trackGeo(new THREE.CylinderGeometry(0.16, 0.42, 4.2, 24, 1, true));
            const beamMat = trackMat(
              new THREE.ShaderMaterial({
                transparent: true,
                depthWrite: false,
                side: THREE.DoubleSide,
                blending: THREE.AdditiveBlending,
                uniforms: {
                  uColor: { value: new THREE.Color(pal.glow) },
                },
                vertexShader: `
                  varying vec2 vUv;
                  void main() {
                    vUv = uv;
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                  }
                `,
                fragmentShader: `
                  uniform vec3 uColor;
                  varying vec2 vUv;
                  void main() {
                    float fade = pow(1.0 - vUv.y, 1.8) * smoothstep(0.0, 0.12, vUv.y);
                    gl_FragColor = vec4(uColor, fade * 0.22);
                  }
                `,
              })
            );
            const beamMesh = new THREE.Mesh(beamGeo, beamMat);
            beamMesh.position.y = topHeight + 2.1;
            riseGroup.add(beamMesh);
          } else if (h >= 3.0) {
            // Architectural HVAC Rooftop ChillerLouvers & Helipad Beacon Ring
            const hvac = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(pentW * 0.42, 0.14, pentW * 0.28)),
              darkMetalMat
            );
            hvac.position.set(-pentW * 0.2, topHeight + 0.07, -pentW * 0.18);
            riseGroup.add(hvac);
          }

          if (isHero || h >= 3.2 || isActiveRecent) {
            const spireH = isHero ? 1.05 : 0.62;
            const spire = new THREE.Mesh(
              trackGeo(new THREE.CylinderGeometry(0.014, 0.032, spireH, 8)),
              darkMetalMat
            );
            spire.position.set(pentW * 0.22, topHeight + spireH / 2, pentW * 0.22);
            riseGroup.add(spire);

            if (isHero) {
              const spire2 = new THREE.Mesh(spire.geometry, darkMetalMat);
              spire2.scale.y = 0.72;
              spire2.position.set(-pentW * 0.22, topHeight + (spireH * 0.72) / 2, -pentW * 0.22);
              riseGroup.add(spire2);
            }

            const beacon = new THREE.Mesh(
              trackGeo(new THREE.SphereGeometry(0.048, 8, 8)),
              trackMat(new THREE.MeshBasicMaterial({ color: pal.edge }))
            );
            beacon.position.set(pentW * 0.22, topHeight + spireH + 0.03, pentW * 0.22);
            riseGroup.add(beacon);
            if (isActiveRecent || isHero) {
              beacons.push({ mesh: beacon, phase: seed % 100 });
            }
            topHeight += spireH;
          }
        }
      }

      const haloGroup = new THREE.Group();
      const ringMat1 = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#7DD3FC',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.75,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const ring1 = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(w * 0.74, w * 0.85, 48)),
        ringMat1
      );
      ring1.rotation.x = -Math.PI / 2;
      ring1.position.y = 0.285;
      haloGroup.add(ring1);

      const ringMat2 = trackMat(
        new THREE.MeshBasicMaterial({
          color: '#38BDF8',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.32,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        })
      );
      const ring2 = new THREE.Mesh(
        trackGeo(new THREE.RingGeometry(w * 1.06, w * 1.16, 48)),
        ringMat2
      );
      ring2.rotation.x = -Math.PI / 2;
      ring2.position.y = 0.28;
      haloGroup.add(ring2);

      haloGroup.visible = false;
      group.add(haloGroup);

      scene.add(group);
      hitMeshes.push(hitMesh);

      const radialDist = Math.hypot(px, pz);

      return {
        id,
        group,
        riseGroup,
        riseDelay: Math.min(0.45, radialDist * 0.022),
        hitMesh,
        haloGroup,
        topAnchor: new THREE.Vector3(px, topHeight + 0.55, pz),
        focusPoint: new THREE.Vector3(px, Math.min(h * 0.55, 5), pz),
        cameraOffset: new THREE.Vector3(7.2, Math.max(5.5, h * 0.65), 7.6),
      };
    };

    const buildRoundedBoard = (
      boardW: number,
      boardD: number,
      positions: { x: number; z: number; color: string }[],
      links: { x1: number; z1: number; x2: number; z2: number; color: string }[]
    ) => {
      const shape = createRoundedBoardShape(boardW, boardD, 1.8);
      const boardGeo = trackGeo(
        new THREE.ExtrudeGeometry(shape, {
          depth: 0.75,
          bevelEnabled: true,
          bevelThickness: 0.25,
          bevelSize: 0.25,
          bevelSegments: 4,
        })
      );
      boardGeo.rotateX(Math.PI / 2);

      const boardMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: theme.isLight ? '#CBD5E1' : '#090D16',
          roughness: 0.22,
          metalness: 0.82,
        })
      );
      const boardMesh = new THREE.Mesh(boardGeo, boardMat);
      boardMesh.position.y = 0;
      boardMesh.castShadow = true;
      boardMesh.receiveShadow = true;
      scene.add(boardMesh);

      // Machined lower aluminum chassis tray beneath board
      const underShape = createRoundedBoardShape(boardW - 1.4, boardD - 1.4, 1.2);
      const underGeo = trackGeo(
        new THREE.ExtrudeGeometry(underShape, { depth: 0.35, bevelEnabled: false })
      );
      underGeo.rotateX(Math.PI / 2);
      const underMesh = new THREE.Mesh(
        underGeo,
        trackMat(new THREE.MeshStandardMaterial({ color: '#050810', roughness: 0.5, metalness: 0.9 }))
      );
      underMesh.position.y = -0.82;
      underMesh.castShadow = true;
      scene.add(underMesh);

      // Studio cyclorama desk surface underneath receiving soft grounded shadow
      const floorGeo = trackGeo(new THREE.PlaneGeometry(240, 240));
      const floorMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: bgHex,
          roughness: 0.92,
          metalness: 0.05,
        })
      );
      const studioFloor = new THREE.Mesh(floorGeo, floorMat);
      studioFloor.rotation.x = -Math.PI / 2;
      studioFloor.position.y = -1.6;
      studioFloor.receiveShadow = true;
      scene.add(studioFloor);

      // 4 Machined Titanium Corner Stand-Off Pins + Chamfer Edge Brackets
      const boltGeo = trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.14, 6));
      const boltMat = trackMat(
        new THREE.MeshStandardMaterial({ color: '#64748B', roughness: 0.22, metalness: 0.92 })
      );
      const bx = boardW / 2 - 1.1;
      const bz = boardD / 2 - 1.1;
      [
        [-bx, -bz],
        [bx, -bz],
        [-bx, bz],
        [bx, bz],
      ].forEach(([cx, cz]) => {
        const bolt = new THREE.Mesh(boltGeo, boltMat);
        bolt.position.set(cx, 0.3, cz);
        scene.add(bolt);
      });

      // Subtle Under-Chassis Ambient Floor Sheen Pool
      if (!theme.isLight) {
        const floorPool = new THREE.Mesh(
          trackGeo(new THREE.PlaneGeometry(boardW * 1.45, boardD * 1.45)),
          trackMat(
            new THREE.MeshBasicMaterial({
              map: glowPoolTextures.blue,
              transparent: true,
              opacity: 0.14,
              blending: THREE.AdditiveBlending,
              depthWrite: false,
            })
          )
        );
        floorPool.rotation.x = -Math.PI / 2;
        floorPool.position.y = -1.58;
        scene.add(floorPool);
      }

      // Micro-Data Pulses gliding along Orthogonal PCB Traces
      if (!theme.isLight && links.length > 0) {
        const pktGeo = trackGeo(new THREE.SphereGeometry(0.075, 8, 8));
        links.slice(0, 18).forEach((l, idx) => {
          const pktMat = trackMat(
            new THREE.MeshBasicMaterial({
              color: l.color,
              transparent: true,
              opacity: 0.85,
            })
          );
          const pkt = new THREE.Mesh(pktGeo, pktMat);
          pkt.position.set(l.x1, 0.29, l.z1);
          scene.add(pkt);
          boardPackets.push({
            mesh: pkt,
            x1: l.x1,
            z1: l.z1,
            x2: l.x2,
            z2: l.z2,
            progress: (idx * 0.19) % 1,
            speed: 0.22 + (idx % 3) * 0.08,
          });
        });
      }

      // Glossy Top Plate with Emissive, Bump & Roughness Maps (Real Physical PCB Relief!)
      const { diffuse, emissive, bump, roughness } = createCircuitBoardTextures(
        boardW,
        boardD,
        positions,
        links,
        theme.isLight
      );
      trackTex(diffuse);
      trackTex(emissive);
      trackTex(bump);
      trackTex(roughness);

      const topShape = createRoundedBoardShape(boardW - 0.28, boardD - 0.28, 1.6);
      const topGeo = trackGeo(new THREE.ShapeGeometry(topShape));
      topGeo.rotateX(-Math.PI / 2);
      const uvAttr = topGeo.attributes.uv;
      const posAttr = topGeo.attributes.position;
      for (let i = 0; i < posAttr.count; i++) {
        const vx = posAttr.getX(i);
        const vz = posAttr.getZ(i);
        uvAttr.setXY(i, (vx + boardW / 2) / boardW, 1 - (vz + boardD / 2) / boardD);
      }

      const topMat = trackMat(
        new THREE.MeshPhysicalMaterial({
          map: diffuse,
          emissive: new THREE.Color('#FFFFFF'),
          emissiveMap: emissive,
          emissiveIntensity: theme.isLight ? 0.2 : 0.54,
          bumpMap: bump,
          bumpScale: 0.045,
          roughnessMap: roughness,
          roughness: 0.92,
          metalness: 0.74,
          clearcoat: theme.isLight ? 0.35 : 0.92,
          clearcoatRoughness: 0.12,
          envMapIntensity: 1.55,
        })
      );
      const topPlate = new THREE.Mesh(topGeo, topMat);
      topPlate.position.y = 0.26;
      topPlate.receiveShadow = true;
      scene.add(topPlate);

      const ledMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: theme.accentHex,
          emissive: new THREE.Color(theme.beaconHex),
          emissiveIntensity: 1.15,
          roughness: 0.15,
        })
      );
      const stripLen = Math.min(7, boardW * 0.24);
      const frontStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(stripLen, 0.08, 0.08)), ledMat);
      frontStrip.position.set(0, -0.35, boardD / 2 + 0.24);
      scene.add(frontStrip);

      const rightStrip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.08, 0.08, stripLen)), ledMat);
      rightStrip.position.set(boardW / 2 + 0.24, -0.35, 0);
      scene.add(rightStrip);
    };

    if (isInteriorMode && interiorGraph) {
      setDistrictBadges(
        interiorGraph.clusters.map((c) => ({
          id: c.id,
          title: c.title,
          accent: CLUSTER_PALETTES[c.tone].accent,
        }))
      );

      const scale = 0.032;
      const boardW = Math.max(26, interiorGraph.width * scale + 6);
      const boardD = Math.max(24, interiorGraph.height * scale + 6);
      const offsetX = interiorGraph.width / 2;
      const offsetZ = interiorGraph.height / 2;
      const to3DX = (x: number) => (x - offsetX) * scale;
      const to3DZ = (y: number) => (y - offsetZ) * scale;

      const nodePositions: { x: number; z: number; color: string; id: string }[] = [];
      const traceLinks: { x1: number; z1: number; x2: number; z2: number; color: string }[] = [];

      interiorGraph.nodes.forEach((node) => {
        const cluster = interiorGraph.clusters.find((c) => c.id === node.clusterId);
        const kind = classifyClusterColor(cluster?.tone || 'blue', node.files.length);
        nodePositions.push({
          id: node.id,
          x: to3DX(node.x + node.width / 2),
          z: to3DZ(node.y + node.height / 2),
          color: CUBE_PALETTES[kind].glow,
        });
      });

      interiorGraph.edges.forEach((e) => {
        const a = nodePositions.find((p) => p.id === e.from);
        const b = nodePositions.find((p) => p.id === e.to);
        if (a && b) {
          traceLinks.push({ x1: a.x, z1: a.z, x2: b.x, z2: b.z, color: a.color });
        }
      });

      buildRoundedBoard(boardW, boardD, nodePositions, traceLinks);

      interiorGraph.clusters.forEach((cluster) => {
        const pal = CLUSTER_PALETTES[cluster.tone];
        districtAnchors.push({
          id: cluster.id,
          title: cluster.title,
          accent: pal.accent,
          worldPos: new THREE.Vector3(
            to3DX(cluster.x + cluster.width / 2),
            0.5,
            to3DZ(cluster.y + cluster.height) + 0.5
          ),
        });
      });

      const topMap = new Map<string, THREE.Vector3>();
      interiorGraph.nodes.forEach((node, idx) => {
        const cluster = interiorGraph.clusters.find((c) => c.id === node.clusterId);
        const kind = classifyClusterColor(cluster?.tone || 'blue', node.files.length);
        const mx = to3DX(node.x + node.width / 2);
        const mz = to3DZ(node.y + node.height / 2);
        const h = Math.max(1.4, Math.min(6.4, 1.4 + Math.log2(node.files.length + 1) * 1.1));
        const w = Math.max(1.5, Math.min(2.2, 1.5 + Math.log10(node.files.length + 1) * 0.4));

        const built = buildCrystalTower(
          node.id,
          mx,
          mz,
          w,
          h,
          kind,
          hashStr(node.id),
          { moduleId: node.id },
          idx === 0,
          idx < 3
        );
        topMap.set(node.id, built.topAnchor.clone());
        towers.push({ ...built, moduleNode: node, palette: kind });
      });

      interiorGraph.edges.forEach((edge, idx) => {
        const fromPos = topMap.get(edge.from);
        const toPos = topMap.get(edge.to);
        if (!fromPos || !toPos) return;
        const mid = fromPos.clone().lerp(toPos, 0.5);
        mid.y += Math.max(1.5, fromPos.distanceTo(toPos) * 0.25);
        const curve = new THREE.QuadraticBezierCurve3(fromPos, mid, toPos);
        const tubeMat = trackMat(
          new THREE.MeshBasicMaterial({ color: '#7DD3FC', transparent: true, opacity: 0.42 })
        );
        scene.add(new THREE.Mesh(trackGeo(new THREE.TubeGeometry(curve, 24, 0.036, 6, false)), tubeMat));

        const pMesh = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(0.12, 8, 8)),
          trackMat(new THREE.MeshBasicMaterial({ color: '#FFFFFF' }))
        );
        scene.add(pMesh);
        conduitAnims.push({
          fromId: edge.from,
          toId: edge.to,
          curve,
          tubeMat,
          pulses: [{ mesh: pMesh, offset: (idx * 0.25) % 1, speed: 0.36 }],
        });
      });
    } else if (viewMode === 'city') {
      setDistrictBadges([]);
      const visibleRepos = repos.slice(0, 36);
      const spacing = 3.8;
      const gridSpan = Math.max(5, Math.ceil(Math.sqrt(Math.max(1, visibleRepos.length))));
      const boardSize = gridSpan * spacing + 4.5;

      const towerCoords: { repo: GitHubRepo; x: number; z: number; kind: CubePaletteKind }[] =
        visibleRepos.map((repo, idx) => {
          const { gx, gz } = computeSpiralCoordinates(idx);
          return {
            repo,
            x: gx * spacing,
            z: gz * spacing,
            kind: classifyRepoColor(repo),
          };
        });

      const traceLinks: { x1: number; z1: number; x2: number; z2: number; color: string }[] = [];
      for (let i = 1; i < towerCoords.length; i++) {
        const prev = towerCoords[Math.max(0, i - 1)];
        const curr = towerCoords[i];
        if (!curr.repo.archived) {
          traceLinks.push({
            x1: prev.x,
            z1: prev.z,
            x2: curr.x,
            z2: curr.z,
            color: CUBE_PALETTES[curr.kind].glow,
          });
        }
      }

      buildRoundedBoard(
        boardSize,
        boardSize,
        towerCoords.map((t) => ({ x: t.x, z: t.z, color: CUBE_PALETTES[t.kind].glow })),
        traceLinks
      );

      towerCoords.forEach((tc, idx) => {
        const starScore = Math.log10(tc.repo.stargazers_count + 1);
        const isHero = idx === 0;
        const h = tc.repo.archived
          ? 1.1
          : Math.max(1.35, Math.min(7.8, (isHero ? 2.6 : 1.35) + starScore * 1.15));
        const w = Math.max(1.4, Math.min(2.1, 1.45 + Math.log10(tc.repo.forks_count + 1) * 0.18));
        const isActiveRecent =
          !tc.repo.archived &&
          Date.now() - new Date(tc.repo.pushed_at).getTime() < 30 * 86_400_000;

        const built = buildCrystalTower(
          String(tc.repo.id),
          tc.x,
          tc.z,
          w,
          h,
          tc.kind,
          tc.repo.id,
          { repoId: tc.repo.id },
          isHero,
          isActiveRecent
        );
        towers.push({ ...built, repo: tc.repo, palette: tc.kind });
      });
    } else {
      // CELESTIAL ORRERY WITH ANIMATED SOLAR PLASMA SHADER & SATURN RINGS
      setDistrictBadges([]);
      const visibleRepos = repos.slice(0, 36);
      coreStarGroup = new THREE.Group();
      solarShaderUniforms = { uTime: { value: 0 } };

      const coreMesh = new THREE.Mesh(
        trackGeo(new THREE.SphereGeometry(2.35, 48, 48)),
        trackMat(
          new THREE.ShaderMaterial({
            uniforms: {
              uTime: solarShaderUniforms.uTime,
              uCoreColor: { value: new THREE.Color('#38BDF8') },
              uHotColor: { value: new THREE.Color('#E0F2FE') },
            },
            vertexShader: `
              varying vec3 vNormal;
              varying vec3 vPos;
              void main() {
                vNormal = normalize(normalMatrix * normal);
                vPos = position;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: `
              uniform float uTime;
              uniform vec3 uCoreColor;
              uniform vec3 uHotColor;
              varying vec3 vNormal;
              varying vec3 vPos;
              void main() {
                float rim = 1.0 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0);
                float wave = sin(vPos.x * 3.0 + uTime * 2.0) * cos(vPos.y * 3.0 - uTime * 1.6) * 0.5 + 0.5;
                vec3 col = mix(uCoreColor * 0.75, uHotColor, wave * 0.45 + pow(rim, 2.0) * 0.85);
                gl_FragColor = vec4(col, 1.0);
              }
            `,
          })
        )
      );
      coreStarGroup.add(coreMesh);

      const haloSprite = new THREE.Sprite(
        trackMat(
          new THREE.SpriteMaterial({
            map: trackTex(createSoftHaloTexture('#38BDF8')),
            transparent: true,
            opacity: 0.72,
            depthWrite: false,
          })
        )
      );
      haloSprite.scale.set(9.8, 9.8, 1);
      coreStarGroup.add(haloSprite);

      // Astrolabe Rings around Core Star
      const gyro1 = new THREE.Mesh(
        trackGeo(new THREE.TorusGeometry(3.8, 0.03, 8, 72)),
        trackMat(new THREE.MeshBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.4 }))
      );
      gyro1.rotation.x = Math.PI * 0.36;
      coreStarGroup.add(gyro1);
      scene.add(coreStarGroup);

      visibleRepos.forEach((repo, idx) => {
        const kind = classifyRepoColor(repo);
        const pal = CUBE_PALETTES[kind];
        const orbitRadius = 7.4 + idx * 1.15;
        const orbitAngle = idx * 1.38;
        const orbitSpeed = Math.max(0.032, 0.2 / (1 + idx * 0.16));
        const orbitTiltX = ((idx % 5) - 2) * 0.075;
        const orbitTiltZ = (((idx + 2) % 5) - 2) * 0.055;

        const orbitPoints: THREE.Vector3[] = [];
        for (let s = 0; s <= 80; s++) {
          const a = (s / 80) * Math.PI * 2;
          const v = new THREE.Vector3(Math.cos(a) * orbitRadius, 0, Math.sin(a) * orbitRadius);
          v.applyEuler(new THREE.Euler(orbitTiltX, 0, orbitTiltZ));
          orbitPoints.push(v);
        }
        scene.add(
          new THREE.Line(
            trackGeo(new THREE.BufferGeometry().setFromPoints(orbitPoints)),
            trackMat(
              new THREE.LineBasicMaterial({ color: '#1E3A5F', transparent: true, opacity: 0.45 })
            )
          )
        );

        const group = new THREE.Group();
        const r = Math.max(0.55, Math.min(1.7, 0.55 + Math.log10(repo.stargazers_count + 1) * 0.25));
        const pTex = pal.isDark ? null : trackTex(createPlanetTexture(pal.glow, theme.isLight, repo.id));
        const hitMesh = new THREE.Mesh(
          trackGeo(new THREE.SphereGeometry(r, 28, 28)),
          trackMat(
            new THREE.MeshPhysicalMaterial({
              color: pal.isDark ? pal.shell : '#FFFFFF',
              map: pTex,
              emissive: new THREE.Color(pal.glow),
              emissiveIntensity: pal.isDark ? 0.08 : 0.35,
              roughness: 0.22,
              clearcoat: 0.85,
              transparent: !pal.isDark,
              opacity: pal.isDark ? 1 : 0.92,
            })
          )
        );
        hitMesh.userData = { repoId: repo.id };
        group.add(hitMesh);

        // Saturn Ring on Prominent Repos
        if (!pal.isDark && (repo.forks_count >= 25 || repo.stargazers_count >= 400)) {
          const sat = new THREE.Mesh(
            trackGeo(new THREE.RingGeometry(r * 1.45, r * 1.95, 40)),
            trackMat(
              new THREE.MeshBasicMaterial({
                color: pal.edge,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: 0.32,
              })
            )
          );
          sat.rotation.x = Math.PI * 0.42;
          group.add(sat);
        }

        // Orbiting Topic Moons
        const moons: TowerItem['moons'] = [];
        const tCount = Math.min(4, repo.topics?.length || 0);
        for (let m = 0; m < tCount; m++) {
          const moonMesh = new THREE.Mesh(
            trackGeo(new THREE.SphereGeometry(0.13, 10, 10)),
            trackMat(new THREE.MeshBasicMaterial({ color: pal.edge }))
          );
          const mr = r + 0.65 + m * 0.3;
          const ma = m * 1.7;
          moonMesh.position.set(Math.cos(ma) * mr, 0.12, Math.sin(ma) * mr);
          group.add(moonMesh);
          moons.push({ mesh: moonMesh, radius: mr, angle: ma, speed: 0.9 + m * 0.3 });
        }

        const haloGroup = new THREE.Group();
        const ring = new THREE.Mesh(
          trackGeo(new THREE.RingGeometry(r * 1.35, r * 1.5, 32)),
          trackMat(
            new THREE.MeshBasicMaterial({
              color: '#7DD3FC',
              side: THREE.DoubleSide,
              transparent: true,
              opacity: 0.9,
              blending: THREE.AdditiveBlending,
            })
          )
        );
        ring.rotation.x = Math.PI / 2;
        haloGroup.add(ring);
        haloGroup.visible = false;
        group.add(haloGroup);

        const initialPos = new THREE.Vector3(
          Math.cos(orbitAngle) * orbitRadius,
          0,
          Math.sin(orbitAngle) * orbitRadius
        ).applyEuler(new THREE.Euler(orbitTiltX, 0, orbitTiltZ));
        group.position.copy(initialPos);
        scene.add(group);
        hitMeshes.push(hitMesh);

        towers.push({
          id: String(repo.id),
          repo,
          palette: kind,
          group,
          riseGroup: group,
          riseDelay: 0,
          hitMesh,
          haloGroup,
          topAnchor: new THREE.Vector3(0, r + 0.6, 0),
          focusPoint: initialPos.clone(),
          cameraOffset: new THREE.Vector3(4.5, 3.6, 6.2),
          orbitRadius,
          orbitAngle,
          orbitSpeed,
          orbitTiltX,
          orbitTiltZ,
          moons,
        });
      });
    }

    const resolveCalloutTower = (): TowerItem | undefined => {
      const targetId = isInteriorMode
        ? selectedModuleId
        : highlightedRepoId
        ? String(highlightedRepoId)
        : selectedRepoId
        ? String(selectedRepoId)
        : towers[0]?.id;
      return towers.find((t) => t.id === targetId) || towers[0];
    };

    const initialCallout = resolveCalloutTower();
    if (initialCallout?.repo) {
      setCalloutItem({ kind: 'repo', repo: initialCallout.repo });
    } else if (initialCallout?.moduleNode) {
      setCalloutItem({ kind: 'module', node: initialCallout.moduleNode });
    } else {
      setCalloutItem(null);
    }

    if (!isInteriorMode) {
      setLandmarkBadges(
        towers
          .slice(0, 8)
          .filter((t) => Boolean(t.repo))
          .map((t) => ({
            id: t.id,
            label: t.repo!.name,
            accent: CUBE_PALETTES[t.palette].glow,
          }))
      );
    } else {
      setLandmarkBadges([]);
    }

    let glideActive = isInteriorMode;
    const glideCamTarget = initVecs.pos.clone();
    const glideLookTarget = initVecs.target.clone();

    const flyToId = (id: string) => {
      const t = towers.find((item) => item.id === id);
      if (!t) return;
      const wp = t.group.position.clone();
      const targetFocus =
        viewMode === 'galaxy' && !isInteriorMode
          ? wp.clone()
          : new THREE.Vector3(wp.x, t.focusPoint.y, wp.z);
      glideLookTarget.copy(targetFocus);
      glideCamTarget.copy(targetFocus).add(t.cameraOffset);
      glideActive = true;
    };

    const applyPreset = (preset: CameraPreset) => {
      const vecs = getPresetVectors(preset);
      glideLookTarget.copy(vecs.target);
      glideCamTarget.copy(vecs.pos);
      glideActive = true;
    };

    const capturePng = () => {
      composer.render();
      const url = renderer.domElement.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download = `${interiorRepo ? interiorRepo.name : user.login}-repoverse-3d.png`;
      a.click();
    };

    engineRef.current = { flyToId, applyPreset, capturePng };

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downPos = { x: 0, y: 0 };
    let hoveredTowerId: string | null = null;

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    };

    const handlePointerDown = (e: PointerEvent) => {
      downPos = { x: e.clientX, y: e.clientY };
      glideActive = false;
      onStopModesRef.current?.();
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);

      if (hits.length > 0) {
        const ud = hits[0].object.userData as { repoId?: number; moduleId?: string };
        const id = ud.moduleId || (ud.repoId ? String(ud.repoId) : null);
        if (id && hoveredTowerId !== id) {
          hoveredTowerId = id;
          sfx.play('hover');
          const found = towers.find((t) => t.id === id);
          if (found?.repo) setCalloutItem({ kind: 'repo', repo: found.repo });
          else if (found?.moduleNode) setCalloutItem({ kind: 'module', node: found.moduleNode });
        }
        renderer.domElement.style.cursor = 'pointer';
        return;
      }

      if (hoveredTowerId !== null) {
        hoveredTowerId = null;
        renderer.domElement.style.cursor = 'grab';
      }
    };

    const handlePointerUp = (e: PointerEvent) => {
      const dist = Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y);
      if (dist > 7) return;
      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(hitMeshes, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData as { repoId?: number; moduleId?: string };
        if (ud.moduleId) {
          const t = towers.find((item) => item.id === ud.moduleId);
          if (t?.moduleNode) {
            sfx.play('click');
            flyToId(t.id);
            setCalloutItem({ kind: 'module', node: t.moduleNode });
            onSelectModuleRef.current?.(t.moduleNode);
          }
        } else if (ud.repoId) {
          const t = towers.find((item) => item.id === String(ud.repoId));
          if (t?.repo) {
            const isTouch = e.pointerType === 'touch' || window.innerWidth < 768;
            if (isTouch && onHighlightRepoRef.current && String(activeHighlightIdRef.current) !== t.id) {
              sfx.play('hover');
              setCalloutItem({ kind: 'repo', repo: t.repo });
              onHighlightRepoRef.current(t.repo);
            } else {
              sfx.play('scan');
              setCalloutItem({ kind: 'repo', repo: t.repo });
              onSelectRepoRef.current(t.repo);
            }
          }
        }
      }
    };

    const handleWheel = () => {
      glideActive = false;
    };

    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';
    domEl.addEventListener('pointerdown', handlePointerDown);
    domEl.addEventListener('pointermove', handlePointerMove);
    domEl.addEventListener('pointerup', handlePointerUp);
    domEl.addEventListener('wheel', handleWheel, { passive: true });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(100, entry.contentRect.width);
        const h = Math.max(100, entry.contentRect.height);
        const asp = w / h;
        camera.fov = asp < 0.8 ? 46 : 38;
        camera.aspect = asp;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
        bloomPass.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let animId = 0;
    const clock = new THREE.Clock();
    const projVec = new THREE.Vector3();
    let frameCounter = 0;
    let fpsTimer = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, clock.getDelta());
      const elapsed = clock.elapsedTime;

      frameCounter++;
      fpsTimer += dt;
      if (fpsTimer >= 0.75) {
        onFpsRef.current?.(Math.min(60, Math.round(frameCounter / fpsTimer)));
        frameCounter = 0;
        fpsTimer = 0;
      }

      if (coreStarGroup) coreStarGroup.rotation.y += dt * 0.2;
      if (solarShaderUniforms) solarShaderUniforms.uTime.value = elapsed;
      if (bokehUniforms) bokehUniforms.uTime.value = elapsed;

      for (const arr of rotatingArrays) {
        arr.rotation.y += dt * 0.75;
      }

      for (const b of beacons) {
        const pulse = 0.75 + Math.sin(elapsed * 3.0 + b.phase) * 0.35;
        b.mesh.scale.setScalar(pulse);
      }

      for (const pkt of boardPackets) {
        pkt.progress = (pkt.progress + dt * pkt.speed) % 1;
        const t = pkt.progress;
        const midZ = (pkt.z1 + pkt.z2) / 2;
        if (t < 0.33) {
          const u = t / 0.33;
          pkt.mesh.position.set(pkt.x1, 0.29, THREE.MathUtils.lerp(pkt.z1, midZ, u));
        } else if (t < 0.67) {
          const u = (t - 0.33) / 0.34;
          pkt.mesh.position.set(THREE.MathUtils.lerp(pkt.x1, pkt.x2, u), 0.29, midZ);
        } else {
          const u = (t - 0.67) / 0.33;
          pkt.mesh.position.set(pkt.x2, 0.29, THREE.MathUtils.lerp(midZ, pkt.z2, u));
        }
      }

      if (flythroughRef.current) {
        const ang = elapsed * 0.24;
        camera.position.set(Math.cos(ang) * 20, 9.5 + Math.sin(elapsed * 0.4) * 2.5, Math.sin(ang) * 20);
        controls.target.set(Math.cos(ang + 0.6) * 4, 1.5, Math.sin(ang + 0.6) * 4);
      }

      controls.autoRotate = autoOrbitRef.current;

      const activeId =
        hoveredTowerId ||
        (activeHighlightIdRef.current !== null ? String(activeHighlightIdRef.current) : null) ||
        towers[0]?.id;

      for (const t of towers) {
        // Staggered architectural rise-out-of-board entrance
        if (t.riseGroup !== t.group && t.riseGroup.scale.y < 1) {
          const localTime = Math.max(0, elapsed - t.riseDelay);
          const progress = Math.min(1, localTime / 0.72);
          const eased = 1 - Math.pow(1 - progress, 3);
          t.riseGroup.scale.y = Math.max(0.02, eased);
        }

        t.haloGroup.visible = t.id === activeId;
        if (t.haloGroup.visible) {
          t.haloGroup.rotation.y += dt * 0.7;
          centerLight.position.x = THREE.MathUtils.lerp(centerLight.position.x, t.group.position.x, 0.08);
          centerLight.position.z = THREE.MathUtils.lerp(centerLight.position.z, t.group.position.z, 0.08);
        }

        if (viewMode === 'galaxy' && !isInteriorMode && t.orbitRadius !== undefined && t.orbitAngle !== undefined) {
          t.orbitAngle += dt * (t.orbitSpeed || 0.08);
          const pos = new THREE.Vector3(
            Math.cos(t.orbitAngle) * t.orbitRadius,
            0,
            Math.sin(t.orbitAngle) * t.orbitRadius
          ).applyEuler(new THREE.Euler(t.orbitTiltX || 0, 0, t.orbitTiltZ || 0));
          t.group.position.copy(pos);
          if (t.moons) {
            for (const m of t.moons) {
              m.angle += dt * m.speed;
              m.mesh.position.x = Math.cos(m.angle) * m.radius;
              m.mesh.position.z = Math.sin(m.angle) * m.radius;
            }
          }
        }
      }

      for (const c of conduitAnims) {
        const connected = activeId && (c.fromId === activeId || c.toId === activeId);
        c.tubeMat.opacity = connected ? 0.92 : 0.35;
        for (const p of c.pulses) {
          p.offset = (p.offset + dt * p.speed * (connected ? 1.7 : 1)) % 1;
          c.curve.getPointAt(p.offset, p.mesh.position);
        }
      }

      if (activeId) {
        const activeTower = towers.find((t) => t.id === activeId);
        if (activeTower) {
          const cw = container.clientWidth || 800;
          const ch = container.clientHeight || 600;
          const worldPt =
            viewMode === 'galaxy' && !isInteriorMode
              ? activeTower.group.position.clone().add(activeTower.topAnchor)
              : activeTower.topAnchor.clone();
          projVec.copy(worldPt).project(camera);
          if (projVec.z > 1) {
            if (calloutRef.current) calloutRef.current.style.opacity = '0';
            if (mobileCalloutRef.current) mobileCalloutRef.current.style.opacity = '0';
          } else {
            const rawX = (projVec.x * 0.5 + 0.5) * cw;
            const rawY = (-projVec.y * 0.5 + 0.5) * ch;
            if (calloutRef.current) {
              const sx = Math.max(130, Math.min(cw - 130, rawX));
              const sy = Math.max(90, Math.min(ch - 70, rawY));
              calloutRef.current.style.opacity = '1';
              calloutRef.current.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
            if (mobileCalloutRef.current) {
              const mx = Math.max(88, Math.min(cw - 88, rawX));
              const my = Math.max(100, Math.min(ch - 158, rawY));
              mobileCalloutRef.current.style.opacity = '1';
              mobileCalloutRef.current.style.transform = `translate3d(${mx.toFixed(1)}px, ${my.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
        }
      }

      if (!isInteriorMode && showMobileLabelsRef.current) {
        const cw = container.clientWidth || 800;
        const ch = container.clientHeight || 600;
        for (const t of towers.slice(0, 8)) {
          const el = landmarkLabelRefs.current[t.id];
          if (!el) continue;
          if (t.id === activeId) {
            el.style.opacity = '0';
            continue;
          }
          const wp =
            viewMode === 'galaxy'
              ? t.group.position.clone().add(t.topAnchor)
              : t.topAnchor.clone();
          projVec.copy(wp).project(camera);
          if (projVec.z > 1) {
            el.style.opacity = '0';
          } else {
            const lx = (projVec.x * 0.5 + 0.5) * cw;
            const ly = (-projVec.y * 0.5 + 0.5) * ch;
            if (lx < 40 || lx > cw - 40 || ly < 88 || ly > ch - 148) {
              el.style.opacity = '0';
            } else {
              el.style.opacity = '0.92';
              el.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0) translate(-50%, -100%)`;
            }
          }
        }
      }

      if (districtAnchors.length > 0) {
        const cw = container.clientWidth || 800;
        const ch = container.clientHeight || 600;
        for (const anchor of districtAnchors) {
          const el = districtLabelRefs.current[anchor.id];
          if (!el) continue;
          projVec.copy(anchor.worldPos).project(camera);
          if (projVec.z > 1) {
            el.style.opacity = '0';
          } else {
            const sx = (projVec.x * 0.5 + 0.5) * cw;
            const sy = (-projVec.y * 0.5 + 0.5) * ch;
            el.style.opacity = '1';
            el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -50%)`;
          }
        }
      }

      if (glideActive) {
        camera.position.lerp(glideCamTarget, 0.065);
        controls.target.lerp(glideLookTarget, 0.08);
        if (
          camera.position.distanceTo(glideCamTarget) < 0.15 &&
          controls.target.distanceTo(glideLookTarget) < 0.1
        ) {
          glideActive = false;
        }
      }

      controls.update();
      composer.render();
    };

    animate();

    return () => {
      cancelAnimationFrame(animId);
      resizeObserver.disconnect();
      domEl.removeEventListener('pointerdown', handlePointerDown);
      domEl.removeEventListener('pointermove', handlePointerMove);
      domEl.removeEventListener('pointerup', handlePointerUp);
      domEl.removeEventListener('wheel', handleWheel);
      controls.dispose();
      bloomPass.dispose();
      composer.dispose();
      envRT.dispose();
      roomEnv.dispose();
      pmrem.dispose();
      disposableGeos.forEach((g) => g.dispose());
      disposableMats.forEach((m) => m.dispose());
      disposableTexs.forEach((t) => t.dispose());
      renderer.dispose();
      engineRef.current = null;
    };
  }, [user.login, repos, viewMode, themeId, isInteriorMode, interiorRepo?.full_name, interiorGraph]);

  useEffect(() => {
    const id = isInteriorMode
      ? selectedModuleId || null
      : highlightedRepoId
      ? String(highlightedRepoId)
      : selectedRepoId
      ? String(selectedRepoId)
      : null;
    activeHighlightIdRef.current = id;

    if (id) {
      if (isInteriorMode && interiorGraph) {
        const mod = interiorGraph.nodes.find((n) => n.id === id);
        if (mod) setCalloutItem({ kind: 'module', node: mod });
      } else {
        const repo = repos.find((r) => String(r.id) === id);
        if (repo) setCalloutItem({ kind: 'repo', repo });
      }
      engineRef.current?.flyToId(id);
    }
  }, [highlightedRepoId, selectedRepoId, selectedModuleId, isInteriorMode, repos, interiorGraph]);

  useEffect(() => {
    if (resetSignal > 0) engineRef.current?.applyPreset(cameraPreset);
  }, [resetSignal, cameraPreset]);

  useEffect(() => {
    engineRef.current?.applyPreset(cameraPreset);
  }, [cameraPreset]);

  useEffect(() => {
    if (snapshotSignal && snapshotSignal > 0) {
      engineRef.current?.capturePng();
    }
  }, [snapshotSignal]);

  useEffect(() => {
    if (isInteriorMode || !autoTour || repos.length === 0) return;
    let index = 0;
    const tourList = repos.slice(0, Math.min(12, repos.length));
    const pick = (r: GitHubRepo) => {
      activeHighlightIdRef.current = r.id;
      setCalloutItem({ kind: 'repo', repo: r });
      engineRef.current?.flyToId(String(r.id));
    };
    pick(tourList[0]);
    const timer = window.setInterval(() => {
      index = (index + 1) % tourList.length;
      pick(tourList[index]);
    }, 4200);
    return () => window.clearInterval(timer);
  }, [autoTour, repos, isInteriorMode]);

  return (
    <div className="relative w-full h-full overflow-hidden select-none">
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 52%, rgba(56, 189, 248, 0.11) 0%, rgba(4, 7, 15, 0) 64%)',
        }}
      />

      <div ref={containerRef} className="relative w-full h-full touch-none" />

      {isInteriorMode &&
        districtBadges.map((b) => (
          <div
            key={b.id}
            ref={(el) => {
              districtLabelRefs.current[b.id] = el;
            }}
            className="pointer-events-none absolute top-0 left-0 z-10 px-2 py-0.5 rounded bg-[#0D1320]/90 border border-white/15 font-mono text-[10px] font-medium tracking-wider text-slate-100 whitespace-nowrap shadow-md transition-opacity duration-150"
            style={{
              opacity: 0,
              borderLeftWidth: '3px',
              borderLeftColor: b.accent,
            }}
          >
            {b.title}
          </div>
        ))}

      {!isInteriorMode &&
        showMobileLabels &&
        landmarkBadges.map((b) => (
          <div
            key={b.id}
            ref={(el) => {
              landmarkLabelRefs.current[b.id] = el;
            }}
            className="md:hidden pointer-events-none absolute top-0 left-0 z-10 max-w-[104px] px-2 py-0.5 rounded-full bg-[#090F1D]/85 border border-white/15 font-mono text-[9.5px] text-slate-200 truncate shadow transition-opacity duration-150"
            style={{
              opacity: 0,
              borderLeftWidth: '2.5px',
              borderLeftColor: b.accent,
            }}
          >
            {b.label}
          </div>
        ))}

      {calloutItem && (
        <div
          ref={mobileCalloutRef}
          className="md:hidden pointer-events-none absolute top-0 left-0 z-20 max-w-[185px] px-2.5 py-1 rounded-full bg-[#09101E]/92 backdrop-blur-lg border border-sky-400/50 shadow-[0_10px_24px_rgba(0,0,0,0.65)] flex items-center gap-1.5 transition-opacity duration-150"
          style={{ opacity: 0 }}
        >
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor:
                calloutItem.kind === 'repo'
                  ? CUBE_PALETTES[classifyRepoColor(calloutItem.repo)].glow
                  : calloutItem.node.color,
            }}
          />
          <span className="text-[11px] font-semibold text-white truncate">
            {calloutItem.kind === 'repo' ? calloutItem.repo.name : calloutItem.node.label}
          </span>
          <span className="font-mono text-[10px] text-sky-300 shrink-0 tabular-nums">
            {calloutItem.kind === 'repo'
              ? `★${formatCompactNumber(calloutItem.repo.stargazers_count)}`
              : `${calloutItem.node.files.length}f`}
          </span>
        </div>
      )}

      {calloutItem && (
        <div
          ref={calloutRef}
          className="hidden md:block absolute top-0 left-0 z-20 w-[264px] p-3 rounded-xl bg-[#0F172A]/90 backdrop-blur-xl border border-sky-400/30 shadow-[0_18px_40px_rgba(0,0,0,0.68)] transition-opacity duration-150"
          style={{ opacity: 0 }}
        >
          {calloutItem.kind === 'repo' ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: CUBE_PALETTES[classifyRepoColor(calloutItem.repo)].glow }}
                  />
                  <span className="text-xs font-semibold text-white truncate">
                    {calloutItem.repo.name}
                  </span>
                </div>
                <a
                  href={calloutItem.repo.html_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-slate-400 hover:text-white"
                  title="Open on GitHub"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              <p className="mt-1 text-[11px] text-slate-400 line-clamp-1">
                {calloutItem.repo.description || `${calloutItem.repo.language || 'Source'} repository`}
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-300 tabular-nums">
                  ★ {formatCompactNumber(calloutItem.repo.stargazers_count)} · ⑂{' '}
                  {formatCompactNumber(calloutItem.repo.forks_count)} · {formatRepoSize(calloutItem.repo.size)}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sfx.play('scan');
                    onOpenRepoCodeRef.current(calloutItem.repo);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-[11px] font-medium text-sky-100 transition shrink-0"
                >
                  <Code2 className="w-3 h-3" />
                  View Code
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: calloutItem.node.color }}
                />
                <span className="text-xs font-semibold text-white truncate">
                  {calloutItem.node.label}
                </span>
              </div>
              <p className="mt-1 font-mono text-[10.5px] text-slate-400 truncate">
                {calloutItem.node.fileHint}
              </p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-slate-300">
                  {calloutItem.node.files.length} files mapped
                </span>
                <button
                  type="button"
                  onClick={() => {
                    sfx.play('click');
                    onSelectModuleRef.current?.(calloutItem.node);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-sky-500/25 hover:bg-sky-500/40 border border-sky-400/40 text-[11px] font-medium text-sky-100 transition shrink-0"
                >
                  <Code2 className="w-3 h-3" />
                  Inspect
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
