# Deploying a change

Live app: **https://complaints.kvpl.tech**
Server: `root@165.22.223.81` · code in `/var/www/kartar-complaints` · PM2 process `kartar-complaints-api`

---

## 1. On your PC — check the change works

```powershell
cd C:\Users\manra\Projects\kartar-complaints
```

If you touched anything under `web/`:

```powershell
npm --prefix web run typecheck
```

Run it locally and click through the screens you changed:

```powershell
npm run dev:server
```

then in a second terminal:

```powershell
npm run dev:web
```

Stop both with Ctrl+C when you are satisfied.

---

## 2. On your PC — push the change

```powershell
git status
git add -A
git commit -m "Describe what changed"
git push
```

Before committing, glance at `git status` and make sure **`server/.env` is not listed**. It holds the
database password and JWT secret and must never reach GitHub.

---

## 3. On the server — deploy

```powershell
ssh root@165.22.223.81
```

```bash
cd /var/www/kartar-complaints
./deploy/deploy.sh
```

That one script pulls the new code, installs dependencies, runs any new database migrations,
rebuilds the web app, publishes the static files, and reloads the API. It stops at the first
failure rather than leaving the app half-updated.

---

## 4. Check it is live

```bash
curl -s https://complaints.kvpl.tech/api/health
pm2 status kartar-complaints-api
```

You want `"status":"ok"` and `"database":"ok"`, and PM2 showing **online** with a restart count
that did not jump.

Then open https://complaints.kvpl.tech and press **Ctrl+Shift+R**. A normal refresh can keep serving the
old version, because the service worker caches the app deliberately. On a phone, close the app
fully and reopen it.

---

## If something breaks

Look at the log first:

```bash
pm2 logs kartar-complaints-api --lines 100
```

Go back to the previous version:

```bash
cd /var/www/kartar-complaints
git log --oneline -10
git checkout <the-commit-before-yours>
./deploy/deploy.sh
```

Return to the latest version afterwards with `git checkout main`.

Database migrations are not undone by a rollback. Migrations in this project only ever add things,
so older code keeps working against a newer database.

---

## Notes

**Only changed the API, not the screens?** `./deploy/deploy.sh` is still the right command. It is
safe to run for any change and takes about a minute.

**Added an environment variable?** Edit `/var/www/kartar-complaints/server/.env` on the server by hand,
then `pm2 restart kartar-complaints-api --update-env`. That file is not in Git.

**Nightly backups** run at 01:30 and land in `/var/backups/kartar-complaints/`, keeping 14 days. Check
them with `ls -lh /var/backups/kartar-complaints/`.
