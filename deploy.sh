#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — deploy peak-server บน dekdee2 ด้วยมือ
# ------------------------------------------------------------------------------
# ใช้:  ./deploy.sh
# ทำ:   ดึงโค้ดล่าสุด -> build image ใหม่ -> รัน -> เช็คทั้ง API และฐานข้อมูล
# ==============================================================================
set -euo pipefail

COMPOSE_FILE=docker-compose.prod.yml
ENV_FILE=.env.production
PORT=9111

cd "$(dirname "$0")"

# ตรวจก่อนว่ามีไฟล์ env ไม่งั้น container จะขึ้นแล้วตายเงียบ ๆ
if [ ! -f "$ENV_FILE" ]; then
  echo "ไม่พบ $ENV_FILE — ต้องวางไฟล์นี้ก่อน deploy" >&2
  exit 1
fi

echo "==> ดึงโค้ดล่าสุด"
git pull --ff-only

echo "==> build + start"
docker compose -f "$COMPOSE_FILE" up -d --build

echo "==> ล้าง image เก่า"
docker image prune -f

echo "==> รอ API และฐานข้อมูลตอบ"
# ใช้ endpoint ที่ query ตาราง statuses จริง เพื่อไม่ให้ deploy ผ่านทั้งที่ต่อ DB/schema ไม่ได้
for i in $(seq 1 18); do
  if ! docker compose -f "$COMPOSE_FILE" ps --status running --services | grep -qx app; then
    echo "API container หยุดทำงาน — status และ log ล่าสุด:" >&2
    docker compose -f "$COMPOSE_FILE" ps app >&2
    docker compose -f "$COMPOSE_FILE" logs --tail=100 app >&2
    exit 1
  fi

  if curl -fsS --max-time 5 -o /dev/null "http://localhost:$PORT/api/statuses" 2>/dev/null; then
    echo "API และฐานข้อมูลขึ้นแล้วที่ :$PORT"
    exit 0
  fi
  echo "   รอ... ($i/18)"
  sleep 5
done

echo "API หรือฐานข้อมูลไม่ตอบใน 90 วินาที — status และ log ล่าสุด:" >&2
docker compose -f "$COMPOSE_FILE" ps app >&2
docker compose -f "$COMPOSE_FILE" logs --tail=100 app >&2
exit 1
