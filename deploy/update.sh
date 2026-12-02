#!/usr/bin/env bash
# تحديث الموقع على السيرفر بعد أي تعديل جديد على قيت هب:  sudo bash /opt/satr/deploy/update.sh
set -euo pipefail
BRANCH="${BRANCH:-main}"
cd /opt/satr
git fetch origin "$BRANCH" && git reset --hard "origin/$BRANCH"
chown -R satr:satr /opt/satr
sudo -u satr npm ci --no-audit --no-fund
sudo -u satr npm run build
/usr/local/bin/satr-backup || true
systemctl restart satr
sleep 2
systemctl is-active satr && curl -fsS http://127.0.0.1:3000/api/catalog >/dev/null && echo "✅ تحدّث"
