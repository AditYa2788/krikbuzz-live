# Build log (newest first)

## 26 Dec 2026
- **Region is Sydney (`ap-southeast-2`), not Mumbai.** An organization policy on the AWS account refuses EC2 in Mumbai and the other regions tried. Trade-off: extra latency for Indian users, to be measured against the 1-second limit on the live link.
- **API keys are checked and copied to the server by Aditya.** The Claude Code settings deny access to `.env`, so Claude never reads it.
