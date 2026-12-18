import { config } from '../config';

/**
 * Groq AI helper (Llama 3.3 70B) for concise market updates, transaction summaries, and smart notes.
 * Set GROQ_API_KEY in backend/.env to enable live LLM generation.
 */
export async function groqSummarize(prompt: string, fallback: string): Promise<{ text: string; poweredBy: 'groq' | 'local' }> {
  if (!config.GROQ_API_KEY) {
    return { text: fallback, poweredBy: 'local' };
  }
  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.GROQ_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'You are CryptoPay AI assistant. Reply in 1–2 crisp, helpful sentences with no markdown headers.',
          },
          { role: 'user', content: prompt },
        ],
        max_tokens: 120,
        temperature: 0.4,
      }),
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return { text: fallback, poweredBy: 'local' };
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim();
    return text ? { text, poweredBy: 'groq' } : { text: fallback, poweredBy: 'local' };
  } catch {
    return { text: fallback, poweredBy: 'local' };
  }
}
