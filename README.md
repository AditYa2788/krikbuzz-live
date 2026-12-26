# Krikbuzz Live

A live cricket match centre. A simulated T20 match runs all day, and every fan sees each ball within a second. Fans can predict the next over, chat, and ask questions that are answered only from the match data. A fan who loses their connection gets every missed ball, in order, when they return.

**Live link:** https://krikbuzz.indiasouthcentral.cloudapp.azure.com

| Test login | Email | Password |
|---|---|---|
| Fan | `fan@krikbuzz.demo` | `KrikFan2026` |
| Admin | `admin@krikbuzz.demo` | `KrikAdmin2026` |

These accounts are for the demo only. You can watch without logging in. Predicting and chatting need an account.

## Feature status

| Feature | Status | Notes |
|---|---|---|
| M1 Auth and roles | ✅ | bcrypt, JWT (7 days), roles checked on the server |
| M2 Live feed and scoreboard | ✅ | A ball every 2.5 s, stored with an increasing `seq` |
| M3 Realtime and replay | ✅ | Plain WebSockets, race-free replay from `since` |
| M4 Predictions | ✅ | Locked by a database transaction, scored once, live leaderboard |
| M5 Fan chat | ✅ | 5 messages per 10 s, word list plus AI moderation |
| M6 AI | ✅ | Commentary for every ball. Ask uses fixed tools and a number check |
| M7 Product quality | ✅ | Mobile first, loading, empty and error states, keyboard and screen-reader basics |
| G1 Two instances | ✅ | `api1` and `api2` behind Caddy, joined by Redis pub/sub |
| G2 Innings summary | ✅ | A summary and 3 highlights when an innings ends |
| Bonus: offline scorecard (PWA) | ✅ | Opens without a network and shows the last saved scorecard |
| Bonus: wicket notifications | ✅ | Received in Chrome and Edge within 5 s of a wicket. The computer must allow notifications |
| Bonus: voice Ask | ⚠️ | Records a short question, turns it into text with Groq Whisper, and reads the answer aloud. Chrome on a computer also shows the words live. Our server does not store recordings |

**How commentary uses AI.** The match bowls about 34,000 balls a day, and the free AI quota is far smaller. So the AI writes reusable lines for each kind of ball ("caught", "four"), and the server fills in the players. While someone is watching, wickets and sixes also get a line written for that exact ball, up to a daily limit. If no AI line is available, a built-in template is used.

## Run it locally

You need Docker, and Node 24 for the tests.

```bash
cp .env.example .env    # then fill in the values
docker compose --env-file .env up -d --build
# open http://localhost
```

The AI keys are optional: without them, the app uses templates, keyword matching and the word list.

```bash
cd server && npm ci
npm test                                            # unit tests, no database needed
SITE_URL=http://localhost npm run test:contract     # contract tests against a running stack
node ../loadtest/ws50.ts http://localhost           # 50-client test
```

For frontend work: `cd web && npm ci && API_URL=http://localhost npm run dev`.

## API

Errors look like `{ "error": "CODE", "message": "..." }`. Send the token as `Authorization: Bearer <token>`.

| Request | Response |
|---|---|
| `GET /api/health` | `{ "status": "ok" }` |
| `POST /api/auth/signup` `{email, password, name}` | 201 `{ token, user }`. 409 if the email is taken |
| `POST /api/auth/login` `{email, password}` | `{ token, user }`. 401 if wrong |
| `GET /api/matches` | `{ matches: [...] }` with the current score |
| `GET /api/matches/:id/balls?since=<seq>` | `{ balls: [...], hasMore }`: every ball after `seq`, oldest first |
| `POST /api/matches/:id/predictions` `{innings, over, bucket}` | 201. 409 `PREDICTION_LOCKED` or `DUPLICATE_PREDICTION`. 422 if invalid |
| `GET /api/matches/:id/leaderboard` | `{ leaderboard: [{ rank, userId, name, points }] }` |
| `POST /api/matches/:id/chat` `{text}` | 201. 422 `MESSAGE_BLOCKED`. 429 with `Retry-After` |
| `POST /api/matches/:id/ask` `{question}` | `{ answer, tool, source }` |
| `POST /api/matches/:id/ask/voice` (audio, up to 1 MB) | `{ question }`: the speech as text, ready for `/ask` |
| `POST /api/matches/:id/simulate` `{action}` | Admin only. 401 without a token, 403 for a fan |

