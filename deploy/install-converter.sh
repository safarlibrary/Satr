#!/usr/bin/env bash
# يركّب LibreOffice وخطوط عربية على السيرفر عشان أداة «Word وPowerPoint إلى PDF» تشتغل.
# التشغيل (مرة وحدة):  sudo bash deploy/install-converter.sh
set -euo pipefail
apt-get update
# fonts-noto-core فيه نسخ وكوفي العربي، وأميري اسمه في أوبونتو fonts-hosny-amiri
apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress libreoffice-calc fonts-noto-core fonts-hosny-amiri || \
  apt-get install -y --no-install-recommends libreoffice-writer libreoffice-impress libreoffice-calc fonts-noto-core
fc-cache -f
systemctl restart satr || true
echo "تم. افتح /tools/pdf/office وجرّب ملف Word."
