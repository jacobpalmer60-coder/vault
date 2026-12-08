# Private trade evaluation archives

The public Vault Pages site cannot safely hold a GitHub token. The optional owner-operated archive bridge uses the authenticated GitHub CLI on the owner's PC. Other managers' scenarios stay local unless they explicitly pair their own compatible uploader. No crawler, Neon, Render, or scheduled validation changes.

## Setup (Windows PowerShell, from the Vault repository)

1. Pull main, install Node 20+ and GitHub CLI if needed, then authenticate with `gh auth login` if not already logged in.
2. Create the private repository once: `gh repo create jacobpalmer60-coder/vault-trade-archives --private --add-readme`. If it already exists, verify that it is private; do not recreate it.
3. Run `node scripts/trade-archive-bridge.cjs`. Keep the process open while using Vault. It accepts only loopback requests from Vault's GitHub Pages origin with its pairing code.
4. In the calculator, choose **Connect GitHub backup** and enter the printed pairing code locally. Never paste it into chat or share it. The browser may request local-network access; permit it only for your own Vault bridge.
5. The browser batches saved scenarios (including existing local history for the active league) and marks them received only after the bridge writes encrypted files. Every five minutes the bridge uploads queued files to date-based private releases using gh; unsuccessful uploads retain the encrypted files. The on-page receipt means saved to the PC queue, not confirmed on GitHub. Disconnect using the same control to stop new uploads.

The encryption key is stored outside the repo at `~/.vault-trade-archive/archive.key`. Keep a secure offline backup; losing it makes the archives unreadable. The pairing code is a scoped local credential, not a GitHub token. Keep both private. Deleting browser data can lose unsynced evaluations. The bridge is not a multi-user authentication system, does not restore archives to other devices, and must not be exposed on the LAN or internet. GitHub upload is not active until setup is completed.

## Research export

Download encrypted `scenarios-*.bin` release assets from the private repo into an offline folder. Run `node scripts/unpack-trade-archives.cjs <folder> <output.jsonl>` with the original key on the same PC. Keep the plaintext output outside the public Vault repository. It deduplicates by league, package identity and timestamp. Research SQLite ingestion is a separate step.
