#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — deploy peak-server บน dekdee2 ด้วยมือ
# ------------------------------------------------------------------------------
# ใช้:  ./deploy.sh
# ทำ:   ดึงโค้ดล่าสุด -> build image ใหม่ -> รัน (migrate อัตโนมัติ) -> เช็คว่าขึ้น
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

echo "==> รอ API ตอบ"
# ไม่ใช้ -f เพราะ /api ไม่มี route ตรง ๆ (ตอบ 404) — แค่ต่อได้ก็ถือว่า API ขึ้นแล้ว
for i in $(seq 1 18); do
  if ! docker compose -f "$COMPOSE_FILE" ps --status running --services | grep -qx app; then
    echo "API container หยุดทำงาน — status และ log ล่าสุด:" >&2
    docker compose -f "$COMPOSE_FILE" ps app >&2
    docker compose -f "$COMPOSE_FILE" logs --tail=100 app >&2
    exit 1
  fi

  if curl -sS --max-time 5 -o /dev/null "http://localhost:$PORT/api" 2>/dev/null; then
    echo "API ขึ้นแล้วที่ :$PORT"
    exit 0
  fi
  echo "   รอ... ($i/18)"
  sleep 5
done

echo "API ไม่ตอบใน 90 วินาที — ดู log ด้วย:" >&2
docker compose -f "$COMPOSE_FILE" ps app >&2
docker compose -f "$COMPOSE_FILE" logs --tail=100 app >&2
exit 1
