import {
  GitHubRepo,
  HealthCheckItem,
  HealthGrade,
  HealthReport,
  StackItem,
  TreeItem,
} from '../types/github';
import { daysSince } from './languages';

export function computeHealthReport(repo: GitHubRepo, tree: TreeItem[]): HealthReport {
  const paths = tree.map((t) => t.path.toLowerCase());

  const hasReadme = paths.some((p) => /^readme(\.[a-z0-9]+)?$/i.test(p) || p.endsWith('/readme.md'));
  const hasLicense =
    Boolean(repo.license && repo.license.key !== 'other') ||
    paths.some((p) => /^(license|copying)(\.[a-z0-9]+)?$/i.test(p));
  const hasCI = paths.some(
    (p) =>
      p.startsWith('.github/workflows/') ||
      p === '.gitlab-ci.yml' ||
      p === '.circleci/config.yml' ||
      p === '.travis.yml' ||
      p === 'azure-pipelines.yml'
  );
  const hasTests = paths.some(
    (p) =>
      /(^|\/)(test|tests|__tests__|spec|specs|e2e)(\/|$)/i.test(p) ||
      /\.(test|spec)\.[jt]sx?$/i.test(p) ||
      /_test\.(go|py|rs)$/i.test(p) ||
      /^(vitest|jest|pytest|playwright|cypress)\.config\./i.test(p)
  );
  const hasDescription = Boolean(repo.description && repo.description.trim().length >= 10);
  const hasTopics = (repo.topics?.length || 0) > 0;
  const ageDays = daysSince(repo.pushed_at);

  let activityPoints = 0;
  let activityDetail = `Last pushed ${ageDays}d ago`;
  if (repo.archived) {
    activityPoints = 2;
    activityDetail = 'Repository is archived (read-only)';
  } else if (ageDays <= 30) {
    activityPoints = 15;
    activityDetail = `Active within last 30 days (${ageDays}d ago)`;
  } else if (ageDays <= 90) {
    activityPoints = 11;
    activityDetail = `Updated within 90 days (${ageDays}d ago)`;
  } else if (ageDays <= 365) {
    activityPoints = 6;
    activityDetail = `Last push ${ageDays}d ago`;
  } else {
    activityPoints = 2;
    activityDetail = `Dormant (${Math.floor(ageDays / 365)}y+ since last push)`;
  }

  const checks: HealthCheckItem[] = [
    {
      id: 'readme',
      label: 'README Documentation',
      passed: hasReadme,
      points: hasReadme ? 18 : 0,
      maxPoints: 18,
      detail: hasReadme ? 'Root README detected' : 'No root README file found',
    },
    {
      id: 'license',
      label: 'Open Source License',
      passed: hasLicense,
      points: hasLicense ? 15 : 0,
      maxPoints: 15,
      detail: repo.license?.spdx_id || repo.license?.name || (hasLicense ? 'LICENSE file present' : 'Missing LICENSE'),
    },
    {
      id: 'ci',
      label: 'CI/CD Automation',
      passed: hasCI,
      points: hasCI ? 18 : 0,
      maxPoints: 18,
      detail: hasCI ? 'Workflows / CI pipeline detected' : 'No .github/workflows or CI config',
    },
    {
      id: 'tests',
      label: 'Automated Test Suite',
      passed: hasTests,
      points: hasTests ? 18 : 0,
      maxPoints: 18,
      detail: hasTests ? 'Test directory or spec files found' : 'No test suite detected in tree',
    },
    {
      id: 'metadata',
      label: 'Description & Topics',
      passed: hasDescription && hasTopics,
      points: (hasDescription ? 10 : 0) + (hasTopics ? 6 : 0),
      maxPoints: 16,
      detail:
        hasDescription && hasTopics
          ? `${repo.topics.length} topics + clear description`
          : hasDescription
          ? 'Description set, missing GitHub topics'
          : 'Missing repository description',
    },
    {
      id: 'activity',
      label: 'Maintenance Cadence',
      passed: activityPoints >= 11,
      points: activityPoints,
      maxPoints: 15,
      detail: activityDetail,
    },
  ];

  const score = Math.min(
    100,
    checks.reduce((acc, item) => acc + item.points, 0)
  );

  const grade = scoreToGrade(score);

  return { score, grade, checks };
}

