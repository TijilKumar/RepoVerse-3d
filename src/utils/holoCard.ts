import { DnaProfile, GitHubRepo, GitHubUser, ThemeId } from '../types/github';
import { formatCompactNumber, getLanguageColor } from './languages';
import { SCENE_THEMES } from './themes';

export interface HoloCardOptions {
  user: GitHubUser;
  repos: GitHubRepo[];
  dna: DnaProfile;
  themeId: ThemeId;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadAvatarImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2500);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

export async function renderHoloCardPng(opts: HoloCardOptions): Promise<string> {
  const { user, repos, dna, themeId } = opts;
  const theme = SCENE_THEMES[themeId];

  const W = 960;
  const H = 1320;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Background deep gradient
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, '#040711');
  bgGrad.addColorStop(0.5, theme.bgHex);
  bgGrad.addColorStop(1, '#020409');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Subtle ambient glow behind city
  const rad = ctx.createRadialGradient(W * 0.5, 420, 40, W * 0.5, 420, 480);
  rad.addColorStop(0, `${theme.accentHex}2A`);
  rad.addColorStop(1, 'transparent');
  ctx.fillStyle = rad;
  ctx.fillRect(0, 0, W, H);

  // Precision blueprint grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let x = 40; x < W; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 40; y < H; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Outer card frame
  roundRect(ctx, 28, 28, W - 56, H - 56, 28);
  ctx.strokeStyle = `${theme.accentHex}66`;
  ctx.lineWidth = 2;
  ctx.stroke();

  roundRect(ctx, 38, 38, W - 76, H - 76, 22);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Top telemetry header
  ctx.fillStyle = theme.accentHex;
  ctx.font = '600 18px "JetBrains Mono", monospace';
  ctx.fillText('REPOVERSE 3D // DEVELOPER HOLO-CARD', 68, 86);

  ctx.fillStyle = '#94A3B8';
  ctx.textAlign = 'right';
  ctx.fillText(`LVL ${dna.level} • ${theme.shortLabel.toUpperCase()}`, W - 68, 86);
  ctx.textAlign = 'left';

  // Avatar (with CORS-safe fallback initials)
  const avatarImg = await loadAvatarImage(user.avatar_url);
  const avX = 68;
  const avY = 122;
  const avSize = 112;

  ctx.save();
  roundRect(ctx, avX, avY, avSize, avSize, 22);
  ctx.clip();
  if (avatarImg) {
    try {
      ctx.drawImage(avatarImg, avX, avY, avSize, avSize);
    } catch {
      drawInitialsAvatar(ctx, avX, avY, avSize, user.login, theme.accentHex);
    }
  } else {
    drawInitialsAvatar(ctx, avX, avY, avSize, user.login, theme.accentHex);
  }
  ctx.restore();

  roundRect(ctx, avX, avY, avSize, avSize, 22);
  ctx.strokeStyle = theme.accentHex;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Developer Handle + Class
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '700 40px "Inter", system-ui, sans-serif';
  ctx.fillText(user.name || user.login, 206, 166);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '500 22px "JetBrains Mono", monospace';
  ctx.fillText(`@${user.login}`, 206, 202);

  // RPG Class pill
  const badgeText = `${dna.rpgClass.toUpperCase()} • LV.${dna.level}`;
  ctx.font = '600 17px "JetBrains Mono", monospace';
  const badgeW = ctx.measureText(badgeText).width + 32;
  roundRect(ctx, 206, 220, badgeW, 34, 8);
  ctx.fillStyle = `${theme.accentHex}24`;
  ctx.fill();
  ctx.strokeStyle = `${theme.accentHex}80`;
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = theme.accentHex;
  ctx.fillText(badgeText, 222, 243);

  // Isometric Cyber-City Mini-Visualization Box
  const cityBoxX = 68;
  const cityBoxY = 282;
  const cityBoxW = W - 136;
  const cityBoxH = 380;

  roundRect(ctx, cityBoxX, cityBoxY, cityBoxW, cityBoxH, 20);
  ctx.fillStyle = 'rgba(5, 10, 22, 0.85)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.1)';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Draw isometric skyline inside clipped city box
  ctx.save();
  roundRect(ctx, cityBoxX, cityBoxY, cityBoxW, cityBoxH, 20);
  ctx.clip();

  // Horizon floor grid
  ctx.strokeStyle = `${theme.gridHex}66`;
  ctx.lineWidth = 1;
  const cx = cityBoxX + cityBoxW / 2;
  const cy = cityBoxY + cityBoxH - 42;
  for (let i = -8; i <= 8; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * 48, cy);
    ctx.lineTo(cx + i * 95, cityBoxY + cityBoxH + 30);
    ctx.stroke();
  }
  for (let r = 0; r < 6; r++) {
    const yy = cy - r * 18;
    ctx.beginPath();
    ctx.moveTo(cityBoxX, yy);
    ctx.lineTo(cityBoxX + cityBoxW, yy);
    ctx.stroke();
  }

  // Render top 18 repos as 3D isometric skyscrapers
  const topSkyline = [...repos].slice(0, 18);
  const cols = 6;
  topSkyline.forEach((repo, i) => {
    const row = Math.floor(i / cols);
    const col = i % cols;
    const xBase = cityBoxX + 135 + col * 112 + (row % 2) * 34;
    const yBase = cityBoxY + 215 + row * 56;
    const h = Math.max(28, Math.min(185, 28 + Math.log10(repo.stargazers_count + 1) * 36));
    const w = Math.max(24, Math.min(46, 22 + Math.log10(repo.forks_count + 2) * 8));
    const color = getLanguageColor(repo.language);

    // Front face
    ctx.fillStyle = '#0D172B';
    ctx.fillRect(xBase - w / 2, yBase - h, w, h);
    // Side bevel
    ctx.fillStyle = 'rgba(2, 6, 16, 0.9)';
    ctx.beginPath();
    ctx.moveTo(xBase + w / 2, yBase - h);
    ctx.lineTo(xBase + w / 2 + 14, yBase - h - 10);
    ctx.lineTo(xBase + w / 2 + 14, yBase - 10);
    ctx.lineTo(xBase + w / 2, yBase);
    ctx.closePath();
    ctx.fill();

    // Neon edge outline
    ctx.strokeStyle = repo.archived ? '#475569' : color;
    ctx.lineWidth = 1.6;
    ctx.strokeRect(xBase - w / 2, yBase - h, w, h);

    // Roof glow cap
    ctx.fillStyle = repo.archived ? '#475569' : color;
    ctx.beginPath();
    ctx.moveTo(xBase - w / 2, yBase - h);
    ctx.lineTo(xBase - w / 2 + 14, yBase - h - 10);
    ctx.lineTo(xBase + w / 2 + 14, yBase - h - 10);
    ctx.lineTo(xBase + w / 2, yBase - h);
    ctx.closePath();
    ctx.fill();

    // Tiny lit windows
    ctx.fillStyle = `${color}88`;
    for (let wy = yBase - h + 10; wy < yBase - 8; wy += 12) {
      ctx.fillRect(xBase - w / 2 + 5, wy, w - 10, 3);
    }
  });

  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  roundRect(ctx, cityBoxX + 18, cityBoxY + 18, 250, 30, 8);
  ctx.fill();
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText(`SKYLINE TELEMETRY • ${repos.length} NODES`, cityBoxX + 32, cityBoxY + 38);

  ctx.restore();

  // Key Metrics 4-card Grid
  const stats = [
    { label: 'TOTAL STARS', value: formatCompactNumber(dna.totalStars) },
    { label: 'REPOSITORIES', value: String(user.public_repos) },
    { label: 'TOTAL FORKS', value: formatCompactNumber(dna.totalForks) },
    { label: 'HEALTH INDEX', value: `${dna.avgHealthEstimate}/100` },
  ];

  const cardW = (W - 136 - 48) / 4;
  stats.forEach((st, idx) => {
    const sx = 68 + idx * (cardW + 16);
    const sy = 690;
    roundRect(ctx, sx, sy, cardW, 110, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 13px "JetBrains Mono", monospace';
    ctx.fillText(st.label, sx + 18, sy + 34);

    ctx.fillStyle = idx === 3 ? '#10B981' : '#F8FAFC';
    ctx.font = '700 34px "JetBrains Mono", monospace';
    ctx.fillText(st.value, sx + 18, sy + 82);
  });

  // Top 3 Languages Bars
  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 15px "JetBrains Mono", monospace';
  ctx.fillText('PRIMARY LANGUAGE SIGNATURE', 68, 846);

  const top3 = dna.topLanguages.slice(0, 3);
  top3.forEach((lang, idx) => {
    const ly = 874 + idx * 54;
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 18px "Inter", sans-serif';
    ctx.fillText(lang.name, 68, ly + 20);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`${lang.pct}%`, W - 68, ly + 20);
    ctx.textAlign = 'left';

    roundRect(ctx, 68, ly + 30, W - 136, 10, 5);
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fill();

    const fillW = Math.max(24, ((W - 136) * lang.pct) / 100);
    roundRect(ctx, 68, ly + 30, fillW, 10, 5);
    ctx.fillStyle = lang.color;
    ctx.fill();
  });

  // DNA Axis Badges Row
  const axisList = [
    { k: 'FRONTEND', v: dna.axes.frontendCraft },
    { k: 'BACKEND', v: dna.axes.backendInfra },
    { k: 'IMPACT', v: dna.axes.openSourceImpact },
    { k: 'DIVERSITY', v: dna.axes.codeDiversity },
    { k: 'VELOCITY', v: dna.axes.shippingCadence },
  ];
  const axW = (W - 136 - 40) / 5;
  axisList.forEach((ax, idx) => {
    const x = 68 + idx * (axW + 10);
    const y = 1070;
    roundRect(ctx, x, y, axW, 92, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 12px "JetBrains Mono", monospace';
    ctx.fillText(ax.k, x + 14, y + 32);

    ctx.fillStyle = theme.accentHex;
    ctx.font = '700 28px "JetBrains Mono", monospace';
    ctx.fillText(String(ax.v), x + 14, y + 72);
  });

  // Footer
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(68, H - 102);
  ctx.lineTo(W - 68, H - 102);
  ctx.stroke();

  ctx.fillStyle = '#CBD5E1';
  ctx.font = '600 18px "Inter", sans-serif';
  ctx.fillText('Generated on RepoVerse 3D', 68, H - 62);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 15px "JetBrains Mono", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`github.com/${user.login}`, W - 68, H - 62);
  ctx.textAlign = 'left';

  return canvas.toDataURL('image/png');
}

function drawInitialsAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  login: string,
  accent: string
): void {
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(x, y, size, size);
  ctx.fillStyle = accent;
  ctx.font = '700 42px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(login.slice(0, 2).toUpperCase(), x + size / 2, y + size / 2 + 2);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
}
