# Interview prep

Paths are inside `server/src/` unless they say otherwise. Open each file as you read about it.

## 1. The whole system in one paragraph

A simulator bowls a ball every 2.5 seconds. It stores the ball in Postgres with a growing number called `seq`, then announces it on Redis. Two copies of the API are listening to Redis, and each one passes the ball to the fans connected to it. Caddy is the reverse proxy in front: it handles HTTPS and shares fans between the two copies. The AI writes commentary and answers questions, but it is never in the path of a ball.

### The life of one ball

| Step | What happens | Where |
|---|---|---|
| 1 | The timer fires | `simulator/simulator.ts`, `start` |
| 2 | Decide the outcome | `simulator/engine.ts`, `drawBall` |
| 3 | Lock the match row, insert the ball, score the over if it ended | `simulator/simulator.ts`, `bowlNow` |
| 4 | Publish to Redis | `realtime/events.ts`, `publishEvent` |
| 5 | Each API copy receives it | `realtime/server.ts`, `attachWebSockets` |
| 6 | Send to every fan | `realtime/hub.ts`, `publish` and `broadcast` |
| 7 | The browser adds it to the feed | `web/src/useMatch.ts` |
| 8 | Commentary follows separately | `ai/commentary.ts`, `commentOn` |

## 2. The three walkthrough questions

### How does a reconnecting fan get missed balls?

> Every ball has a number, `seq`, that only goes up. The browser remembers the last one it saw and sends it when it reconnects. The simple approach has a race: if I read the missed balls and then start listening, a ball bowled in between is lost. So I start listening first and keep new balls in a waiting list. Then I read the missed balls from Postgres and send them. Then I send the waiting list, skipping any number I have already sent. That gives no gaps and no duplicates. It only works because the simulator stores a ball before it announces it. I have a unit test that forces a ball to arrive in the middle of a replay.

Show: `realtime/hub.ts` (`join`, `replay`), `server/test/hub.test.ts`.

### How do you stop the AI from inventing stats?

> The AI never looks anything up and never writes SQL. For a question, it only picks a tool from a fixed list, like "top scorer". My code calculates the facts from the stored balls. The AI then turns those facts into a sentence, and I check that sentence: every number and every player name must be in the facts. If anything is extra, I throw it away and use a plain sentence built by code. If no tool fits, like "who will win the World Cup", it refuses. The limit is that it could still use a correct number in the wrong place, so I also require the key fact to be in the answer.

Show: `ask/service.ts` (`answerQuestion`), `ask/tools.ts`, `ai/grounding.ts` (`isGrounded`).

### What breaks first at 100,000 fans?

> Sending. One ball to 100,000 fans every 2.5 seconds is 40,000 sends a second, and my two Node processes run on one small machine. I would add many WebSocket servers. The design allows that, because they only share Redis and Postgres. Next is a reconnect storm: if everyone drops and returns together, all the replays hit Postgres. The browser already waits a random, growing time, and I would keep recent balls in memory. After that come chat volume, Redis, and the AI limits. I measured 50 clients, so the larger numbers are estimates.

## 3. The hard parts, simply

**Redis pub/sub.** A radio station. The simulator broadcasts, and every API copy is tuned in. If a radio is off, it misses the message, and nothing is kept. That is why Postgres is the real record, and why the hub fills any jump in `seq`. *Not chosen:* the simulator calling each API copy, because it would need to know them all.

**Only one simulator** (`simulator/leaderLock.ts`). A key in Redis that expires after 10 seconds, like a talking stick. The holder keeps renewing it. If it crashes, the key expires and another can take over. If two ever ran together, the primary key (`match_id`, `seq`) would refuse the second copy of a ball.

**Prediction locking** (`predictions/service.ts`, `predict`). Checking "has the over started?" and then saving is a race. Predictions take a shared lock on the match row, so many fans can save together. The simulator needs an exclusive lock on that row to store a ball. So the two can never overlap.

**Scoring** (`scoreOver`). It is in the same transaction as the over's last ball, so either both are saved or neither is. `points IS NULL` makes it idempotent.

**Rate limit** (`chat/rateLimit.ts`). A sorted set in Redis holds the times of recent messages: remove those older than 10 seconds, count, then add. It is a Lua script, so it is one step, even when two API copies ask at once. *Not chosen:* a fixed window, which allows 10 messages around its edge.

**Moderation** (`chat/moderation.ts`). A word list first, because it is instant and free. Then the AI, for insults without bad words. If the AI is down, the message is allowed.

**AI budget** (`ai/llm.ts`). Groq gives 100 requests a day per model. So each task has its own daily limit, falls back to other models, and gets `null` if nothing answers. Every caller has a plan for `null`.

