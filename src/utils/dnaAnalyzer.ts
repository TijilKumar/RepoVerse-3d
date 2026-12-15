import { DnaAxes, DnaProfile, GitHubRepo, GitHubUser } from '../types/github';
import { daysSince, getLanguageColor } from './languages';

export function analyzeDeveloperDna(user: GitHubUser, repos: GitHubRepo[]): DnaProfile {
  const totalStars = repos.reduce((s, r) => s + r.stargazers_count, 0);
  const totalForks = repos.reduce((s, r) => s + r.forks_count, 0);
  const activeRepos = repos.filter((r) => !r.archived);

  // Language distribution
  const langCount: Record<string, number> = {};
  for (const r of repos) {
    if (r.language) {
      langCount[r.language] = (langCount[r.language] || 0) + 1;
    }
  }
  const totalLangRepos = Object.values(langCount).reduce((a, b) => a + b, 0) || 1;
  const topLanguages = Object.entries(langCount)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, count]) => ({
      name,
      count,
      pct: Math.round((count / totalLangRepos) * 100),
      color: getLanguageColor(name),
    }));

  // Axis calculations (0 - 100)
  const feLangs = new Set(['TypeScript', 'JavaScript', 'HTML', 'CSS', 'SCSS', 'Vue', 'Svelte', 'Swift', 'Dart', 'Astro']);
  const beLangs = new Set(['C', 'C++', 'Rust', 'Go', 'Python', 'Java', 'C#', 'Shell', 'Dockerfile', 'Makefile', 'Assembly']);

  let feScore = 24;
  let beScore = 24;
  for (const r of repos) {
    const weight = 1 + Math.log10(r.stargazers_count + 1);
    if (r.language && feLangs.has(r.language)) feScore += 7 * weight;
    if (r.language && beLangs.has(r.language)) beScore += 7 * weight;
    if (r.topics?.some((t) => /react|ui|frontend|webgl|threejs|css|next|design/i.test(t))) feScore += 6;
    if (r.topics?.some((t) => /kernel|linux|docker|api|server|cli|db|infra|compiler|rust/i.test(t))) beScore += 6;
  }

  const frontendCraft = Math.min(99, Math.round(feScore));
  const backendInfra = Math.min(99, Math.round(beScore));

  const impactRaw = Math.log10(totalStars + 1) * 17 + Math.log10(totalForks + 1) * 9 + Math.log10(user.followers + 1) * 8;
  const openSourceImpact = Math.min(99, Math.max(15, Math.round(impactRaw)));

  const uniqueLangs = Object.keys(langCount).length;
  const codeDiversity = Math.min(99, Math.max(18, uniqueLangs * 12 + Math.min(24, repos.length)));

  const recentPushes = repos.filter((r) => daysSince(r.pushed_at) <= 45).length;
  const recentYearPushes = repos.filter((r) => daysSince(r.pushed_at) <= 365).length;
  const shippingCadence = Math.min(
    99,
    Math.max(18, recentPushes * 11 + recentYearPushes * 4 + (user.public_repos > 15 ? 12 : 4))
  );

  const axes: DnaAxes = {
    frontendCraft,
    backendInfra,
    openSourceImpact,
    codeDiversity,
    shippingCadence,
  };

  // Level & RPG Class
  const xpRaw = totalStars * 0.4 + totalForks * 0.6 + user.public_repos * 45 + user.followers * 0.35;
  const level = Math.min(99, Math.max(4, Math.floor(Math.pow(Math.max(1, xpRaw), 0.36) * 2.2)));
  const xpProgress = Math.round(((Math.pow(Math.max(1, xpRaw), 0.36) * 2.2) % 1) * 100);

  const primaryLang = topLanguages[0]?.name || 'Markdown';
  let rpgClass = 'Code Wanderer';
  let titleBadge = 'Builder';

  if (totalStars >= 50000 && backendInfra >= 75) {
    rpgClass = 'Systems Titan';
    titleBadge = 'Mythic Kernel Architect';
  } else if (frontendCraft >= 78 && backendInfra >= 70) {
    rpgClass = 'Cyber Architect';
    titleBadge = 'Full-Stack Polymath';
  } else if (frontendCraft >= 75 && (primaryLang === 'TypeScript' || primaryLang === 'JavaScript')) {
    rpgClass = 'UI Alchemist';
    titleBadge = 'Pixel & Shader Smith';
  } else if (backendInfra >= 75 && (primaryLang === 'Rust' || primaryLang === 'Go' || primaryLang === 'C' || primaryLang === 'C++')) {
    rpgClass = 'Metal Forger';
    titleBadge = 'Low-Level Specialist';
  } else if (codeDiversity >= 75) {
    rpgClass = 'Open-Source Polyglot';
    titleBadge = 'Cross-Stack Explorer';
  } else if (shippingCadence >= 75) {
    rpgClass = 'Velocity Phantom';
    titleBadge = 'Rapid Shipper';
  } else {
    rpgClass = 'Cloud Pathfinder';
    titleBadge = 'Indie Craftsman';
  }

  // Avg health estimate across top repos
  const healthScores = repos.slice(0, 20).map((r) => {
    let s = 25;
    if (r.description) s += 20;
    if (r.license) s += 20;
    if ((r.topics?.length || 0) > 0) s += 15;
    if (daysSince(r.pushed_at) <= 90) s += 20;
    else if (daysSince(r.pushed_at) <= 365) s += 10;
    return Math.min(100, s);
  });
  const avgHealthEstimate =
    healthScores.length > 0 ? Math.round(healthScores.reduce((a, b) => a + b, 0) / healthScores.length) : 50;

  // Data-backed Roasts & Praises
  const archivedCount = repos.filter((r) => r.archived).length;
  const staleCount = repos.filter((r) => daysSince(r.pushed_at) > 365).length;
  const testNamedCount = repos.filter((r) => /(test|demo|hello|practice|untitled|temp|learn)/i.test(r.name)).length;
  const noDescCount = repos.filter((r) => !r.description || r.description.trim().length < 5).length;
  const forkCount = repos.filter((r) => r.fork).length;
  const topRepo = [...repos].sort((a, b) => b.stargazers_count - a.stargazers_count)[0];
  const starPerRepo = repos.length > 0 ? Math.round(totalStars / repos.length) : 0;

  const roasts: string[] = [];
  if (staleCount > Math.max(2, repos.length * 0.45)) {
    roasts.push(
      `${staleCount} of ${repos.length} visible repos haven't seen a commit in over a year — a thriving museum of weekend motivation.`
    );
  }
  if (noDescCount > 2) {
    roasts.push(
      `${noDescCount} repositories ship with zero description. Clearly the code is "self-documenting" until 6 months later.`
    );
  }
  if (testNamedCount > 0) {
    roasts.push(
      `Spotted ${testNamedCount} repo(s) matching test/demo/practice patterns — every great empire starts with a forgotten sandbox.`
    );
  }
  if (topLanguages[0] && topLanguages[0].pct >= 65) {
    roasts.push(
      `${topLanguages[0].pct}% ${topLanguages[0].name} dominance. When your favorite tool is ${topLanguages[0].name}, every problem looks like a ${topLanguages[0].name} problem.`
    );
  }
  if (forkCount > repos.length * 0.35) {
    roasts.push(
      `${forkCount} forked repos in orbit — bookmarking via the Fork button is an art form.`
    );
  }
  if (archivedCount > 0) {
    roasts.push(
      `${archivedCount} archived ghost tower(s) standing silently in the skyline as monuments to shipped-and-retired eras.`
    );
  }
  if (roasts.length < 3) {
    roasts.push(
      topRepo
        ? `${topRepo.name} carries ${topRepo.stargazers_count.toLocaleString()} stars while the rest of the skyline politely watches from below.`
        : `A tidy ${repos.length}-repo skyline — small enough to defend, suspiciously quiet on Mondays.`
    );
    roasts.push(
      `Averaging ${starPerRepo.toLocaleString()} stars per repo with ${activeRepos.length} active builds — GitHub's algorithm definitely knows your sleep schedule.`
    );
  }

  const praises: string[] = [];
  if (topRepo) {
    praises.push(
      `Flagship build "${topRepo.name}" commands ${topRepo.stargazers_count.toLocaleString()} stars and ${topRepo.forks_count.toLocaleString()} forks — genuine ecosystem gravity.`
    );
  }
  if (uniqueLangs >= 4) {
    praises.push(
      `Fluent across ${uniqueLangs} distinct languages (${topLanguages.slice(0, 3).map((l) => l.name).join(', ')}), adapting stack choices to the problem.`
    );
  } else if (topLanguages[0]) {
    praises.push(
      `Deep mastery in ${topLanguages[0].name} (${topLanguages[0].count} repos), showing focused craft over framework-hopping.`
    );
  }
  if (recentPushes >= 3) {
    praises.push(
      `${recentPushes} repositories pushed within the last 45 days — high shipping velocity and active maintenance.`
    );
  } else {
    praises.push(
      `${user.public_repos.toLocaleString()} public repositories and ${user.followers.toLocaleString()} followers reflect sustained long-term output.`
    );
  }
  if (avgHealthEstimate >= 70) {
    praises.push(
      `Estimated skyline hygiene sits at ${avgHealthEstimate}/100 — clean licensing, clear descriptions, and discoverable topics.`
    );
  }

  return {
    rpgClass,
    titleBadge,
    level,
    xpProgress,
    axes,
    topLanguages,
    totalStars,
    totalForks,
    avgHealthEstimate,
    roasts: roasts.slice(0, 4),
    praises: praises.slice(0, 4),
  };
}
