# Build log (newest first)

## 26 Dec 2026
- **Live link uses Caddy and sslip.io, not CloudFront and nginx.** AWS refuses CloudFront until Support verifies the account. Aditya approved opening ports 80 and 443 publicly. Caddy gets the HTTPS certificate and load-balances `api1`/`api2`. Trade-off: no CDN, and the hostname depends on the free sslip.io DNS service.
- **Groq's free tier is 100 requests a day per model** (read from its response headers), far below one call per ball. Plan: the LLM writes reusable commentary lines per ball situation with player placeholders, which are stored and reused. Most of the quota is kept for Ask and moderation.
- **Gemini fallback model:** `gemini-3.1-flash-lite` answered in about 1.4 s from the server. Several larger Flash models returned 503 or took over 8 s, and the 2.5 models returned 404.
- **Node 24 instead of 20.** Node 20 is past end-of-life and the current Vitest needs newer Node types.
- **Region is Sydney (`ap-southeast-2`), not Mumbai.** An organization policy on the AWS account refuses EC2 in Mumbai and the other regions tried. Trade-off: extra latency for Indian users, to be measured against the 1-second limit on the live link.
- **API keys are checked and copied to the server by Aditya.** The Claude Code settings deny access to `.env`, so Claude never reads it.