**Commentary** (`ai/commentary.ts`). About 34,000 balls a day cannot each have an AI call. The AI writes lines with `{batter}` and `{bowler}` gaps, and they are reused. Wickets and sixes get live lines while someone is watching, up to a daily limit. *Be open about this if asked.*

**Offline app** (`web/public/sw.js`). A service worker is a script the browser keeps for the site. It saves the page files, so the app opens without a network. The last score is in `localStorage`.

## 4. Likely questions

1. **Why plain WebSockets, not Socket.IO?** Socket.IO has its own protocol, so a normal WebSocket client cannot connect. The contract asks for `/ws` with JSON.
2. **Why store before publishing?** Otherwise a fan could see a ball that is missing from the replay.
3. **What if Redis goes down?** Live updates, chat posting and Ask stop. Reading matches, balls and the leaderboard still works. The simulator stops because it cannot renew its lock. When Redis returns, the simulator resumes from the last stored ball.
4. **What if Postgres goes down?** No new balls. The simulator reloads its state from the database before it continues.
5. **What if the simulator restarts mid-over?** It reads the current match's balls and replays them through `applyBall` to rebuild the exact state.
6. **How does JWT checking work?** The server signs the user ID and role with a secret. On each request it checks the signature and the expiry. No database lookup is needed.
7. **Can a fan make themselves an admin?** No. Sign-up ignores any `role` sent, and changing the token breaks its signature.
8. **401 or 403?** 401: we do not know who you are. 403: we know, and you may not.
9. **Why bcrypt?** It is slow on purpose and adds a random salt, so stolen hashes are hard to crack.
10. **Why a unique constraint and not just a check?** Two requests can both pass a check at the same moment. The database lets only one through.
11. **Why is the leaderboard not in Redis?** SQL gives one source of truth, and it is calculated once per over.
12. **What happens when the AI times out?** Commentary uses a template, Ask uses a sentence built by code, and chat relies on the word list.
13. **How do you handle prompt injection?** The question is sent as data. More importantly, the worst it can do is pick a wrong tool, and the number check still applies.
14. **How is the run rate calculated?** Runs × 6 ÷ legal balls. 3.3 overs means 21 balls, which is 3.5 overs.
15. **How do wides and no-balls work?** They add runs but are not legal balls, so the over does not move on.
16. **How do you notice dead connections?** The server pings every 25 seconds and closes sockets that did not answer. The browser reconnects after 12 seconds of silence.
17. **What about a very slow client?** If too much data is waiting for it, it is disconnected. It can reconnect and replay.
18. **How do you prevent SQL injection?** Parameterized queries everywhere (`$1`, `$2`).
19. **Why allow every origin in CORS?** We use bearer tokens, not cookies, so another site cannot act as the user.
20. **How is the site deployed?** `scripts/deploy.sh` pulls the code, builds it, checks that it starts, then replaces one service at a time.
21. **What went wrong while building?** A library's types were out of date, so a build passed its tests and crashed at startup, and the site was down for about 5 minutes. Now every build must load before it replaces the live one.
22. **Why Sydney?** The AWS account may only use EC2 there. CloudFront would help fans in India, and it is waiting for AWS to verify the account.
23. **How do push notifications work?** The browser gives us an address at its push service. We send an encrypted message there, signed with our VAPID key, and the service worker shows it.
24. **What would you do next?** A CDN, a memory buffer of recent balls, and several matches at once.
25. **Did you use AI?** Yes, I used Claude Code for coding, tests, documentation and deployment, as the README's AI usage log says. Then explain any part they pick.

## 5. Concepts to revise

- **Reverse proxy and load balancing:** `Caddyfile`
- **WebSocket:** one connection that stays open both ways. `realtime/server.ts`
- **Pub/sub:** `realtime/events.ts`
- **Transactions and row locks:** `inTransaction` in `matches/repository.ts`, `predict` in `predictions/service.ts`
- **Idempotency:** `scoreOver`, and skipping an old `seq` in the hub
- **Indexes:** `server/migrations/001_init.up.sql`
- **Middleware:** `auth/middleware.ts`
- **Exponential backoff with jitter:** `reconnect` in `web/src/useMatch.ts`
- **Service worker:** `web/public/sw.js`

## 6. A 2-hour plan

| Time | Do this |
|---|---|
| 0:00–0:15 | Use the live site. Predict, chat, ask, and switch your network off and on. |
| 0:15–0:45 | Follow one ball through the table in section 1, with the files open. |
| 0:45–1:15 | Read `hub.ts`, `predictions/service.ts`, `ask/service.ts` and `grounding.ts` slowly. |
| 1:15–1:40 | Say the three answers in section 2 aloud, in your own words, until you need no notes. |
| 1:40–2:00 | Cover the answers in section 4 and test yourself. Mark the weak ones and reread them. |
