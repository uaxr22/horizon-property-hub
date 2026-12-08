# Horizon Hub: property management with Dynamics 365 and Business Central

Horizon Hub is a property management platform modelled on the MRI Horizon landscape. Dynamics 365 Sales replaces Salesforce as the CRM, and Business Central is the finance system.

```
                    ┌──────────────────────────┐
   Workplace  ◄────►│                          │◄────► Business Central
 (work orders,      │       HORIZON HUB        │       (chart of accounts, bank accounts,
  assets, energy)   │   Property Management    │        customers, vendors, GL journals)
                    │ land · buildings · units │
 Procure-to-pay ◄──►│ leases · insurance · risk│◄────► Dynamics 365 Sales
 (suppliers, POs,   │    GL transactions       │       (accounts, contacts, tasks,
  contracts)        │                          │        opportunities, cases)
                    └────────────┬─────────────┘
   Service desk ◄────────────────┤
 (incidents, requests,           ▼
  knowledge base)       Dashboards & reporting (KPIs, budget vs actual, CSV export)
```

| Area in the original diagram | In Horizon Hub |
|---|---|
| **MRI Horizon** (property management) | Land, Buildings, Units, Leases, Insurance, Risk Register, GL Transactions |
| **Salesforce** → **Dynamics 365 Sales** | Accounts, Contacts and Addresses, Tasks, Opportunities, Queries and Requests (cases), Client Surveys. Two-way sync through the Dataverse Web API |
| **Business Central** (finance) | Chart of Accounts and Bank Accounts (pulled from BC), Budgets, Budget vs Actual, tenants pushed as customers, suppliers as vendors, GL transactions posted as general journal lines |
| **Planon** (workplace) | Work Orders, Assets, Energy and Sustainability readings |
| **ServiceNow** (operations) | Incidents and Service Requests, Knowledge Base, "Raise work order" hand-off |
| **Proactis** (procure-to-pay) | Suppliers, Contracts, Purchase Orders, "Invoice → GL" |
| **Data warehouse** (Redshift) | Dashboard KPIs, Budget vs Actual, CSV export of every table (ready for a Redshift `COPY` from S3) |

### Built-in workflows
- **Rent billing**: generate rent charges for one lease or all active leases (monthly, quarterly or annual). Each charge debits 13100 Tenant Receivables and credits 40100 Rental Income.
- **Post to Business Central**: pending GL transactions go to BC as balanced pairs of journal lines in the `HORIZON` journal. Finance reviews and posts them in BC, or you can set `BC_AUTO_POST_JOURNAL=true` to post automatically. Failed lines show the BC error and can be fixed and resent.
- **Ticket → Work order**: raise a work order from a service desk incident.
- **Purchase order → GL**: invoice a received PO to create a cost transaction.
- **CRM sync**: pushes Horizon records to Dynamics 365, then pulls new and changed accounts, contacts and opportunities back. It can run on a schedule (`SYNC_INTERVAL_MINUTES`).
- **Demo mode**: if no Microsoft credentials are configured, every sync is simulated and logged, so the whole app is usable straight away.

**Tech stack:** React and TypeScript (Vite, Recharts) · Node.js and Express in TypeScript · PostgreSQL · nginx · systemd · GitHub Actions. No Docker.

---

## 1. Run locally

You need Node.js 20 or later and PostgreSQL 14 or later.

```bash
# database
createuser horizon -P            # password: horizon
createdb horizon -O horizon

# API
cd backend
cp .env.example .env
npm install
npm run dev                      # http://localhost:4000  (creates tables + demo data on first run)

# web (second terminal)
cd frontend
npm install
npm run dev                      # http://localhost:5173
```
Log in with `admin@horizon.local` and `Admin123!`, or whatever values you set in `.env`.

---

## 2. Connect Dynamics 365 and Business Central

One **Microsoft Entra ID app registration** is used for both systems (the OAuth 2.0 client-credentials flow).

### 2a. Create the app registration (Azure portal)
1. Go to <https://portal.azure.com> → **Microsoft Entra ID** → **App registrations** → **New registration**. Name it `Horizon Hub` and choose single tenant → **Register**.
2. Copy the **Application (client) ID** and the **Directory (tenant) ID**.
3. Go to **Certificates & secrets** → **New client secret** and copy the secret **Value**.
4. Go to **API permissions** → **Add a permission**:
   - **Dynamics 365 Business Central** → *Application permissions* → `API.ReadWrite.All`
   - **Dynamics CRM** → *Delegated* → `user_impersonation`. This is optional, because Dataverse authorises through the application user you create in step 2b.
5. Click **Grant admin consent**.

### 2b. Dynamics 365 Sales (Dataverse)
1. Go to <https://admin.powerplatform.microsoft.com> → **Environments** → your trial environment. Copy the **Environment URL**, for example `https://org1234abcd.crm11.dynamics.com`. This is `D365_URL`.
2. Open **Settings** → **Users + permissions** → **Application users** → **New app user**.
3. Select the **Horizon Hub** app, choose the root business unit and give it the **System Administrator** role (or Salesperson plus Customer Service Representative) → **Create**.

> Queries and requests sync to the Dataverse **Case** (`incident`) table, which comes with Dynamics 365 Customer Service. On a Sales-only trial, case sync errors are logged and everything else still syncs.

