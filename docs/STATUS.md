# Status (newest first)

> **Needed from Aditya (free, not blocking the build):** open an "Account and billing" case in the AWS Support console asking AWS to verify the account for CloudFront. Without it, viewers on a poor route from India to Sydney can see balls arrive later than 1 second. Backup plan: Azure for Students, with a server in India.

**Live URL:** https://16-178-63-211.sslip.io

## 26 Dec 2026, evening

- Live: health check, signup/login/roles (M1), simulator and scoreboard (M2), WebSocket fan-out and replay across `api1` and `api2` (M3, G1).
- Being deployed: predictions and leaderboard (M4).
- Next: chat (M5), commentary and Ask (M6), web app (M7).
- 50-client test, run on the server through the public link: **PASS**, p50 5 ms, max 35 ms, 800 deliveries, replay correct.
- 50-client test, run from Aditya's PC: **FAIL**, p95 about 3.0 s, 47 of 50 clients got every ball in time to be counted. TCP connections from that PC to Mumbai were clean, but those to Singapore and Sydney often stalled for a second or more.
