# Pathways daily backups

The private GitHub Actions workflow runs at 20:47 UTC (02:17 India time the next day). GitHub may delay a scheduled run. Manual runs are available under Actions → Pathways encrypted backup. Each successful run keeps an encrypted artifact for 30 days. A separate GitHub Actions job uploads the encrypted artifact to the private Daily archives folder on Drive and checks its parent, privacy, size and checksum. No Mac or running Codex session is required. Existing Drive files are retained. GitHub keeps its artifact even if the Drive step fails. Open the failing run and re-run failed jobs before the artifact expires. Keep Actions workflow failure notifications enabled.

The Drive job uses PATHWAYS_DRIVE_TOKEN (rclone OAuth with drive.file scope) and PATHWAYS_DRIVE_FOLDER (folder ID). The read-only database secret is only passed to the snapshot step. Keep the folder private and named Daily archives. For revoked authorization, reauthorize the same Google account and client with drive.file scope and update the GitHub Actions secret using a private stdin pipe. Never post credentials in chat or logs. A change of OAuth client requires a folder created by the new client.

The workflow uses PATHWAYS_BACKUP_URL, a dedicated Neon read-only login, and the public key in scripts/backup-public.txt. It creates a PostgreSQL custom dump with a row fingerprint manifest, encrypts it with a fresh AES-256-GCM key, and wraps that key with RSA-3072/OAEP-SHA256. The private key stays outside the repository. Update the table list and grant SELECT to the backup role when adding tables. This implementation is sized for the current database, with a 128 MiB subprocess limit.

## Recovery on another computer

Download a daily .pwa and the passphrase-protected pathways-recovery.pwk. Use a trusted copy of this repository and install Node.js 22+ and PostgreSQL 18 client and server tools. Run as a regular user. On macOS with zsh, in the project directory run the following. Never put the passphrase in a command, chat, or file.

```zsh
read -rs 'pass?Recovery passphrase: '
printf '%s' "$pass" | RECOVERY_FILE="$HOME/Downloads/pathways-recovery.pwk" node scripts/backup-drill.mjs "$HOME/Downloads/REPLACE-WITH-ARCHIVE.pwa"
unset pass
```

Set PG_BIN to the PostgreSQL 18 bin directory if different from /Library/PostgreSQL/18/bin. On the original Mac the local private key in ~/.config/pathways-backup is used automatically without RECOVERY_FILE. Protect the passphrase separately from Drive. Earlier PWA1 manual archives require their original individual keys.

The drill restores in a private temporary PostgreSQL cluster, compares every public table's rows, index and constraint names, and school totals, then removes the cluster. It ignores Neon-specific pg_attver column settings during local replay. It never switches production or replaces live data. For actual disaster recovery, preserve the verified restore in a separate target and review it before switching services. Provider roles, service credentials and point-in-time recovery are outside this snapshot.

Run a new local snapshot and restore test with `node --env-file=.local/.env.backup scripts/backup-drill.mjs`. Do not use the app owner's credentials for scheduled backups.
