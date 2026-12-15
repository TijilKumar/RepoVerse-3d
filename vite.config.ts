import { defineConfig, loadEnv, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import {
  AnalyzeRepoRequest,
  runGeminiRepoAnalysis,
  runGeminiRepoQuestion,
} from './server/geminiAnalyze';

function geminiDevProxyPlugin(mode: string): Plugin {
  return {
    name: 'repoverse-gemini-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/analyze', (req, res, next) => {
        // Read .env / .env.local dynamically so saving GEMINI_API_KEY works without restarting Vite
        const env = loadEnv(mode, '.', '');
        const geminiKey = (env.GEMINI_API_KEY || '').trim();

        if (req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ configured: Boolean(geminiKey) }));
          return;
        }

        if (req.method !== 'POST') {
          next();
          return;
        }

        if (!geminiKey) {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(
            JSON.stringify({
              error: 'Set GEMINI_API_KEY in .env.local (server-only, never exposed to browser).',
            })
          );
          return;
        }

        let raw = '';
        req.on('error', () => {
          if (!res.writableEnded) {
            res.statusCode = 400;
            res.end(JSON.stringify({ error: 'Request stream error' }));
          }
        });
        req.on('data', (chunk: Buffer | string) => {
          raw += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
        });
        req.on('end', () => {
          void (async () => {
            try {
              const body = JSON.parse(raw || '{}') as AnalyzeRepoRequest;
              const result =
                body.action === 'qa'
                  ? await runGeminiRepoQuestion(geminiKey, body)
                  : await runGeminiRepoAnalysis(geminiKey, body);
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(result));
            } catch (err) {
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(
                JSON.stringify({
                  error: err instanceof Error ? err.message : 'Gemini proxy error',
                })
              );
            }
          })();
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), geminiDevProxyPlugin(mode)],
  build: {
    outDir: 'dist',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
        },
      },
    },
  },
}));
