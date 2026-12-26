WAITING_FOR_ADITYA

**Question:** can you turn on notifications in Windows (Settings, System, Notifications), then try wicket alerts and voice Ask again on the live link?

# Status (newest first)

**Live URL:** https://krikbuzz.indiasouthcentral.cloudapp.azure.com

## 27 Dec 2026: moved to India

- **50 clients from Aditya's PC:** pass twice, slowest delivery 259 ms and 196 ms. Every run against Sydney had failed.
- **Contract tests:** all 18 pass on the new link. The site returns 31 s after a reboot.
- **AI:** working on the new server for commentary, Ask and chat moderation.

**Open:**
1. **Wicket alerts:** a real wicket reached Chrome in 3.1 s in a test window. On Aditya's PC, Windows notifications are switched off, which hides them.
2. **Voice Ask:** rebuilt to record a clip and transcribe it on the server. Works in Chrome and Edge with recorded speech. Needs a check with a real microphone.

**Good to know:**
- SSH and `scripts/deploy.sh` work only from the IP address Aditya had on 27 December. If it changes, update the `ssh` rule in the Azure network security group `krikbuzz`.
- Estimated cost until 31 January: $30 to $60 of the $100 student credit. Azure lists no Hyderabad price, so check the real spend after a day or two.
- The old Sydney server (https://16-178-63-211.sslip.io) is still running as a spare.