- **Paging:** `/balls` returns at most 5,000 balls. If `hasMore` is true, call again with the last `seq`.
- **`since=0`:** the match never ends, so a fan who has seen nothing gets the latest 500 balls. Any other `since` gets every ball after it. The WebSocket does the same.
- **Simulate actions:** `ball` (also the default for an empty body), `wicket`, `pause` (ends by itself after 60 s), `resume`, `reset-cycle`, and `speed` with `ms` from 500 to 3000.
- **Extra endpoints:** `GET /api/matches/:id`, `GET .../chat`, `GET .../predictions/me`, `GET .../summaries`, and `/api/push/*`.

**WebSocket:** `/ws?matchId=demo&since=<seq>`. Without `since`, you get live balls only.

```json
{ "type": "ball", "seq": 745, "innings": 1, "over": 5, "ballInOver": 3, "display": "4.3", "legal": true,
  "batter": "Virat Kohli", "bowler": "Mitchell Starc", "runs": 4, "extras": 0, "wicket": false,
  "scoreAfter": { "runs": 43, "wickets": 0, "overs": "4.3" } }
```

Other message types are `hello`, `score`, `commentary`, `chat`, `prediction_result`, `leaderboard` and `innings_summary`. Only `ball` has a top-level `seq`.

**Over numbers start at 1**, in balls and in predictions. The first over is `over: 1`, and its third ball displays as `0.3`. A wide or no-ball does not use up its ball number.

**Prediction scoring:** 10 points for the right bucket, and 3 for a bucket directly next to it. Extras count. If the innings ends during an over, that over is scored on the runs it had.

## Test results

- **Unit tests:** 69, covering the scoreboard, 200 full simulated matches, the replay race, prediction rules, AI guardrails and moderation.
- **Contract tests:** 21, run against the live link and, in CI, against a fresh copy of the whole stack.
- **50-client test** (`loadtest/ws50.ts`, 27 December 2026), run for a minute each time from a home connection in India against the live link:

| Run | Result | Median | 95% within | Slowest | Clients with every ball |
|---|---|---|---|---|---|
| 1 | Pass | 65 ms | 246 ms | 259 ms | 50 of 50 |
| 2 | Pass | 11 ms | 94 ms | 196 ms | 50 of 50 |
| 3 | Pass | 36 ms | 62 ms | 72 ms | 50 of 50 |

In a **10-minute run**, 50 fans dropped and reconnected 773 times. No ball was missed, repeated or out of order.

With **500 clients** connected from the server itself through the public link, all 500 got every ball, and the slowest delivery took 135 ms.

A run passes only if every delivery takes under 1 second. The test also reconnects with an old `since`, and every missed ball arrived in order with no duplicates. The two computers' clocks are matched to within about 15 ms, so very small times are approximate.

## AI usage log

- **My part:**
  - **Planning:** the idea, the project brief with its scope and priorities, and the final decisions.
  - **Deployment:** chose the hosting, set up the cloud accounts and keys, and decided to move the site to Azure.
  - **Debugging and product feedback:** tested the live site on my own computer, found problems with voice Ask and wicket alerts, and asked for words to appear live while speaking.
- **With AI assistance:** Claude Code (Anthropic) was used for implementation, tests, documentation, and help with debugging and deployment.
- **In the product:** Groq (`gpt-oss-120b`, `gpt-oss-20b`, `gpt-oss-safeguard-20b`, `qwen3.8-27b`) and Google Gemini (`gemini-3.1-flash-lite`, `gemini-3.5-flash-lite`), on free tiers, for commentary, Ask, moderation and summaries. Groq's `whisper-large-v3-turbo` and `whisper-large-v3` turn voice questions into text.
