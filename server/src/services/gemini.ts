import { env } from '../config/env';
import { HttpError } from '../lib/httpError';

export async function generateGeminiText(
  prompt: string,
  inlineData?: { mimeType: string; data: string },
  structuredOutput = Boolean(inlineData),
) {
  if (!env.GEMINI_API_KEY) return null;
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25_000),
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, ...(inlineData ? [{ inline_data: { mime_type: inlineData.mimeType, data: inlineData.data } }] : [])] }],
        ...(structuredOutput ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
      }),
    },
  );
  if (response.status === 429) throw new HttpError('RATE_LIMITED', 'Gemini is temporarily rate-limited');
  if (!response.ok) throw new HttpError('UPSTREAM_ERROR', `Gemini request failed (HTTP ${response.status})`);
  const payload = (await response.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
  const text = payload.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim();
  if (!text) throw new HttpError('UPSTREAM_ERROR', 'Gemini returned an empty response');
  return text;
}
