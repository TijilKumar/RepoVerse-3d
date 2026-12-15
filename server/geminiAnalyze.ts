export interface AnalyzeRepoRequest {
  action?: 'analyze' | 'qa';
  question?: string;
  fullName: string;
  language: string | null;
  description: string | null;
  topics: string[];
  stack: string[];
  totalTreeCount: number;
  filePaths: string[];
  manifests: Record<string, string>;
}

export async function runGeminiRepoQuestion(
  apiKey: string,
  input: AnalyzeRepoRequest
): Promise<{ answer: string; model: string }> {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Server GEMINI_API_KEY is not configured.');
  }
  const question = (input.question || '').trim();
  if (!question) {
    throw new Error('Question is required.');
  }

  const filePaths = (input.filePaths || []).slice(0, 140);
  const manifestSummary = Object.entries(input.manifests || {})
    .map(([k, v]) => `--- ${k} ---\n${String(v).slice(0, 1500)}`)
    .join('\n\n');

  const prompt = `You are a senior engineer answering a question about GitHub repository "${input.fullName}".
Primary language: ${input.language || 'Unknown'}
Description: ${input.description || 'None'}
Detected Stack: ${(input.stack || []).join(', ') || 'Unknown'}

File paths (${filePaths.length} of ${input.totalTreeCount || filePaths.length}):
${filePaths.join('\n')}

Manifests & README:
${manifestSummary || 'None'}

User question: "${question}"

Answer concisely (3-6 sentences or bullet points), citing exact file paths from the repository above. Plain text / light markdown only.`;

  const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  let lastError: Error | null = null;

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 24000);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey.trim()
      )}`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 4096 },
        }),
      });
      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        if (res.status === 404) {
          lastError = new Error(`Model ${model} unavailable`);
          continue;
        }
        throw new Error(`Gemini API ${res.status}: ${errBody.slice(0, 180) || res.statusText}`);
      }
      const data = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const parts = data.candidates?.[0]?.content?.parts || [];
      const answer = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim();
      if (answer) return { answer, model };
      lastError = new Error(`Model ${model} returned an empty response.`);
    } catch (err) {
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? new Error(`Model ${model} timed out after 24s`)
          : err instanceof Error
          ? err
          : new Error('Gemini Q&A failed');
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Gemini Q&A failed.');
}

export interface ServerAiAnalysis {
  model: string;
  summary: string;
  architecturePattern: string;
  highlights: string[];
  risks: string[];
  actors: { label: string; targetNodeId: string; edgeLabel: string }[];
  clusters: { id: string; title: string; tone: 'blue' | 'green' | 'rose' | 'amber' | 'violet' }[];
  nodes: { id: string; clusterId: string; label: string; fileHint: string; files: string[] }[];
  edges: { from: string; to: string; label: string }[];
  generatedAt: number;
}

export async function runGeminiRepoAnalysis(
  apiKey: string,
  input: AnalyzeRepoRequest
): Promise<ServerAiAnalysis> {
  if (!apiKey || !apiKey.trim()) {
    throw new Error('Server GEMINI_API_KEY is not configured.');
  }

  const filePaths = (input.filePaths || []).slice(0, 140);
  const manifestSummary = Object.entries(input.manifests || {})
    .map(([k, v]) => `--- ${k} ---\n${String(v).slice(0, 1500)}`)
    .join('\n\n');

  const prompt = `You are a principal software architect analyzing GitHub repository "${input.fullName}".
Primary language: ${input.language || 'Unknown'}
Description: ${input.description || 'None'}
Topics: ${(input.topics || []).join(', ') || 'None'}
Detected Stack: ${(input.stack || []).join(', ') || 'Unknown'}

Repository file tree (subset of ${input.totalTreeCount || filePaths.length} entries):
${filePaths.join('\n')}

Key manifests & README:
${manifestSummary || 'None available'}

