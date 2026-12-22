# Runbook — Kartar Complaints

Everything an administrator or the IT person needs to do after the app is live.
Written to be followed by somebody who did not build it.

- **App:** https://complaints.kvpl.tech
- **API:** Node process `kartar-complaints-api` on `127.0.0.1:4101`, managed by PM2
- **Database:** MySQL `kartar_complaints` on the same droplet
- **Code and uploads:** `/var/www/kartar-complaints`
- **Uploads:** `/var/www/kartar-complaints/server/uploads` (never served directly by Nginx)

---

## 0. First-time server setup

Only needed once, on a fresh droplet. Everything after this is section 10.

**a. Packages**

```bash
sudo apt update && sudo apt install -y nginx mysql-server certbot python3-certbot-nginx rsync git
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

**b. Database**

```bash
sudo mysql
```

```sql
CREATE DATABASE kartar_complaints CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'kartar_complaints'@'localhost' IDENTIFIED BY 'a-long-random-password';
GRANT ALL PRIVILEGES ON kartar_complaints.* TO 'kartar_complaints'@'localhost';
FLUSH PRIVILEGES;
```

**c. Code and configuration**

```bash
sudo mkdir -p /var/www/kartar-complaints /var/www/kartar-complaints-web /var/log/kartar-complaints
sudo chown -R "$USER":"$USER" /var/www/kartar-complaints /var/www/kartar-complaints-web /var/log/kartar-complaints
git clone https://github.com/manrajjuneja/kartar-complaints.git /var/www/kartar-complaints
cd /var/www/kartar-complaints/server
cp .env.example .env
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # JWT_SECRET
npm ci && npm run vapid                                                    # VAPID key pair
nano .env    # set NODE_ENV=production, APP_URL, DB_PASSWORD, JWT_SECRET, both VAPID keys
```

**d. Tables and the first account**

```bash
cd /var/www/kartar-complaints/server
npm run migrate
npm run seed           # prints the first super administrator's password — save it
npm run seed:products  # loads the KVPL product / size catalog
```

**e. Web server and TLS**

```bash
cd /var/www/kartar-complaints
sudo cp deploy/nginx.conf /etc/nginx/sites-available/kartar-complaints
sudo ln -s /etc/nginx/sites-available/kartar-complaints /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d complaints.kvpl.tech
```

Point the subdomain's DNS A record at the droplet before running certbot, or it will fail.

**f. First deploy, then make it survive a reboot**

```bash
cd /var/www/kartar-complaints
./deploy/deploy.sh
pm2 startup        # run the command it prints
pm2 save
```

**g. Nightly backups**

```bash
sudo crontab -e
# add:
30 1 * * * /var/www/kartar-complaints/deploy/backup.sh >> /var/log/kartar-complaints/backup.log 2>&1
```

---

## 1. Daily checks (30 seconds)

```bash
pm2 status                     # kartar-complaints-api should be "online" with a low restart count
curl -s localhost:4101/api/health
```

A healthy response looks like:

```json
{
  "status": "ok",
  "database": "ok",
  "pushConfigured": true,
  "whatsappProvider": "logger",
  "time": "2026-08-22T04:10:00.000Z"
}
```

If `database` is not `ok`, go to section 9.

---

## 2. Adding a person

Do this in the app, not in the database.

1. Sign in as a **super administrator**.
2. **Account → People → Add**.
3. Fill in the full name and a username (their first name and surname initial works well, for example `harpreet.s`).
4. Set the role:
   - **RSH** — raises complaints and confirms at the dual-confirm step (own complaints and those raised by their Sales Managers). Sees own + team SM records.
   - **Sales Manager (SM)** — raises complaints under one parent RSH. Sees own records only. Cannot dual-confirm or close; the parent RSH confirms. When you pick this role, choose **Reports to RSH**.
   - **Back Office** — confirms material, confirms after solution, can enter cost.
   - **QC** — records observations and the solution.
   - **Management** — closes after both confirmations, dashboards and reports, can enter cost.
   - **Super administrator** — people, catalogs, and every operational step. Keep this to two people.
5. Add their phone number in the international format `919876543210` if you want WhatsApp messages to reach them. Leave it blank otherwise.
6. Save. The screen shows a **join link** and a **6-digit setup code**. Copy the link, or read out the code. They expire after 48 hours.
7. They open the link (or go to https://complaints.kvpl.tech/join and enter the code), choose their own password, and are signed in. Then follow section 3 to install the app.

> A person is never deleted, only deactivated. Deactivating keeps their task history intact for reports and signs them out of every device immediately.

---

## 3. Getting the app onto a phone

Send the person the app link. Then:

**Android (Chrome)**
1. Open the link.
2. Tap **Install app** in the banner, or the three-dot menu → **Add to Home screen**.
3. Open the app from the home screen icon, sign in.
4. Go to **Account** and tap **Turn on notifications**, then **Allow**.

**iPhone (Safari — it must be Safari, not Chrome)**
1. Open the link in Safari.
2. Tap the **Share** button (the square with the arrow) at the bottom.
3. Scroll and tap **Add to Home Screen**, then **Add**.
4. Close Safari. Open the app from the **home screen icon**.
5. Sign in, go to **Account**, tap **Turn on notifications**, then **Allow**.

Apple only allows notifications for apps opened from the home screen icon. If an iPhone user opens the link in Safari every time, they will never get notifications. The Account screen tells them so in plain words.

**Checking it worked:** the person taps **Send a test notification** on the Account screen. Administrators can also see who has working notifications in the **People** list — anyone showing no devices is relying on WhatsApp or on opening the app.

---

## 4. Somebody forgot their password

1. Sign in as super administrator → **Account → People**.
2. Tap the person → **New join code**.
3. Send them the new link or the 6-digit code. Their old password stops working until they set a new one on the join screen.

If **nobody** can sign in as super administrator, use the console script on the server:

```bash
cd /var/www/kartar-complaints/server
node db/reset-password.js <username>              # generates a password and prints it
node db/reset-password.js <username> 'NewPass@1'  # or set a specific one
```

It prints the password, forces a change on next sign-in, and signs that user out everywhere.

---

## 5. Someone left the company

**Account → People → the person → Deactivate.**

That immediately: signs them out of every device, stops all notifications to them, and removes them from the assignee list. Their finished tasks stay in the reports.

If they had open tasks, the app warns you how many. Reassign those first: open each task and use **Reassign**.

---

## 6. Turning WhatsApp messages on

Until a WhatsApp Business account is approved, the app runs with `WHATSAPP_PROVIDER=logger`: every message that would have been sent is written to the log and marked `SKIPPED`. Nothing breaks, nothing is sent.

When the account is ready:

1. In the Meta WhatsApp Manager, submit these four templates for approval, all in the **Utility** category. The exact text to paste is printed by:

```bash
cd /var/www/kartar-complaints/server
node -e "console.log(require('./src/services/templates').whatsappTemplateSpecs())"
```

   The templates are `task_assigned`, `task_reminder`, `task_awaiting_confirmation` and `task_reopened`.

2. Once approved, edit `/var/www/kartar-complaints/server/.env`:

```ini
WHATSAPP_PROVIDER=meta
WHATSAPP_PHONE_NUMBER_ID=<from Meta>
WHATSAPP_ACCESS_TOKEN=<permanent system-user token, not the 24-hour test token>
WHATSAPP_TEMPLATE_LANGUAGE=en
```

3. Restart and watch:

```bash
pm2 restart kartar-complaints-api
pm2 logs kartar-complaints-api --lines 100
```

4. Make sure everyone who should receive WhatsApp has a phone number saved on their People record, in the form `919876543210`.

Messages queue in `notification_outbox` and are retried with a growing delay, so a temporary Meta outage delays messages rather than losing them.

---

## 7. Notification keys (VAPID)

The push keys live in `.env` as `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY`.

**Do not rotate them casually.** Changing them invalidates every phone's existing subscription, and every single person has to open the app and turn notifications on again.

If you must (the private key leaked):

```bash
cd /var/www/kartar-complaints/server
npm run vapid                                  # prints a fresh pair
nano .env                                      # paste both values
mysql kartar_complaints -e "TRUNCATE push_subscriptions;"
pm2 restart kartar-complaints-api
```

Then tell everyone to open the app and tap **Turn on notifications** again.

---

## 8. Reading the logs

```bash
pm2 logs kartar-complaints-api                # live
pm2 logs kartar-complaints-api --lines 500    # recent history
```

Logs are one JSON object per line in production. To find one task's story:

```bash
grep '"taskId":42' ~/.pm2/logs/kartar-complaints-api-out.log
```

Useful things to search for:

| Looking for | Search |
| --- | --- |
| Failed sign-ins | `Failed login` |
| Push that could not be delivered | `Push delivery failed` |
| WhatsApp problems | `WhatsApp` |
| The nightly recurring-task job | `Recurring tasks generated` |
| The daily digest | `Daily digest` |
| Anything unexpected | `"level":"error"` |

The dispatcher logs one line per batch. If notifications stop arriving, check the queue directly:

```sql
SELECT status, COUNT(*) FROM notification_outbox GROUP BY status;
SELECT id, channel, template, attempts, last_error
  FROM notification_outbox WHERE status = 'FAILED' ORDER BY id DESC LIMIT 20;
