import {
  AnalyzeRepoRequest,
  runGeminiRepoAnalysis,
  runGeminiRepoQuestion,
} from '../server/geminiAnalyze';

declare const process: { env: Record<string, string | undefined> };

interface VercelReq {
  method?: string;
  body?: AnalyzeRepoRequest;
}

interface VercelRes {
  status(code: number): VercelRes;
  json(data: unknown): void;
}

export default async function handler(req: VercelReq, res: VercelRes) {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (req.method === 'GET') {
    return res.status(200).json({ configured: Boolean(apiKey) });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  if (!apiKey) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY environment variable is not configured on the server.',
    });
  }

  try {
    const body = req.body;
    if (!body || !body.fullName) {
      return res.status(400).json({ error: 'Missing repository payload.' });
    }
    if (body.action === 'qa') {
      const qa = await runGeminiRepoQuestion(apiKey, body);
      return res.status(200).json(qa);
    }
    const analysis = await runGeminiRepoAnalysis(apiKey, body);
    return res.status(200).json(analysis);
  } catch (err) {
    return res.status(500).json({
      error: err instanceof Error ? err.message : 'Gemini server analysis failed.',
    });
  }
}
