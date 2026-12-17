#!/bin/sh
# Sao lưu CSDL mỗi ngày sau BACKUP_HOUR giờ (mặc định 3), giữ các bản trong BACKUP_KEEP_DAYS ngày (mặc định 7).
# Một bản được tạo ngay khi service khởi động. File nằm ở thư mục backups/ cạnh docker-compose.yml.
# Khôi phục (ghi đè dữ liệu hiện tại):
#   docker compose exec -T db pg_restore -U biahoi -d biahoi --clean --if-exists < backups/biahoi-YYYYMMDD-HHMM.dump
# shortcut: bản sao lưu chưa mã hóa; cần mã hóa thì thêm bước gpg/age trước khi chép ra ngoài máy chủ.
set -u
hour=${BACKUP_HOUR:-3}
keep=${BACKUP_KEEP_DAYS:-7}

dump() {
  f=/backups/biahoi-$(date +%Y%m%d-%H%M).dump
  pg_dump -Fc -f "$f.tmp" && mv "$f.tmp" "$f" || { rm -f "$f.tmp"; echo "Sao lưu thất bại" >&2; return 1; }
  chown "$(stat -c %u:%g /backups)" "$f" 2>/dev/null || true # file thuộc chủ thư mục backups/, không phải root
  echo "Đã sao lưu $f"
  find /backups -name 'biahoi-*.dump' -mtime +"$keep" -delete
}

until dump; do sleep 60; done
last=$(date +%Y%m%d)
while sleep 600; do
  h=$(date +%H)
  if [ "${h#0}" -ge "$hour" ] && [ "$(date +%Y%m%d)" != "$last" ] && dump; then last=$(date +%Y%m%d); fi
done
