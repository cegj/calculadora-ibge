#!/bin/sh
# Atualiza o site a partir do GitHub. Use manualmente ou no cron, por exemplo:
#   */15 * * * * /var/www/calculadora-ibge/deploy/atualizar.sh >> /var/log/calculadora-ibge.log 2>&1
set -e
cd "$(dirname "$0")/.."
git fetch --quiet origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then
  git reset --quiet --hard origin/main
  echo "$(date '+%F %T') atualizado para $(git rev-parse --short HEAD)"
fi
