WAITING_FOR_ADITYA

**Question:** can you copy the AI keys to the new server? In PowerShell, in the project folder:
`scp -i $HOME\.ssh\krikbuzz_azure .env azureuser@172.128.40.5:keys.env`

# Status (newest first)

**Live URL:** https://krikbuzz.indiasouthcentral.cloudapp.azure.com

## 27 Dec 2026: moved to India

- **50 clients from Aditya's PC:** pass twice, slowest delivery 259 ms and 196 ms. Every run against Sydney had failed.
- **Contract tests:** all 17 pass on the new link. The site returns 31 s after a reboot.

**Open:**
1. **AI keys are not on the new server yet.** Until then it uses commentary templates, keyword matching for Ask, and the chat word list.
2. **Wicket notifications in Chrome:** sign-up works, but no notification arrived in an automated Chrome window within 60 s. Edge received one in 4.5 s. Needs a check in a normal Chrome.
3. **Voice Ask:** tested with simulated speech only. Needs a check with a real microphone.

**Good to know:**
- SSH and `scripts/deploy.sh` work only from the IP address Aditya had on 27 December. If it changes, update the `ssh` rule in the Azure network security group `krikbuzz`.
- Estimated cost until 31 January: $30 to $60 of the $100 student credit. Azure lists no Hyderabad price, so check the real spend after a day or two.
- The old Sydney server (https://16-178-63-211.sslip.io) is still running as a spare.
