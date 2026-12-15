import { ThemeId } from '../types/github';

export interface SceneTheme {
  id: ThemeId;
  label: string;
  shortLabel: string;
  isLight: boolean;
  bgHex: string;
  fogHex: string;
  groundHex: string;
  gridHex: string;
  starColor: string;
  accentHex: string;
  accentSoft: string;
  accentBorder: string;
  wireframeMode: boolean;
  buildingBaseHex: string;
  beaconHex: string;
  coreStarHex: string;
  orbitRingHex: string;
}

export const SCENE_THEMES: Record<ThemeId, SceneTheme> = {
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian Studio',
    shortLabel: 'Obsidian',
    isLight: false,
    bgHex: '#0A0D12',
    fogHex: '#0A0D12',
    groundHex: '#0E1219',
    gridHex: '#1E2633',
    starColor: '#CBD5E1',
    accentHex: '#E2E8F0',
    accentSoft: 'rgba(226, 232, 240, 0.12)',
    accentBorder: 'rgba(226, 232, 240, 0.25)',
    wireframeMode: false,
    buildingBaseHex: '#181E29',
    beaconHex: '#F59E0B',
    coreStarHex: '#F59E0B',
    orbitRingHex: '#334155',
  },
  blueprint: {
    id: 'blueprint',
    label: 'Architectural Blueprint',
    shortLabel: 'Blueprint',
    isLight: false,
    bgHex: '#08162B',
    fogHex: '#08162B',
    groundHex: '#0B1D38',
    gridHex: '#1D4173',
    starColor: '#BAE6FD',
    accentHex: '#60A5FA',
    accentSoft: 'rgba(96, 165, 250, 0.14)',
    accentBorder: 'rgba(96, 165, 250, 0.34)',
    wireframeMode: true,
    buildingBaseHex: '#0F274B',
    beaconHex: '#93C5FD',
    coreStarHex: '#60A5FA',
    orbitRingHex: '#2563EB',
  },
  paper: {
    id: 'paper',
    label: 'Alabaster Paper',
    shortLabel: 'Daylight',
    isLight: true,
    bgHex: '#EAECEF',
    fogHex: '#EAECEF',
    groundHex: '#E2E5EA',
    gridHex: '#CBD2DC',
    starColor: '#64748B',
    accentHex: '#2563EB',
    accentSoft: 'rgba(37, 99, 235, 0.1)',
    accentBorder: 'rgba(37, 99, 235, 0.28)',
    wireframeMode: false,
    buildingBaseHex: '#F8FAFC',
    beaconHex: '#2563EB',
    coreStarHex: '#2563EB',
    orbitRingHex: '#94A3B8',
  },
  matrix: {
    id: 'matrix',
    label: 'Phosphor Slate',
    shortLabel: 'Phosphor',
    isLight: false,
    bgHex: '#060D0A',
    fogHex: '#060D0A',
    groundHex: '#091410',
    gridHex: '#163326',
    starColor: '#A7F3D0',
    accentHex: '#34D399',
    accentSoft: 'rgba(52, 211, 153, 0.13)',
    accentBorder: 'rgba(52, 211, 153, 0.3)',
    wireframeMode: false,
    buildingBaseHex: '#0F1F18',
    beaconHex: '#34D399',
    coreStarHex: '#10B981',
    orbitRingHex: '#065F46',
  },
};

export function applyThemeCssVars(themeId: ThemeId): void {
  const theme = SCENE_THEMES[themeId];
  const root = document.documentElement;
  root.style.setProperty('--rv-accent', theme.accentHex);
  root.style.setProperty('--rv-accent-soft', theme.accentSoft);
  root.style.setProperty('--rv-accent-border', theme.accentBorder);
  root.style.setProperty('--rv-bg', theme.bgHex);
}