export function scoreToGrade(score: number): HealthGrade {
  if (score >= 92) return 'A+';
  if (score >= 82) return 'A';
  if (score >= 72) return 'B+';
  if (score >= 62) return 'B';
  if (score >= 48) return 'C';
  if (score >= 32) return 'D';
  return 'F';
}

export function gradeColor(grade: HealthGrade): string {
  switch (grade) {
    case 'A+':
    case 'A':
      return '#10B981';
    case 'B+':
    case 'B':
      return '#38BDF8';
    case 'C':
      return '#F59E0B';
    default:
      return '#EF4444';
  }
}

const KNOWN_NPM_PACKAGES: Record<string, { label: string; category: StackItem['category'] }> = {
  react: { label: 'React', category: 'framework' },
  'react-dom': { label: 'React DOM', category: 'framework' },
  next: { label: 'Next.js', category: 'framework' },
  vue: { label: 'Vue', category: 'framework' },
  nuxt: { label: 'Nuxt', category: 'framework' },
  svelte: { label: 'Svelte', category: 'framework' },
  astro: { label: 'Astro', category: 'framework' },
  express: { label: 'Express', category: 'framework' },
  fastify: { label: 'Fastify', category: 'framework' },
  hono: { label: 'Hono', category: 'framework' },
  nestjs: { label: 'NestJS', category: 'framework' },
  '@nestjs/core': { label: 'NestJS', category: 'framework' },
  vite: { label: 'Vite', category: 'tool' },
  typescript: { label: 'TypeScript', category: 'language' },
  tailwindcss: { label: 'Tailwind CSS', category: 'styling' },
  three: { label: 'Three.js', category: 'framework' },
  '@supabase/supabase-js': { label: 'Supabase', category: 'data' },
  prisma: { label: 'Prisma', category: 'data' },
  '@prisma/client': { label: 'Prisma', category: 'data' },
  drizzle: { label: 'Drizzle ORM', category: 'data' },
  'drizzle-orm': { label: 'Drizzle ORM', category: 'data' },
  mongoose: { label: 'MongoDB', category: 'data' },
  pg: { label: 'PostgreSQL', category: 'data' },
  zustand: { label: 'Zustand', category: 'framework' },
  redux: { label: 'Redux', category: 'framework' },
  '@tanstack/react-query': { label: 'TanStack Query', category: 'framework' },
  vitest: { label: 'Vitest', category: 'testing' },
  jest: { label: 'Jest', category: 'testing' },
  playwright: { label: 'Playwright', category: 'testing' },
  '@playwright/test': { label: 'Playwright', category: 'testing' },
  eslint: { label: 'ESLint', category: 'tool' },
  turbo: { label: 'Turborepo', category: 'infra' },
  webpack: { label: 'Webpack', category: 'tool' },
  esbuild: { label: 'esbuild', category: 'tool' },
  'lucide-react': { label: 'Lucide Icons', category: 'styling' },
  'framer-motion': { label: 'Framer Motion', category: 'styling' },
  zod: { label: 'Zod', category: 'tool' },
  openai: { label: 'OpenAI SDK', category: 'framework' },
};

const KNOWN_PY_PACKAGES: Record<string, { label: string; category: StackItem['category'] }> = {
  fastapi: { label: 'FastAPI', category: 'framework' },
  django: { label: 'Django', category: 'framework' },
  flask: { label: 'Flask', category: 'framework' },
  pytorch: { label: 'PyTorch', category: 'framework' },
  torch: { label: 'PyTorch', category: 'framework' },
  tensorflow: { label: 'TensorFlow', category: 'framework' },
  numpy: { label: 'NumPy', category: 'data' },
  pandas: { label: 'Pandas', category: 'data' },
  sqlalchemy: { label: 'SQLAlchemy', category: 'data' },
  pydantic: { label: 'Pydantic', category: 'tool' },
  pytest: { label: 'pytest', category: 'testing' },
  uvicorn: { label: 'Uvicorn', category: 'infra' },
  celery: { label: 'Celery', category: 'infra' },
  redis: { label: 'Redis', category: 'data' },
  langchain: { label: 'LangChain', category: 'framework' },
  streamlit: { label: 'Streamlit', category: 'framework' },
};

