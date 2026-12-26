# Architecture

```mermaid
flowchart LR
  Fan[Web app / PWA] -- HTTPS and WSS --> Caddy
  Caddy --> API1[api1]
  Caddy --> API2[api2]
  API1 & API2 <--> Redis[(Redis)]
  API1 & API2 <--> PG[(Postgres)]
  Sim[Simulator, one only] -- "1. store ball" --> PG
  Sim -- "2. publish ball" --> Redis
  Sim & API1 & API2 -. "with time limits" .-> LLM[Groq, then Gemini]
  Sim -. wickets .-> Push[Browser push services]
```

Everything runs with Docker Compose on one Azure `B2als_v2` server (2 processors, 4 GB) in Hyderabad, India. Caddy serves the web app, handles HTTPS, and shares requests between two copies of the API.

## The life of a ball

1. The simulator draws the next ball from the match state (`simulator/engine.ts`).
2. In **one transaction** it locks the match row, stores the ball with the next `seq`, and scores the over if this was its last ball (`simulator/simulator.ts`).
3. It publishes the ball to the Redis channel `match:demo:events`.
4. Both API copies receive it and send it to their own WebSocket clients (`realtime/hub.ts`).
5. Only then does the AI commentary start. It arrives later as its own message, so it can never delay a ball.

The ball is **stored before it is published**. So if any fan has heard of a ball, a reconnecting fan can also find it in the database.

## Data model

| Table | Key | Purpose |
|---|---|---|
| `users` | `id`, unique `email` | Accounts, bcrypt hash, role |
| `matches` | `id` | `demo`, with its current `cycle` |
| `balls` | (`match_id`, `seq`) | Every delivery. The source of truth |
| `commentary` | (`match_id`, `seq`) | One line per ball, from the AI or a template |
| `commentary_lines` | (`situation`, `text`) | Reusable AI lines |
| `predictions` | unique (`match_id`, `cycle`, `innings`, `over`, `user_id`) | One per fan per over |
| `chat_messages` | `id` | Chat history |
| `innings_summaries` | (`match_id`, `cycle`, `innings`) | Summary and highlights |
| `push_subscriptions` | `endpoint` | Browsers that want wicket alerts |

The demo match loops forever. Each new match is a new **cycle**. `seq` never restarts, so `since` always means the same thing. Predictions include the cycle, because "innings 1, over 5" happens again in every match.

The scoreboard is one pure function over the balls (`matches/scoreboard.ts`). Redis only holds a copy of the latest result for new visitors.

## Replay without gaps or duplicates

The danger: a ball bowled between "read the missed balls" and "start listening" would be lost. So the order is reversed (`Hub.join`):

1. Start listening first, and put live messages in a waiting list.
2. Read `seq > since` from Postgres and send those balls.
3. Send the waiting list, skipping any `seq` already sent.
4. Go live.

Every client has a `lastSeq`, and nothing at or below it is sent again. Redis pub/sub forgets messages when a connection drops, so the hub also watches for a jump in `seq` and fills the hole from Postgres.

**`since=0`** means a fan who has seen nothing. The match never ends, so its history grows by about 34,000 balls a day, and sending all of it would keep that fan behind the live ball. They get the latest 500 balls instead. Any other `since` gets every ball after it.

## Predictions

- **Locking:** saving a prediction takes a shared lock on the match row, then checks that no ball of that over exists. Storing a ball takes an exclusive lock on the same row. So a prediction is either saved before the over's first ball, or it sees that ball and is refused with 409.
- **No doubles:** a unique constraint in the database, not a check in code.
- **Scoring:** in the same transaction as the over's last ball, and only where `points IS NULL`. A crash cannot leave an over unscored, and nothing is scored twice.

## Keeping the AI honest

**Ask the match** (`ask/service.ts`):

1. The AI picks one tool from a fixed list, such as `top_scorer`, or `none`. It never writes SQL.
2. The server works out the facts from the stored balls.
3. The AI puts those facts into a sentence.
4. The server checks the sentence. Every number and every player in it must be in the facts, and it must mention the key fact. If not, a ready-made answer built from the facts is used.
5. For `none`, the reply is a fixed refusal.

If the AI is down, keyword matching picks the tool, so common questions still work.

**Limits of the check:** it catches invented numbers and players, but not a sentence that uses a correct number in the wrong place.

**Reusable commentary** may not contain digits, scores or milestones, and must name what happened. **Moderation** uses a local word list first, then the AI.

**Budget:** Groq's free tier allows 100 requests a day per model (measured in December 2026). Each task leads with a different model where possible, has its own daily limit in Redis, and has a plan for when there is no AI.

## Trade-offs

| Choice | Why | Cost |
|---|---|---|
| Plain WebSockets, not Socket.IO | Any client can connect | We wrote reconnect and replay ourselves |
| Raw SQL, not an ORM | Locks and constraints are visible | More typing |
| Leaderboard from SQL, not a Redis sorted set | One source of truth. It is only recalculated once per over | Slower with very many players |
| Chat stays open if the AI is down | A failed AI service should not stop the chat | Only the word list guards it then |
| JWT for 7 days | No session lookup on each request | A token cannot be cancelled early |
| Everything on one machine | No cost, simple | If it stops, everything stops |
| One region (Hyderabad), without a CDN | Most fans are in India, so the server is close to them | Fans far from India wait longer |

## What breaks first at 100,000 fans

These are estimates. We measured 50 clients from a home connection in India (slowest delivery 259 ms) and 500 clients from the server itself through the public link (slowest delivery 135 ms).

1. **Sending.** One ball to 100,000 fans every 2.5 s is 40,000 sends a second, before scores and chat. Two Node processes on a small machine cannot do that, and memory for that many sockets runs out too. *Already done:* each message is turned into text once and shared, and slow clients are dropped. *Next:* many WebSocket servers behind a load balancer, with roughly 5,000 to 10,000 fans each.
2. **Everyone reconnecting at once.** After a network failure, 100,000 replays would hit Postgres. *Already done:* random, growing reconnect delays. *Next:* keep the last few hundred balls in memory on each server, which covers nearly every replay.
3. **Chat.** If 1% of fans send a message each second, that is 1,000 messages a second, each going to everyone. *Next:* slow mode, sampling, and chat rooms.
4. **Redis pub/sub.** Its load grows with the number of servers. *Next:* separate channels for chat and balls, then Redis Cluster or a message broker.
5. **AI limits.** Commentary is already made once per ball and shared. Ask and moderation grow with the number of fans, so they need a paid plan and more caching.