### 2c. Business Central
1. In Business Central (<https://businesscentral.dynamics.com>), search for **Microsoft Entra Applications** → **New**.
2. Paste the **Client ID**, add a description and set **State = Enabled**.
3. Under **User Permission Sets**, add `D365 AUTOMATION` and `D365 BUS FULL ACCESS`. Then click **Grant Consent** and sign in as an admin.
4. Your **environment name** is shown in the URL after the tenant, for example `.../Production/...`, and in the BC admin centre. This is `BC_ENVIRONMENT`.

### 2d. Configure Horizon Hub
Edit `backend/.env` locally, or `/opt/horizon/shared/.env` on EC2:
```ini
AZURE_TENANT_ID=<directory id>
AZURE_CLIENT_ID=<application id>
AZURE_CLIENT_SECRET=<secret value>
D365_URL=https://org1234abcd.crm11.dynamics.com
BC_ENVIRONMENT=Production
BC_COMPANY_ID=           # optional - leave blank to use the first company
```
Restart the API, open **Integrations** and click **Test connection** for each system. The Business Central test lists your company IDs.

**Recommended first sync:** Business Central → **Full sync**. This pulls your real chart of accounts. Make sure the G/L account numbers used in Horizon exist in BC (the demo data uses 13100, 40100, 10100 and 60100–60400), or change them on your transactions and budgets. Then run Dynamics 365 → **Full sync**.

---

## 3. Deploy to AWS (one EC2 instance, no Docker)

### 3a. Launch the instance
1. In the AWS console → **EC2** → **Launch instance**:
   - **AMI:** Ubuntu Server 24.04 LTS
   - **Type:** `t3.micro` (free-tier eligible) or `t3.small` for more headroom
   - **Key pair:** create one and download the `.pem` file (GitHub Actions needs it)
   - **Security group:** allow **SSH (22)** and **HTTP (80)**. Add **HTTPS (443)** if you add a domain later.
   - **Storage:** 20 GB gp3
2. *(Recommended)* Under **Elastic IPs**, allocate an IP and associate it with the instance, so the address doesn't change after a reboot.

### 3b. Prepare the server (once)
```bash
ssh -i your-key.pem ubuntu@<EC2_PUBLIC_IP>
curl -fsSL https://raw.githubusercontent.com/uaxr22/horizon-property-hub/main/deploy/ec2-setup.sh -o ec2-setup.sh
sudo bash ec2-setup.sh
```
This installs Node.js 20, PostgreSQL and nginx, adds 2 GB of swap, and creates the database. It also writes `/opt/horizon/shared/.env` with random secrets and **prints the admin password**, then sets up the `horizon-api` systemd service and the nginx site.
*(If the repository is private, copy `deploy/ec2-setup.sh` to the server with `scp` instead of `curl`.)*

### 3c. Connect GitHub Actions
In GitHub → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:

| Secret | Value |
|---|---|
| `EC2_HOST` | the instance's public IP or DNS name |
| `EC2_USER` | `ubuntu` |
| `EC2_SSH_KEY` | the full contents of your `.pem` file |

Push to `main`, or run the workflow manually from the **Actions** tab. The pipeline will:
1. build the API and the web app, and smoke-test the API against PostgreSQL
2. package a release, copy it to EC2 over SSH, install dependencies, switch the `current` symlink and restart the service
3. run a health check. The last 5 releases are kept on the server.

Open `http://<EC2_PUBLIC_IP>` and sign in.

### 3d. Useful commands on the server
```bash
sudo systemctl status horizon-api          # service status
sudo journalctl -u horizon-api -f          # live logs
sudo nano /opt/horizon/shared/.env         # change settings / add Microsoft credentials
sudo systemctl restart horizon-api         # apply settings
```

### 3e. Optional: HTTPS with a domain
Point a DNS A record at the Elastic IP, then run:
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d horizon.yourdomain.com
```

### Cost
A `t3.micro` is free for 12 months on a new AWS account (750 hours per month); after that it costs roughly US$8–10 a month. The Elastic IP is free while it is attached to a running instance. Stop the instance when you're not using it.

---

## 4. API overview
Every endpoint except login and health needs `Authorization: Bearer <token>`.

| Endpoint | Purpose |
|---|---|
| `POST /api/auth/login` | sign in → JWT |
| `GET/POST/PUT/DELETE /api/{resource}[/{id}]` | CRUD for `lands, buildings, units, leases, insurance, risks, accounts, contacts, tasks, opportunities, cases, surveys, gl-accounts, bank-accounts, budgets, gl-transactions, assets, work-orders, energy, tickets, knowledge, suppliers, contracts, purchase-orders`. Supports `?q=` search and `?column=value` filters |
| `POST /api/leases/{id}/rent-charge`, `POST /api/leases/run-billing` | rent billing |
| `POST /api/tickets/{id}/create-work-order` | service desk → workplace |
| `POST /api/purchase-orders/{id}/invoice` | procurement → finance |
| `GET /api/dashboard`, `GET /api/finance/budget-vs-actual?year=` | reporting |
| `GET /api/export/{resource}.csv` | data warehouse export |
| `POST /api/integrations/d365/{test,sync,pull}` and `/d365/push/{accounts,contacts,tasks,opportunities,cases}` | Dynamics 365 |
| `POST /api/integrations/bc/{test,sync,post-gl}` and `/bc/pull/{accounts,bank-accounts}`, `/bc/push/{customers,vendors}` | Business Central |
| `GET /api/integrations/status`, `GET /api/integrations/logs` | integration monitoring |

## Project layout
```
backend/   Express + TypeScript API
  src/db/schema.sql            PostgreSQL schema (applied automatically on start)
  src/db/seed.ts               demo portfolio
  src/integrations/            Entra ID auth, Dynamics 365 + Business Central connectors
  src/routes/                  CRUD, workflows, reporting, integrations
frontend/  React + TypeScript (Vite)
deploy/    ec2-setup.sh (one-time server setup), release.sh (run by CI on each deploy)
.github/workflows/deploy.yml   build → test → deploy to EC2
```
