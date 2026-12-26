// Checks that the LLM keys are accepted by each provider. Never prints a key.
// Run from the repo root: node --env-file=.env scripts/check-keys.mjs
const providers = [
  {
    name: 'GROQ_API_KEY',
    url: 'https://api.groq.com/openai/v1/models',
    headers: (key) => ({ Authorization: `Bearer ${key}` }),
  },
  {
    name: 'GEMINI_API_KEY',
    url: 'https://generativelanguage.googleapis.com/v1beta/models',
    // Sent as a header, not in the URL, so the key cannot end up in URL logs.
    headers: (key) => ({ 'x-goog-api-key': key }),
  },
];

async function check({ name, url, headers }) {
  const key = process.env[name]?.trim();
  if (!key) return `${name}: MISSING (empty or not in .env)`;
  try {
    // Listing models proves the key is valid without using generation quota.
    const res = await fetch(url, { headers: headers(key), signal: AbortSignal.timeout(10_000) });
    return res.ok ? `${name}: WORKS` : `${name}: REJECTED (HTTP ${res.status})`;
  } catch (err) {
    return `${name}: COULD NOT CHECK (${err.name})`;
  }
}

const results = await Promise.all(providers.map(check));
console.log(results.join('\n'));
process.exitCode = results.every((line) => line.endsWith('WORKS')) ? 0 : 1;