export function extractStackRadar(
  repo: GitHubRepo,
  tree: TreeItem[],
  manifests: Record<string, string>
): StackItem[] {
  const found = new Map<string, StackItem>();
  const add = (item: StackItem) => {
    if (!found.has(item.name.toLowerCase())) {
      found.set(item.name.toLowerCase(), item);
    }
  };

  if (repo.language) {
    add({ name: repo.language, category: 'language' });
  }

  // Parse package.json
  const pkgRaw = manifests['package.json'];
  if (pkgRaw) {
    try {
      const pkg = JSON.parse(pkgRaw) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
      for (const [dep, ver] of Object.entries(allDeps)) {
        const known = KNOWN_NPM_PACKAGES[dep];
        if (known) {
          add({ name: known.label, category: known.category, version: String(ver) });
        }
      }
      // If unknown but interesting major deps exist, add a couple top runtime deps
      if (found.size < 5) {
        for (const [dep, ver] of Object.entries(pkg.dependencies || {}).slice(0, 6)) {
          if (!dep.startsWith('@types/')) {
            add({ name: dep, category: 'tool', version: String(ver) });
          }
        }
      }
    } catch {
      // ignore invalid JSON
    }
  }

  // Parse requirements.txt
  const reqRaw = manifests['requirements.txt'];
  if (reqRaw) {
    for (const line of reqRaw.split(/\r?\n/)) {
      const clean = line.trim().split(/[#;]/)[0];
      if (!clean) continue;
      const match = clean.match(/^([a-zA-Z0-9._-]+)([=<>!~]+.+)?$/);
      if (match) {
        const pkgName = match[1].toLowerCase();
        const known = KNOWN_PY_PACKAGES[pkgName];
        if (known) {
          add({ name: known.label, category: known.category, version: match[2]?.trim() });
        } else if (found.size < 8) {
          add({ name: match[1], category: 'tool', version: match[2]?.trim() });
        }
      }
    }
  }

  // Parse Cargo.toml
  const cargoRaw = manifests['Cargo.toml'];
  if (cargoRaw) {
    add({ name: 'Cargo', category: 'tool' });
    const crates = ['tokio', 'serde', 'axum', 'actix-web', 'clap', 'reqwest', 'sqlx', 'wasm-bindgen'];
    for (const crate of crates) {
      if (new RegExp(`\\b${crate}\\b`).test(cargoRaw)) {
        add({ name: crate, category: 'framework' });
      }
    }
  }

  // Parse go.mod
  const goRaw = manifests['go.mod'];
  if (goRaw) {
    add({ name: 'Go Modules', category: 'tool' });
    const mods: [string, string][] = [
      ['gin-gonic/gin', 'Gin'],
      ['gofiber/fiber', 'Fiber'],
      ['labstack/echo', 'Echo'],
      ['gorilla/mux', 'Gorilla Mux'],
      ['spf13/cobra', 'Cobra CLI'],
      ['gorm.io/gorm', 'GORM'],
    ];
    for (const [needle, label] of mods) {
      if (goRaw.includes(needle)) add({ name: label, category: 'framework' });
    }
  }

  // Structural cues from tree
  const paths = tree.map((t) => t.path.toLowerCase());
  if (paths.some((p) => p === 'dockerfile' || p.endsWith('/dockerfile') || p === 'docker-compose.yml')) {
    add({ name: 'Docker', category: 'infra' });
  }
  if (paths.some((p) => p.startsWith('.github/workflows/'))) {
    add({ name: 'GitHub Actions', category: 'infra' });
  }
  if (paths.some((p) => p === 'vercel.json')) {
    add({ name: 'Vercel', category: 'infra' });
  }
  if (paths.some((p) => p.startsWith('supabase/'))) {
    add({ name: 'Supabase', category: 'data' });
  }
  if (paths.some((p) => p === 'makefile' || p === 'cmakelists.txt')) {
    add({ name: 'Make / CMake', category: 'infra' });
  }
  if (paths.some((p) => p.endsWith('.glsl') || p.includes('shader'))) {
    add({ name: 'WebGL / Shaders', category: 'framework' });
  }

  return Array.from(found.values()).slice(0, 14);
}
