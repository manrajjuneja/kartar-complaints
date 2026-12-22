# Kartar Complaints

Complaint handling app for **Kartar Valves Pvt Ltd**.

RSHs raise complaints. Back Office confirms material when it is coming. QC / RD
records observations and a solution. Back Office and the creating RSH both
confirm, then management closes. Cost can be entered by Back Office or
management. Product, size and complaint type are catalogs, so later analysis
is possible.

It is a **PWA**: staff open a link once, add it to the Home Screen, and get
push notifications. There is no app store.

---

## Stack

| Layer    | Technology |
| -------- | ---------- |
| Backend  | Node.js 18+, Express 4, JavaScript, `mysql2` (no ORM) |
| Database | MySQL 8, database `kartar_complaints` |
| Auth     | JWT + `bcryptjs`, token in `localStorage` |
| Frontend | React 19, TypeScript, React Router 7, Vite |
| Notify   | Web Push (VAPID) + WhatsApp Cloud API via an outbox worker |
| Exports  | `xlsx` for Excel, `jspdf` for PDF |
| Hosting  | Nginx + PM2 + MySQL |

---

## Roles

| Role | Can do |
| ---- | ------ |
| `RSH` | Raise complaints, see own + Sales Manager team records, confirm at the dual-confirm step (own and team SM complaints) |
| `SM` | Raise complaints under one parent RSH, see own records, early-edit own; cannot dual-confirm or close |
| `BACK_OFFICE` | Confirm material, confirm after solution, enter cost, see open complaints |
| `QC` | Record observations and solution (QC/RD), see open complaints |
| `MANAGEMENT` | Close after both confirmations, enter cost, dashboards and reports |
| `SUPER_ADMIN` | People, catalogs, everything; can cover any operational step |

## Pipeline

On create the RSH or Sales Manager must choose **sending material** yes or no.

- **Yes:** AWAITING_MATERIAL → Back Office confirms → AWAITING_OBSERVATIONS → QC observations → QC solution → AWAITING_BO_RSH_CONFIRM → Back Office and the confirming RSH both confirm → AWAITING_CLOSURE → management closes
- **No:** skip material, start at AWAITING_OBSERVATIONS, then the same QC and close path

For complaints raised by a Sales Manager, the **parent RSH** (not the SM) gives the dual-confirm. Management or Super Admin still close.

---

## Local setup

### 1. Prerequisites

- Node.js 18 or newer
- MySQL 8 running locally

### 2. Create the database

```sql
CREATE DATABASE kartar_complaints CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'kartar_complaints'@'localhost' IDENTIFIED BY 'a-strong-password';
GRANT ALL PRIVILEGES ON kartar_complaints.* TO 'kartar_complaints'@'localhost';
FLUSH PRIVILEGES;
```

### 3. Install dependencies

```bash
npm run install:all
```

### 4. Configure the API

```bash
cd server
cp .env.example .env
```

Set `DB_PASSWORD` and `JWT_SECRET`. Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Then generate web push keys:

```bash
npm run vapid
```

### 5. Tables and first admin

```bash
npm run migrate
npm run seed
npm run seed:products
```

The seed prints the password for the first `SUPER_ADMIN`. `seed:products` loads
the KVPL product/size catalog (from `server/db/data/product-catalog.json`).

Optional demo people and complaints:

```bash
npm run seed:demo
```

Demo password: `Kartar@Demo1`  
Usernames: `demo.mgmt`, `demo.qc`, `demo.bo`, `demo.rsh1`, `demo.rsh2`

### 6. Run it

Two terminals:

```bash
npm run dev:server    # http://localhost:4101
npm run dev:web       # http://localhost:5174
```

Vite proxies `/api` to the backend. Open **http://localhost:5174**.

This app uses ports **4101** and **5174** so it can run beside Kartar Tasks.

> Push notifications do not work over plain `http://` except on `localhost`.

---

## Notifications

Every notification is written to `notification_outbox` first. WhatsApp stays
on the `logger` provider until Meta templates are approved:

| Template name | When |
| ------------- | ---- |
| `complaint_created` | A new complaint is raised |
| `complaint_stage` | Material / confirm / closure waiting |
| `complaint_closed` | Management closed it |

Print the bodies with:

```bash
node -e "console.log(require('./server/src/services/templates').whatsappTemplateSpecs())"
```

---

## Deployment

See [RUNBOOK.md](RUNBOOK.md). Default live host in that file is
`complaints.kvpl.tech` (change it to whatever DNS you assign).

```bash
cd /var/www/kartar-complaints
./deploy/deploy.sh
```

---

## Useful commands

| Command | What it does |
| -------- | ------------ |
| `npm run install:all` | Install server and web dependencies |
| `npm run dev:server` | API with auto-reload on port 4101 |
| `npm run dev:web` | Vite on port 5174 |
| `npm run migrate` | Apply SQL migrations |
| `npm run seed` | Create the first SUPER_ADMIN |
| `npm run seed:demo` | Load demo people and complaints |
| `npm run vapid` | Generate a web push key pair |
| `npm run build` | Production web bundle |
