WAITING_FOR_ADITYA

**Question:** have you opened the free AWS Support case ("Account and billing") asking AWS to verify the account for CloudFront? If AWS has not replied by the morning of 27 December, can you sign up for Azure for Students and run `az login`, so the server can move to India?

# Status (newest first)

**Live URL:** https://16-178-63-211.sslip.io

## 26 Dec 2026, night: built and live

- **Live:** M1 to M7, G1, G2, offline scorecard, voice Ask, wicket notifications.
- **Tests:** 40 unit tests and 17 contract tests pass, the contract tests on the live link too. CI is green.
- **50 clients, measured on the server through the public link:** pass, slowest delivery 23 ms (59 ms just after a reboot).

**Open:**
1. **Delivery from India can take more than 1 second.** Every 50-client run from Aditya's PC failed the limit because of packet loss on the way to Sydney. Fix: CloudFront or a server in India.
2. **Wicket notifications in Chrome:** sign-up works, but no notification arrived in an automated Chrome window within 60 s. Edge received one in 4.5 s. Needs a check in a normal Chrome.
3. **Voice Ask:** tested with simulated speech only. Needs a check with a real microphone.

**Good to know:**
- SSH and `scripts/deploy.sh` work only from the IP address Aditya had on 26 December. If it changes, update the port 22 rule in the AWS security group `krikbuzz`.
- Estimated AWS cost until 31 January: $25 to $30, paid from the credits.