```

---

## 9. The app is down

Work through this in order.

```bash
pm2 status                       # is the process online?
pm2 restart kartar-complaints-api     # the usual fix
pm2 logs kartar-complaints-api --lines 200
```

**Nginx returns 502:** the API is not running or not listening on 4101.

```bash
sudo systemctl status nginx
sudo nginx -t && sudo systemctl reload nginx
ss -tlnp | grep 4101
```

**Database errors in the log:**

```bash
sudo systemctl status mysql
mysql -u kartar_complaints -p kartar_complaints -e "SELECT 1;"
df -h                            # a full disk stops MySQL writing
```

**The site loads but every action fails with a session error:** the `JWT_SECRET` in `.env` changed. Put the original back, or accept that everyone must sign in again.

**Phones show an old version:** the service worker updates on the next launch. Force it by closing the app fully and reopening. `deploy.sh` already sets the cache headers that make this work.

---

## 10. Deploying a change

```bash
cd /var/www/kartar-complaints
./deploy/deploy.sh
```

That pulls, installs, runs any new migrations, rebuilds the web app, reloads PM2, and reloads Nginx. It stops at the first failure rather than leaving a half-deployed app.

Roll back:

```bash
cd /var/www/kartar-complaints
git log --oneline -10
git checkout <previous-commit>
./deploy/deploy.sh
```

Database migrations do not roll back automatically. Migrations in this project only add things, so an older code version keeps working against a newer schema.

---

## 11. Backups

`deploy/backup.sh` runs nightly from cron:

```bash
sudo crontab -l | grep backup            # confirm it is scheduled
ls -lh /var/backups/kartar-complaints         # confirm last night's file exists and is not tiny
```

It writes a compressed `mysqldump` plus a tar of the uploads folder, and keeps 14 days.

Files are named `db-20260821-013000.sql.gz` and `uploads-20260821-013000.tar.gz`.

**Restoring the database** (this replaces the current data — be sure):

```bash
pm2 stop kartar-complaints-api
gunzip -c /var/backups/kartar-complaints/db-20260821-013000.sql.gz | mysql -u root -p kartar_complaints
pm2 start kartar-complaints-api
```

**Restoring uploads:**

```bash
tar -xzf /var/backups/kartar-complaints/uploads-20260821-013000.tar.gz -C /var/www/kartar-complaints/server
```

Copy a backup off the droplet periodically. A backup on the same machine does not survive losing the machine.

---

## 12. TLS certificate

Certbot renews automatically. To check:

```bash
sudo certbot certificates          # look at the expiry date
sudo certbot renew --dry-run
```

If the certificate ever expires, the app stops working entirely on phones — service workers and notifications refuse to run without HTTPS.

---

## 13. Refresh the product / size catalog

After deploy (or whenever Manraj sends a newer KVPL Excel list):

**Option A — bundled JSON (usual path after a code deploy)**

```bash
cd /var/www/kartar-complaints/server
npm run seed:products
```

Or in the app: **Catalogs → Load bundled KVPL catalog** (super admin).

**Option B — upload a newer Excel file**

In the app: **Catalogs → Upload Excel product list**, and choose the `.xlsx`.
The server strips trailing sizes from item names, upserts products/sizes, and
rebuilds which sizes belong to which product. Old product codes missing from
the file are hidden (`is_active = 0`) but kept for historical complaints.

---

## 14. Trying things out safely

To load demo people and around forty realistic tasks into a **test** database:

```bash
cd /var/www/kartar-complaints/server
npm run seed:demo
```

It prints the accounts it created; they all share one obvious password and are forced to change it. Remove everything it added with:

```bash
npm run seed:demo -- --wipe
```

It refuses to run against a production database unless you pass `--force`. Do not pass `--force`.

---

## 15. Questions people ask

**"I marked it complete but it still shows pending."**
That is intended. Marking complete sends it to the administrator who created the task; it closes only when they confirm. Until then it sits in their *Awaiting your confirmation* list.

**"Why is my task showing as delayed? I have not started."**
Delay is measured against the date the person committed to when accepting. Before acceptance it is measured against the required-by date the administrator set.

**"The admin who gave me this task is on leave and cannot confirm it."**
A super administrator can confirm on their behalf. It is recorded and marked as an override in the task history, so it is visible later.

**"I am not getting notifications."**
Open **Account** in the app. It states exactly what is wrong and what to do. The most common cause on an iPhone is opening the link in Safari instead of the home screen icon.

**"Can I get last month's figures in Excel?"**
**Reports** (administrators only) → set the dates → **Excel** or **PDF**.
