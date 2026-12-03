#!/usr/bin/env bash
# يركّب LibreOffice وخطوط عربية على السيرفر عشان أداة «Word وPowerPoint إلى PDF» تشتغل.
# التشغيل (مرة وحدة):  sudo bash deploy/install-converter.sh
set -euo pipefail
apt-get update
apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress libreoffice-calc fonts-noto-core fonts-noto-ui-core fonts-noto-naskh-arabic fonts-amiri fonts-hosny-amiri 2>/dev/null || \
  apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress libreoffice-calc fonts-noto-core fonts-amiri
fc-cache -f
systemctl restart satr || true
echo "تم. افتح /tools/pdf/office وجرّب ملف Word."
