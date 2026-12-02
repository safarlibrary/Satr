#!/usr/bin/env bash
# يضيف متجر سطر على سيرفر فيه موقع ثاني شغّال (Caddy + Node موجودين). ما يغيّر الموقع الأول.
#   curl -fsSL https://raw.githubusercontent.com/safarlibrary/satr/main/deploy/add-site.sh | sudo DOMAIN=safarlibrary.com bash
set -euo pipefail
DOMAIN="${DOMAIN:?اكتب الدومين: DOMAIN=safarlibrary.com}"
WWW="www.${DOMAIN}"
REPO="${REPO:-https://github.com/safarlibrary/satr.git}"
BRANCH="${BRANCH:-main}"
PORT="${PORT:-3100}"
APP_DIR=/opt/satr
DATA_DIR=/var/lib/satr
ENV_FILE=/etc/satr.env
CADDYFILE=/etc/caddy/Caddyfile

[ "$(id -u)" -eq 0 ] || { echo "شغّله بـ sudo"; exit 1; }
command -v node >/dev/null || { echo "Node غير مركّب"; exit 1; }
command -v caddy >/dev/null || { echo "Caddy غير مركّب"; exit 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "نحتاج Node 22 أو أحدث"; exit 1; }
if ss -tln | grep -q ":${PORT}\s"; then echo "البورت $PORT مشغول، غيّره: PORT=3101"; exit 1; fi
export DEBIAN_FRONTEND=noninteractive

echo "▸ swap (حماية من نفاد الذاكرة وقت البناء)"
if ! swapon --show | grep -q .; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
apt-get install -y git sqlite3 >/dev/null

echo "▸ مستخدم ومجلدات"
id satr >/dev/null 2>&1 || useradd --system --home "$APP_DIR" --shell /usr/sbin/nologin satr
mkdir -p "$DATA_DIR" /var/backups/satr && chown -R satr:satr "$DATA_DIR"

echo "▸ الكود"
if [ -d "$APP_DIR/.git" ]; then git -C "$APP_DIR" fetch origin "$BRANCH" && git -C "$APP_DIR" reset --hard "origin/$BRANCH"
else rm -rf "$APP_DIR" && git clone --branch "$BRANCH" --depth 1 "$REPO" "$APP_DIR"; fi
chown -R satr:satr "$APP_DIR"
cd "$APP_DIR"
run_limited() { systemd-run --quiet --scope -p MemoryMax=750M -p MemorySwapMax=2G --uid=satr --gid=satr --setenv=HOME="$APP_DIR" --working-directory="$APP_DIR" "$@" 2>/dev/null || sudo -u satr "$@"; }
echo "▸ تثبيت الحزم وبناء الموقع (دقائق، لا توقفه)"
nice -n 19 bash -c "$(declare -f run_limited); APP_DIR='$APP_DIR'; run_limited npm ci --no-audit --no-fund && run_limited npm run build"

echo "▸ الإعدادات السرية"
if [ ! -f "$ENV_FILE" ]; then
  NEW_TOKEN="$(openssl rand -hex 24)"
  cat > "$ENV_FILE" <<ENV
NODE_ENV=production
PORT=$PORT
DATA_DIR=$DATA_DIR
PUBLIC_URL=https://$WWW
ADMIN_TOKEN=$NEW_TOKEN
SETTINGS_SECRET=$(openssl rand -hex 32)
ENV
  chmod 600 "$ENV_FILE"
else NEW_TOKEN=""; fi

echo "▸ خدمة systemd"
cat > /etc/systemd/system/satr.service <<UNIT
[Unit]
Description=Satr store
After=network.target

[Service]
User=satr
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
ExecStart=$(command -v node) --disable-warning=ExperimentalWarning server/index.js
Restart=always
RestartSec=3
MemoryMax=300M
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload && systemctl enable satr >/dev/null && systemctl restart satr

echo "▸ إضافة الدومين لـCaddy (بدون تعديل الموقع الأول)"
cp "$CADDYFILE" "$CADDYFILE.bak.$(date +%s)"
if ! grep -q "$WWW" "$CADDYFILE"; then
  cat >> "$CADDYFILE" <<CADDY

$WWW {
	encode zstd gzip
	reverse_proxy 127.0.0.1:$PORT
}
$DOMAIN {
	redir https://$WWW{uri} permanent
}
CADDY
fi
if caddy validate --config "$CADDYFILE" --adapter caddyfile >/dev/null 2>&1; then
  systemctl reload caddy && echo "✔ Caddy تحدّث"
else
  echo "✘ إعداد Caddy غير صالح، رجّعت النسخة القديمة"
  cp "$(ls -t $CADDYFILE.bak.* | head -1)" "$CADDYFILE"; exit 1
fi

echo "▸ نسخ احتياطي يومي"
cat > /usr/local/bin/satr-backup <<'BK'
#!/usr/bin/env bash
set -euo pipefail
DB=/var/lib/satr/satr.db; OUT=/var/backups/satr
[ -f "$DB" ] || exit 0
sqlite3 "$DB" ".backup '$OUT/satr-$(date +%F).db'"
tar -czf "$OUT/uploads-$(date +%F).tgz" -C /var/lib/satr uploads 2>/dev/null || true
find "$OUT" -type f -mtime +14 -delete
BK
chmod +x /usr/local/bin/satr-backup
echo '30 3 * * * root /usr/local/bin/satr-backup' > /etc/cron.d/satr-backup

sleep 3
echo
systemctl is-active satr && curl -fsS "http://127.0.0.1:$PORT/api/catalog" >/dev/null && echo "✅ مكتبة سفر شغّالة على البورت $PORT"
echo "═════════════════════════════════════"
[ -n "$NEW_TOKEN" ] && echo "توكن لوحة التحكم (احفظه الحين): $NEW_TOKEN"
echo "بعد ما يشير الدومين للسيرفر: https://$WWW"
echo "═════════════════════════════════════"