Return ONLY valid JSON matching this exact schema (no markdown fences, no commentary):
{
  "summary": "2 concise sentences explaining what this codebase does and how it works.",
  "architecturePattern": "Short 3-6 word pattern label (e.g. Modular SPA + Serverless Edge API)",
  "highlights": ["3 concise, specific engineering strengths citing real modules/files"],
  "risks": ["2 concise architectural observations or potential gaps citing real paths"],
  "actors": [
    { "label": "User or Client", "targetNodeId": "n_entry", "edgeLabel": "interacts with" }
  ],
  "clusters": [
    { "id": "c_ui", "title": "FRONTEND / CLIENT", "tone": "blue" },
    { "id": "c_api", "title": "SERVERLESS / API", "tone": "green" },
    { "id": "c_data", "title": "STORAGE / INFRA", "tone": "rose" },
    { "id": "c_core", "title": "CORE ENGINE", "tone": "amber" }
  ],
  "nodes": [
    {
      "id": "n_entry",
      "clusterId": "c_ui",
      "label": "App Shell",
      "fileHint": "src/App.tsx",
      "files": ["src/App.tsx"]
    }
  ],
  "edges": [
    { "from": "n_entry", "to": "n_api", "label": "calls via REST" }
  ]
}

Rules:
- Use 2 to 4 clusters with tones strictly from: "blue", "green", "rose", "amber", "violet".
- Create 6 to 14 crisp module nodes distributed logically across the clusters.
- Every node's "fileHint" and "files" MUST reference real file paths from the tree above whenever possible.
- Every edge "from" and "to" MUST match a valid node "id" from "nodes", with a short 1-3 word verb label ("routes to", "persists to", "authenticates via", "calls", "renders").
- Actor "targetNodeId" MUST match an existing node "id" (usually the primary entry shell).`;

  const models = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-2.5-flash'];
  let lastError: Error | null = null;

  for (const model of models) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 28000);
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(
        apiKey.trim()
      )}`;

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.25,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        if (res.status === 404) {
          lastError = new Error(`Model ${model} unavailable`);
          continue;
        }
        throw new Error(`Gemini API ${res.status}: ${errBody.slice(0, 180) || res.statusText}`);
      }

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };

      const parts = payload.candidates?.[0]?.content?.parts || [];
      const rawText = parts
        .filter((p) => !p.thought && typeof p.text === 'string')
        .map((p) => p.text)
        .join('')
        .trim();
      if (!rawText) {
        throw new Error('Gemini returned an empty response.');
      }

      const cleaned = rawText
        .replace(/^```json\s*/i, '')
        .replace(/^```\s*/i, '')
        .replace(/```$/i, '')
        .trim();

      const parsed = JSON.parse(cleaned) as Omit<ServerAiAnalysis, 'model' | 'generatedAt'>;

      return {
        model,
        summary: parsed.summary || 'Repository architecture analyzed by Gemini.',
        architecturePattern: parsed.architecturePattern || 'Modular Architecture',
        highlights: Array.isArray(parsed.highlights) ? parsed.highlights.slice(0, 4) : [],
        risks: Array.isArray(parsed.risks) ? parsed.risks.slice(0, 3) : [],
        actors: Array.isArray(parsed.actors) ? parsed.actors.slice(0, 2) : [],
        clusters: Array.isArray(parsed.clusters) ? parsed.clusters.slice(0, 4) : [],
        nodes: Array.isArray(parsed.nodes) ? parsed.nodes.slice(0, 16) : [],
        edges: Array.isArray(parsed.edges) ? parsed.edges.slice(0, 24) : [],
        generatedAt: Date.now(),
      };
    } catch (err) {
      lastError =
        err instanceof Error && err.name === 'AbortError'
          ? new Error(`Model ${model} timed out after 28s`)
          : err instanceof Error
          ? err
          : new Error('Gemini request failed');
      if (
        lastError.message.includes('400') ||
        lastError.message.includes('401') ||
        lastError.message.includes('403')
      ) {
        break;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  throw lastError || new Error('Gemini analysis failed.');
}
