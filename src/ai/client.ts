import type { AppSettings, NetworkRequest } from '../types/network';
import { loadSettings } from '../utils/settings';
import { buildSafeRequestSummary } from '../utils/redact';

export type AIPresetId = 'explain' | 'debug' | 'security' | 'performance' | 'types' | 'custom';

export const AI_PRESETS: { id: AIPresetId; label: string; shortLabel: string; description: string }[] = [
  { id: 'explain', label: 'Explain & Summarize', shortLabel: 'Explain', description: 'What this endpoint does, key fields, and flow' },
  { id: 'debug', label: 'Debug Error & Fix', shortLabel: 'Debug', description: 'Root cause analysis and concrete fix steps' },
  { id: 'security', label: 'Security Audit', shortLabel: 'Security', description: 'Auth, CORS, PII exposure, and header risks' },
  { id: 'performance', label: 'Performance Review', shortLabel: 'Perf', description: 'TTFB, payload bloat, caching, and compression' },
  { id: 'types', label: 'Generate TS Types', shortLabel: 'TS Types', description: 'Idiomatic TypeScript interfaces + Zod notes' },
];

export function buildAIPrompt(
  request: NetworkRequest,
  preset: AIPresetId,
  settings: AppSettings,
  customQuestion?: string
): string {
  const summary = buildSafeRequestSummary(request, settings.aiMaxBodyChars, settings.aiRedactSecrets);
  const contextJson = JSON.stringify(summary, null, 2);

  const instructions: Record<AIPresetId, string> = {
    explain:
      'Summarize what this API call does, explain the key fields in the request/response, highlight anything unusual, and note the contract shape concisely using Markdown headings.',
    debug:
      'Diagnose why this request failed or behaved unexpectedly (or confirm if healthy). Identify the most likely root cause from status code, headers, payload, and body. Give concrete, actionable fix steps and code snippets where helpful.',
    security:
      'Perform a thorough API security review on this request and response. Check authentication/authorization hygiene, CORS configuration, cookie flags, sensitive data/PII exposure, security headers, and OWASP API Top 10 risks. Categorize findings by severity.',
    performance:
      'Analyze latency phases (DNS/connect/SSL/TTFB/receive), payload size, compression, caching headers, and query/payload efficiency. Provide prioritized optimizations with estimated impact.',
    types:
      'Produce clean, strictly typed TypeScript interfaces for the request payload (if any) and response body, plus brief validation notes for nullable/optional fields or enums.',
    custom: customQuestion?.trim() || 'Analyze this API request and response thoroughly.',
  };

  return `You are a senior staff backend & API reliability engineer analyzing an HTTP request captured in Chrome DevTools.

TASK:
${instructions[preset]}

${preset !== 'custom' && customQuestion?.trim() ? `ADDITIONAL USER QUESTION:\n${customQuestion.trim()}\n` : ''}
CAPTURED REQUEST DATA (${settings.aiRedactSecrets ? 'secrets redacted for privacy' : 'unredacted'}):
\`\`\`json
${contextJson}
\`\`\`

Respond clearly in well-structured Markdown with concise bullet points and code blocks where helpful.`;
}

export async function getAIExplanation(
  prompt: string,
  options?: { signal?: AbortSignal; settingsOverride?: Partial<AppSettings> }
): Promise<{ content: string; model: string; provider: AppSettings['aiProvider'] }> {
  const base = await loadSettings();
  const settings: AppSettings = { ...base, ...(options?.settingsOverride || {}) };

  if (settings.aiProvider !== 'custom' && !settings.aiApiKey.trim()) {
    throw new Error('API key is missing. Configure your key in APIInspector Settings.');
  }

  let content: string;
  if (settings.aiProvider === 'openai') {
    content = await fetchOpenAICompatible(
      'https://api.openai.com/v1',
      prompt,
      settings.aiApiKey,
      settings.aiModel || 'gpt-6.2-sol',
      settings.aiTemperature,
      options?.signal
    );
  } else if (settings.aiProvider === 'gemini') {
    content = await fetchGemini(
      prompt,
      settings.aiApiKey,
      settings.aiModel || 'gemini-4-hydrogen',
      settings.aiTemperature,
      options?.signal
    );
  } else if (settings.aiProvider === 'custom') {
    const baseUrl = (settings.aiCustomBaseUrl || '').trim().replace(/\/+$/, '');
    if (!baseUrl) {
      throw new Error('Custom base URL is missing. Set it in APIInspector Settings (e.g., http://localhost:11434/v1).');
    }
    content = await fetchOpenAICompatible(
      baseUrl,
      prompt,
      settings.aiApiKey,
      settings.aiModel || 'llama-3.3-70b-versatile',
      settings.aiTemperature,
      options?.signal
    );
  } else {
    throw new Error('Unsupported AI provider selected.');
  }

  return {
    content,
    model: settings.aiModel,
    provider: settings.aiProvider,
  };
}

export async function testAIConnection(settings: AppSettings): Promise<{ ok: boolean; message: string; latencyMs: number }> {
  const start = performance.now();
  try {
    const res = await getAIExplanation('Reply with exactly: OK', {
      settingsOverride: { ...settings, aiTemperature: 0 },
    });
    const latencyMs = Math.round(performance.now() - start);
    return {
      ok: true,
      message: `Connected to ${res.provider} (${res.model}) — "${res.content.trim().slice(0, 40)}"`,
      latencyMs,
    };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Connection failed.',
      latencyMs: Math.round(performance.now() - start),
    };
  }
}

async function fetchOpenAICompatible(
  baseUrl: string,
  prompt: string,
  apiKey: string,
  model: string,
  temperature: number,
  signal?: AbortSignal
): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey.trim()) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }

  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'You are an expert API debugging and security engineer. Be concise, accurate, and actionable.' },
        { role: 'user', content: prompt },
      ],
      temperature,
    }),
  });

  if (!response.ok) {
    let message = response.statusText;
    try {
      const err = (await response.json()) as { error?: { message?: string } };
      if (err?.error?.message) message = err.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(`AI Provider Error (${response.status}): ${message}`);
  }

  const data = (await response.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const content = data?.choices?.[0]?.message?.content;
  if (!content) {
    throw new Error('Empty response received from AI provider.');
  }
  return content;
}

async function fetchGemini(
  prompt: string,
  apiKey: string,
  model: string,
  temperature: number,
  signal?: AbortSignal
): Promise<string> {
  const cleanModel = (model.trim() || 'gemini-4-hydrogen').replace(/^models\//, '');
  const safeModel = encodeURIComponent(cleanModel);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${safeModel}:generateContent`;

  const response = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey.trim(),
    },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature },
    }),
  });

  if (!response.ok) {
    let message = response.statusText;
    try {
      const err = (await response.json()) as { error?: { message?: string } };
      if (err?.error?.message) message = err.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(`Gemini Error (${response.status}): ${message}`);
  }

  const data = (await response.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const content = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('');
  if (!content) {
    throw new Error('Empty response received from Gemini.');
  }
  return content;
}
