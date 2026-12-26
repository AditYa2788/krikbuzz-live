WAITING_FOR_ADITYA

**Question:** can you try voice Ask once more on the live link with your own microphone?

# Status (newest first)

**Live URL:** https://krikbuzz.indiasouthcentral.cloudapp.azure.com

## 27 Dec 2026: moved to India

- **50 clients from Aditya's PC:** pass twice, slowest delivery 259 ms and 196 ms. Every run against Sydney had failed.
- **Contract tests:** all 18 pass on the new link. The site returns 31 s after a reboot.
- **AI:** working on the new server for commentary, Ask and chat moderation.
- **Wicket alerts:** working in Aditya's own Chrome.

**Open:**
1. **Voice Ask:** now shows words live in Chrome, and says when to start speaking. Works in Chrome and Edge with recorded speech. Needs one more check with a real microphone.

**Good to know:**
- SSH and `scripts/deploy.sh` work only from the IP address Aditya had on 27 December. If it changes, update the `ssh` rule in the Azure network security group `krikbuzz`.
- Estimated cost until 31 January: $30 to $60 of the $100 student credit. Azure lists no Hyderabad price, so check the real spend after a day or two.
- The old Sydney server (https://16-178-63-211.sslip.io) is still running as a spare.
