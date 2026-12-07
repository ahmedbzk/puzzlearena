#!/bin/sh
# Nightly database backup (cron). Keeps the last 14 days in ~/backups.
#   Install once:  chmod +x ~/puzzlearena/deploy/backup.sh
#                  (crontab -l 2>/dev/null; echo "30 3 * * * $HOME/puzzlearena/deploy/backup.sh >> $HOME/backups/backup.log 2>&1") | crontab -
#   Restore:       gunzip -c ~/backups/puzzlearena-YYYY-MM-DD.sql.gz | sudo docker compose exec -T db sh -c 'mariadb -u root -p"$MARIADB_ROOT_PASSWORD" puzzlearena'
set -eu
DIR="$HOME/backups"
mkdir -p "$DIR"
cd "$HOME/puzzlearena"
FILE="$DIR/puzzlearena-$(date +%F).sql.gz"
# --single-transaction: a consistent copy without locking the game's tables.
sudo docker compose exec -T db sh -c 'mariadb-dump --single-transaction --routines -u root -p"$MARIADB_ROOT_PASSWORD" puzzlearena' | gzip > "$FILE.tmp"
mv "$FILE.tmp" "$FILE"
# Uploaded panel images live in a docker volume: copy them too (small).
sudo docker compose cp api:/app/uploads "$DIR/uploads-latest" >/dev/null 2>&1 || true
find "$DIR" -name 'puzzlearena-*.sql.gz' -mtime +14 -delete
echo "$(date '+%F %T') ok $(du -h "$FILE" | cut -f1)"
