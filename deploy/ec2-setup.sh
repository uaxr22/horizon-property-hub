#!/usr/bin/env bash
# One-time setup of a fresh Ubuntu 24.04 EC2 instance for Horizon Hub (no Docker).
# Installs Node.js 20, PostgreSQL, nginx; creates the database, .env, systemd service and nginx site.
#
# Usage (on the EC2 instance):
#   curl -fsSL https://raw.githubusercontent.com/uaxr22/horizon-property-hub/main/deploy/ec2-setup.sh -o ec2-setup.sh
#   sudo bash ec2-setup.sh
set -euo pipefail

if [[ $EUID -ne 0 ]]; then echo "Run with sudo"; exit 1; fi
APP_DIR=/opt/horizon
APP_USER=horizon
DEPLOY_USER=${SUDO_USER:-ubuntu}

echo "==> Adding 2 GB swap (helps small instances like t3.micro)"
if ! swapon --show | grep -q /swapfile; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> Installing packages"
apt-get update -y
apt-get install -y ca-certificates curl gnupg nginx postgresql postgresql-contrib
if ! command -v node >/dev/null || [[ $(node -v | cut -d. -f1 | tr -d v) -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi

echo "==> Creating app user and folders"
id -u $APP_USER >/dev/null 2>&1 || useradd --system --home $APP_DIR --shell /usr/sbin/nologin $APP_USER
mkdir -p $APP_DIR/releases $APP_DIR/shared
chown -R $DEPLOY_USER:$DEPLOY_USER $APP_DIR

echo "==> Configuring PostgreSQL"
DB_PASS_FILE=$APP_DIR/shared/.dbpass
if [[ ! -f $DB_PASS_FILE ]]; then
  openssl rand -hex 16 > $DB_PASS_FILE
  chmod 600 $DB_PASS_FILE
fi
DB_PASS=$(cat $DB_PASS_FILE)
sudo -u postgres psql -tc "SELECT 1 FROM pg_roles WHERE rolname='horizon'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE USER horizon WITH PASSWORD '$DB_PASS';"
sudo -u postgres psql -tc "SELECT 1 FROM pg_database WHERE datname='horizon'" | grep -q 1 || \
  sudo -u postgres psql -c "CREATE DATABASE horizon OWNER horizon;"

echo "==> Writing $APP_DIR/shared/.env (only if missing)"
ENV_FILE=$APP_DIR/shared/.env
if [[ ! -f $ENV_FILE ]]; then
  ADMIN_PW=$(openssl rand -base64 12 | tr -d '/+=' | cut -c1-14)
  cat > $ENV_FILE <<EOF
PORT=4000
DATABASE_URL=postgres://horizon:${DB_PASS}@localhost:5432/horizon
JWT_SECRET=$(openssl rand -hex 32)
ADMIN_EMAIL=admin@horizon.local
ADMIN_PASSWORD=${ADMIN_PW}
SEED_DEMO_DATA=true
SYNC_INTERVAL_MINUTES=0

# Fill these in to connect your Dynamics 365 + Business Central trial (see README)
AZURE_TENANT_ID=
AZURE_CLIENT_ID=
AZURE_CLIENT_SECRET=
D365_URL=
D365_API_VERSION=v9.2
BC_ENVIRONMENT=Production
BC_COMPANY_ID=
BC_JOURNAL_CODE=HORIZON
BC_AUTO_POST_JOURNAL=false
EOF
  echo ""
  echo "   >>> Initial admin login: admin@horizon.local / ${ADMIN_PW}"
  echo "   >>> (also stored in $ENV_FILE)"
  echo ""
fi
chown $DEPLOY_USER:$APP_USER $ENV_FILE
chmod 640 $ENV_FILE

echo "==> Installing systemd service"
cat > /etc/systemd/system/horizon-api.service <<EOF
[Unit]
Description=Horizon Hub API
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=$APP_USER
WorkingDirectory=$APP_DIR/current/backend
EnvironmentFile=$APP_DIR/shared/.env
Environment=NODE_ENV=production
ExecStart=/usr/bin/node dist/index.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable horizon-api

echo "==> Allowing $DEPLOY_USER to restart the service without a password (used by GitHub Actions)"
cat > /etc/sudoers.d/horizon-deploy <<EOF
$DEPLOY_USER ALL=(root) NOPASSWD: /bin/systemctl restart horizon-api, /bin/systemctl status horizon-api, /usr/bin/systemctl restart horizon-api, /usr/bin/systemctl status horizon-api
EOF
chmod 440 /etc/sudoers.d/horizon-deploy

echo "==> Configuring nginx"
cat > /etc/nginx/sites-available/horizon <<'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    root /opt/horizon/current/frontend/dist;
    index index.html;
    client_max_body_size 5m;

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;

    location /api/ {
        proxy_pass http://127.0.0.1:4000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 300s;
    }

    location /assets/ {
        expires 30d;
        add_header Cache-Control "public, immutable";
    }

    location / {
        try_files $uri /index.html;
    }
}
EOF
ln -sf /etc/nginx/sites-available/horizon /etc/nginx/sites-enabled/horizon
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

echo ""
echo "==> Setup complete. Now push to the main branch on GitHub - the Deploy workflow will release the app."
echo "    Add Dynamics 365 / Business Central credentials later with: sudo nano $ENV_FILE && sudo systemctl restart horizon-api"
