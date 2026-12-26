# Submission

- **Repo:** https://github.com/AditYa2788/krikbuzz-live
- **Live link:** https://krikbuzz.indiasouthcentral.cloudapp.azure.com

## What you built, in 3 lines (522 of 600 characters)

```
Krikbuzz Live is a real-time cricket match centre: ball-by-ball scores, over predictions, moderated fan chat, and AI answers that use only the match data.
Built with React, Node, Postgres and Redis. Two API servers share a WebSocket feed. Each ball is stored before it is sent, so a returning fan gets every missed ball. The AI picks from fixed tools, and invented numbers are rejected.
Next: more WebSocket servers behind a load balancer, recent balls kept in memory for mass reconnects, and several live matches at once.
```

## Before you submit

- [x] The repo is public and was created on 26 December 2026
- [x] No secrets in the repo or its history (scanned in CI)
- [x] The live link opens in a fresh browser profile
- [x] README: setup, `.env.example`, test logins, feature status, AI usage log
- [x] ARCHITECTURE: diagram, data model, trade-offs
- [x] Required endpoints and names kept exactly (17 contract tests pass on the live link)
- [ ] **Aditya:** read the form's statement, "I built this myself and understand every line", before ticking it
- [ ] **Aditya:** try voice Ask with a real microphone, and wicket alerts in your normal Chrome
- [ ] **Aditya:** the live link must stay up until 31 January, so leave the Azure server running
