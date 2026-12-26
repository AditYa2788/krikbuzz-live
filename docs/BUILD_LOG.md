# Build log (newest first)

## 27 Dec 2026
- **Voice Ask shows words while the fan talks, and says when to start.** "Speak now" appears only once the microphone delivers sound, because Bluetooth headsets take a moment. Live words come from the browser's own speech recognition on the same recording (Chrome on a computer). The final text still comes from Whisper, which is more accurate, and the live words are the backup if Whisper fails.
- **Fixed: voice Ask stopped listening after a mouse click.** Any short noise counted as speech, so the clip ended before the question and came back as ".". It now needs 0.3 s of sound first, and unclear recordings get a "please try again" message, not a wrong answer.
- **Voice Ask records a clip and uses Groq Whisper, not the browser's speech recognition.** The browser feature failed with a real microphone and gave no useful reason. Recording works in more browsers, shows the sound level, and can tell when the microphone is silent. Trade-off: 100 free requests a day on each of two models.
- **Turning on wicket alerts shows a test notification.** On Aditya's PC, Windows was hiding all notifications, and nothing in the app showed it.
- **Fixed: "What happened in the last over?" was refused.** The AI sometimes picked the numbered-over tool without a number. That now means the last over.
- **Fixed: commentary said the bowler took the catch.** The data has no fielder, so lines that name a catcher are now rejected.
- **Moved from AWS Sydney to Azure Hyderabad.** From the same home connection in India, connecting takes 43 ms instead of 210 ms, and the 50-client test now passes (slowest delivery 259 ms and 196 ms in two runs). Azure for Students allows only five regions, and Hyderabad is the one in India. It is paid from student credit with the spending limit on.
- **The address is Azure's own DNS name,** so the live link no longer depends on sslip.io.
- **Reboot test on the new server:** the site answered again after 31 seconds, with no manual step.

## 26 Dec 2026
- **Tried TCP settings for lossy routes, and removed them.** Steady retries and no slow start after a pause gave no improvement from the Indian test connection (slowest delivery 2.1 s before, 3.4 to 4.7 s after). A closer server or a CDN is the real fix.
- **Reboot test:** the site answered again 27 seconds after a server reboot, with no manual step.
- **Outage of about 5 minutes, fixed.** `web-push` 4 has no default export, but its type definitions say it does, so the type check and unit tests passed and the servers crashed at startup. The deploy script now loads the new build before it replaces the live one.
- **Deploys restart one service at a time.** Earlier deploys stopped the balls for about 13 seconds. The first deploy done this way left no gap over 3 seconds.
- **AI commentary lines must name what happened.** Some early lines did not fit the ball, so lines without a matching word are ignored.
- **Innings summaries are always written by the AI,** not only while someone is watching, because the next visitor sees them.
- **Latency from India depends on the network route.** The app delivers in at most 35 ms measured on the server, but packets between one Indian home connection and Sydney were often lost (the server re-sent about 17% of TCP segments). Best fix: CloudFront, once AWS verifies the account.
- **No break between matches.** A 15-second pause would break the "a ball at least every 3 seconds" rule, so the next match starts with the next ball.
- **An admin pause ends by itself after 60 seconds,** so the demo cannot be left stopped.
- **The leaderboard is a SQL query, not a Redis sorted set.** It is only recalculated once per over, and one source of truth cannot drift.
- **An over cut short by the end of an innings is scored on the runs it had.** Otherwise those predictions would wait forever.
- **Live link uses Caddy and sslip.io, not CloudFront and nginx.** AWS refuses CloudFront until Support verifies the account. Aditya approved opening ports 80 and 443 publicly. Caddy gets the HTTPS certificate and load-balances `api1`/`api2`. Trade-off: no CDN, and the hostname depends on the free sslip.io DNS service.
- **Groq's free tier is 100 requests a day per model** (read from its response headers), far below one call per ball. Plan: the LLM writes reusable commentary lines per ball situation with player placeholders, which are stored and reused. Most of the quota is kept for Ask and moderation.
- **Gemini fallback model:** `gemini-3.1-flash-lite` answered in about 1.4 s from the server. Several larger Flash models returned 503 or took over 8 s, and the 2.5 models returned 404.
- **Node 24 instead of 20.** Node 20 is past end-of-life and the current Vitest needs newer Node types.
- **Region is Sydney (`ap-southeast-2`), not Mumbai.** An organization policy on the AWS account refuses EC2 in Mumbai and the other regions tried. Trade-off: extra latency for Indian users, to be measured against the 1-second limit on the live link.
- **API keys are checked and copied to the server by Aditya.** The Claude Code settings deny access to `.env`, so Claude never reads it.
