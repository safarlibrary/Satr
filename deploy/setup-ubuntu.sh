#!/usr/bin/env bash
# تركيب متجر سفر على سيرفر Ubuntu 22.04/24.04 (Lightsail أو أي VPS). شغّله مرة وحدة كـ root:
#   curl -fsSL https://raw.githubusercontent.com/safarlibrary/satr/main/deploy/setup-ubuntu.sh | sudo DOMAIN=safarlibrary.com bash
# يركّب Node 22 وCaddy (HTTPS تلقائي) ويشغّل الموقع كخدمة، وينشئ نسخ احتياطي يومي لقاعدة البيانات.
set -euo pipefail

DOMAIN="${DOMAIN:?اكتب الدومين: DOMAIN=safarlibrary.com}"
WWW="www.${DOMAIN}"
REPO="${REPO:-https://github.com/safarlibrary/satr.git}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/satr
DATA_DIR=/var/lib/satr
ENV_FILE=/etc/satr.env

if [ "$(id -u)" -ne 0 ]; then echo "شغّله بـ sudo"; exit 1; fi
export DEBIAN_FRONTEND=noninteractive

echo "▸ تحديث النظام والأدوات"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https sqlite3 ufw

# ذاكرة إضافية (swap) لأن بناء الموقع يحتاج ذاكرة والسيرفر صغير
if [ ! -f /swapfile ] && [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 2500 ]; then
  echo "▸ إنشاء swap ١ جيجا"
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "▸ تركيب Node 22"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "▸ تركيب Caddy"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y && apt-get install -y caddy
fi

echo "▸ مستخدم الخدمة والمجلدات"
id satr >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin satr
mkdir -p "$DATA_DIR" /var/backups/satr
chown -R satr:satr "$DATA_DIR"

echo "▸ تنزيل الكود وبناؤه"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" fetch origin "$BRANCH" && git -C "$APP_DIR" reset --hard "origin/$BRANCH"
else
  rm -rf "$APP_DIR" && git clone --branch "$BRANCH" --depth 1 "$REPO" "$APP_DIR"
fi
chown -R satr:satr "$APP_DIR"
cd "$APP_DIR"
sudo -u satr npm ci --no-audit --no-fund
sudo -u satr npm run build

echo "▸ الإعدادات السرية (/etc/satr.env)"
if [ ! -f "$ENV_FILE" ]; then
  ADMIN_TOKEN="$(openssl rand -hex 24)"
  SETTINGS_SECRET="$(openssl rand -hex 32)"
  cat > "$ENV_FILE" <<ENV
NODE_ENV=production
PORT=3000
DATA_DIR=$DATA_DIR
PUBLIC_URL=https://$WWW
ADMIN_TOKEN=$ADMIN_TOKEN
SETTINGS_SECRET=$SETTINGS_SECRET
ENV
  chmod 600 "$ENV_FILE"
  NEW_TOKEN="$ADMIN_TOKEN"
else
  NEW_TOKEN=""
fi

echo "▸ خدمة systemd"
cat > /etc/systemd/system/satr.service <<UNIT
[Unit]
Description=Satr store
After=network.target

[Service]
User=satr
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/node --disable-warning=ExperimentalWarning server/index.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=full
ReadWritePaths=$DATA_DIR
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now satr
systemctl restart satr

echo "▸ Caddy (HTTPS تلقائي)"
cat > /etc/caddy/Caddyfile <<CADDY
$WWW {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
$DOMAIN {
  redir https://$WWW{uri} permanent
}
CADDY
systemctl enable --now caddy
systemctl reload caddy || systemctl restart caddy

echo "▸ نسخ احتياطي يومي (٣:٣٠ فجرًا، نحتفظ بـ ١٤ نسخة)"
cat > /usr/local/bin/satr-backup <<'BACKUP'
#!/usr/bin/env bash
set -euo pipefail
DB=/var/lib/satr/satr.db
OUT=/var/backups/satr
[ -f "$DB" ] || exit 0
sqlite3 "$DB" ".backup '$OUT/satr-$(date +%F).db'"
tar -czf "$OUT/uploads-$(date +%F).tgz" -C /var/lib/satr uploads 2>/dev/null || true
find "$OUT" -type f -mtime +14 -delete
BACKUP
chmod +x /usr/local/bin/satr-backup
echo '30 3 * * * root /usr/local/bin/satr-backup' > /etc/cron.d/satr-backup

echo "▸ جدار الحماية"
ufw allow OpenSSH >/dev/null && ufw allow 80,443/tcp >/dev/null && ufw --force enable >/dev/null

sleep 3
echo
systemctl is-active satr && curl -fsS http://127.0.0.1:3000/api/catalog >/dev/null && echo "✅ السيرفر يرد"
echo "═══════════════════════════════════════════"
echo "الموقع: https://$WWW  (بعد ما يشير الدومين لهذا السيرفر)"
echo "لوحة التحكم: https://$WWW/#/admin"
if [ -n "$NEW_TOKEN" ]; then
  echo "توكن لوحة التحكم (احفظه الحين، ما يظهر مرة ثانية): $NEW_TOKEN"
else
  echo "التوكن محفوظ في $ENV_FILE (ADMIN_TOKEN)"
fi
echo "═══════════════════════════════════════════"
