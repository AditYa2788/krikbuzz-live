import { config } from '../config.js';

// Each has its own free daily quota, so the second one is a spare.
const MODELS = ['whisper-large-v3-turbo', 'whisper-large-v3'];
const TIMEOUT_MS = 8000;
// Whisper's own confidence. Clear and noisy test questions scored above -0.45, clicks and hiss mostly below -0.6.
const MIN_CONFIDENCE = -0.8;

interface Transcript { text: string; segments?: { avg_logprob: number }[] }

/** With no clear speech, Whisper returns "." or invents a phrase. An empty text means "not understood". */
export function clearText({ text, segments = [] }: Transcript): string {
  const confident = segments.every((segment) => segment.avg_logprob >= MIN_CONFIDENCE);
  return confident && /\p{L}/u.test(text) ? text.trim() : '';
}

/** Groq reads the format from the file name, not from the content type. */
function fileName(contentType: string): string {
  const format = ['webm', 'mp4', 'ogg', 'wav'].find((name) => contentType.includes(name)) ?? 'webm';
  return `question.${format}`;
}

/** Turns a short recording into text. Returns '' if the speech was not clear, and null if no model could do it. */
export async function transcribe(audio: Buffer, contentType: string, players: string[]): Promise<string | null> {
  if (!config.GROQ_API_KEY) return null;
  for (const model of MODELS) {
    const form = new FormData();
    form.set('model', model);
    form.set('language', 'en');
    form.set('response_format', 'verbose_json');
    // A hint for spelling, so names come out as they are in the match.
    form.set('prompt', `A question about a cricket match between ${players.join(', ')}.`);
    form.set('file', new File([new Uint8Array(audio)], fileName(contentType), { type: contentType }));
    try {
      const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: { authorization: `Bearer ${config.GROQ_API_KEY}` },
        body: form,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) return clearText((await response.json()) as Transcript);
      console.warn(`speech: ${model} HTTP ${response.status} ${(await response.text()).slice(0, 200)}`);
    } catch (err) {
      console.warn(`speech: ${model} ${(err as Error).name}`);
    }
  }
  return null;
}
