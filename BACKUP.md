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

## Dedicated Drive client migration

Use a dedicated Google Cloud project with the Drive API enabled, a Desktop app OAuth client and an External audience in production. Request only drive.file. Keep the downloaded client JSON outside the repository. On the trusted Mac, run `node scripts/authorize-drive.mjs /absolute/path/to/downloaded.json` and approve the dedicated client with the Drive owner account. This one-time setup uses a loopback redirect, PKCE and a private pipe to store the refreshed grant as PATHWAYS_DRIVE_OAUTH in the private repository. The uploader runs on GitHub without requiring this computer.

The new client creates a private folder named Pathways daily backups. Move it into Pathways Backups without changing sharing or its name. Run `gh workflow run pathways-backup.yml -f verify_dedicated=true`. Verify the cloud job, Drive metadata, and a disposable restore of the new file. Only then enable scheduled use with `gh variable set PATHWAYS_DEDICATED --body true` and verify a normal run. While the original credential is retained, setting this variable to false restores the original uploader. A failed dedicated upload fails the job rather than silently switching identities. Run local tests with `node --test scripts/drive-dedicated.test.mjs`.

## Daily verification and email

Pathways backup reports runs after each completed main-branch backup, including manual runs. It downloads the encrypted artifact on a separate GitHub runner and checks the private Drive copy by filename, size and MD5 without creating files. It does not decrypt records or perform a daily database restore. The existing Pathways mail sender delivers the result to the operator. PATHWAYS_BACKUP_NOTIFY authenticates this fixed-recipient request. Its SHA-256 digest is configured in server/backup-alert.js.

An independent GitHub schedule checks the 02:17 IST slot at 04:17 IST and retries at 04:47 IST if delivery was not acknowledged. Manual runs cannot substitute for the scheduled backup. An overdue report can be followed by a report when the run completes. GitHub schedules may be delayed. Keep GitHub failure alerts enabled in case Render or Gmail cannot deliver the report. Both jobs depend on GitHub Actions.

## Automatic recovery

A failed backup, an unconfirmed Drive copy or an overdue scheduled run triggers one fresh encrypted backup inside the GitHub report workflow. Recovery can proceed even if the initial email fails. A separate job compares the new artifact against Drive and emails the outcome. Failed or unverified recovery leaves a failed Actions run for investigation. The nested backup cannot trigger another report workflow. The second watchdog checks for an existing recovery before starting one. A delayed original run may still complete.

To rehearse, manually run Pathways backup reports on main with scenario missing or failed. Each rehearsal creates one real read-only encrypted snapshot and sends a test-labelled recovery report. It leaves the schedule and existing snapshots intact.

For a notification-only test, choose retry_failed. The workflow skips verification and backup jobs, simulates a failed retry, and sends one labeled failure report through the usual mail step.

The controls migration adds four tables. Snapshots include access policies, affiliation decisions and activity events. RequestWindow contains expiring throttle counters. Its schema is restored with empty counters. Restore verification accepts both the original 15-table layout and the expanded 19-table layout. Preserve the dedicated Render authenticator encryption key separately from database archives. Test restores use a disposable local PostgreSQL cluster and never replay into Neon.

The pilot review migration extends the archive to 22 tables by adding StudentReview, GuidanceReview and BackupReceipt. The snapshot checker still recognizes legacy 15- and 19-table restores. RequestWindow remains schema-only. Scheduled receipts use the original backup's creation time to identify the 02:17 IST slot. Manual backups, unsuccessful reports and recovery exercises never certify a scheduled run. See PILOT.md for independent monitoring limitations.

## Read-back rehearsal

Dedicated uploads also download the encrypted bytes and compare them to the original. To check an existing successful main backup, run the read-only workflow “Read back an encrypted Drive backup” with its numeric run ID during GitHub artifact retention. It compares the private Drive file to that run's archived ciphertext. It cannot decrypt the file and never uploads a missing copy.

For a complete independent rehearsal, use a clean trusted second machine with Node, PostgreSQL 18 tools and the reviewed backup script. Obtain the private Drive copy and the separately protected recovery package. Disconnect production credentials. Follow the recovery command above with RECOVERY_FILE and PG_BIN set. Record elapsed time, archive date, manifest result and cleanup. Do not transfer recovery secrets to GitHub. A local restore using the original key does not prove off-device key recovery.
