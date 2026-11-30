#!/usr/bin/env bash
# ==============================================================================
# deploy.sh — deploy peak-server บน dekdee2
# ------------------------------------------------------------------------------
# ใช้:  ./deploy.sh [prod|uat|dev ...]     (ไม่ใส่ = prod)
#       ./deploy.sh uat dev                 deploy หลาย env ต่อกัน
#       ./deploy.sh all                     deploy ทุก env
# branch: prod=main, uat=uat, dev=develop (แต่ละ env build จาก branch ของตัวเอง)
# ทำ:   ดึงโค้ดล่าสุด -> build image ใหม่ -> รัน -> เช็คทั้ง API และฐานข้อมูล
# ==============================================================================
set -euo pipefail

# สคริปต์นี้ checkout branch อื่นระหว่างรัน ซึ่งเปลี่ยนตัวไฟล์นี้ด้วย
# จึงคัดลอกไปรันจากไฟล์ชั่วคราว ไม่ให้ bash อ่านโค้ดที่ถูกเปลี่ยนกลางทาง
REPO_DIR="${REPO_DIR:-$(cd "$(dirname "$0")" && pwd)}"
if [ -z "${DEPLOY_SELF_COPY:-}" ]; then
  tmp="$(mktemp)"
  cp "$0" "$tmp"
  REPO_DIR="$REPO_DIR" DEPLOY_SELF_COPY=1 exec bash "$tmp" "$@"
fi
cd "$REPO_DIR"

envs=("$@")
[ ${#envs[@]} -eq 0 ] && envs=(prod)
[ "${envs[0]}" = "all" ] && envs=(prod uat dev)

echo "==> ดึงโค้ดล่าสุด"
git fetch --prune origin

deploy_one() {
  local env=$1 compose port env_file branch
  case "$env" in
    prod) compose=docker-compose.prod.yml; port=9111; env_file=.env.production; branch=main ;;
    uat)  compose=docker-compose.uat.yml;  port=9151; env_file=.env.uat; branch=uat ;;
    dev)  compose=docker-compose.dev.yml;  port=9153; env_file=.env.dev; branch=develop ;;
    *) echo "ไม่รู้จัก env: $env (ใช้ prod | uat | dev | all)" >&2; return 1 ;;
  esac

  echo "==> [$env] checkout origin/$branch"
  if ! git checkout -f -B "$branch" "origin/$branch"; then
    echo "[$env] checkout branch $branch ไม่ได้" >&2
    return 1
  fi
  echo "[$env] build จาก $(git log -1 --oneline)"

  # ตรวจก่อนว่ามีไฟล์ env ไม่งั้น container จะขึ้นแล้วตายเงียบ ๆ
  if [ ! -f "$env_file" ]; then
    echo "[$env] ไม่พบ $env_file — ต้องวางไฟล์นี้ก่อน deploy" >&2
    return 1
  fi

  echo "==> [$env] build + start"
  # compose ล้ม (เช่นชื่อ container ชน, network เต็ม) ต้องหยุด env นี้ทันที
  if ! docker compose -f "$compose" up -d --build --remove-orphans; then
    echo "[$env] docker compose up ล้มเหลว" >&2
    return 1
  fi

  echo "==> [$env] รอ API และฐานข้อมูลตอบ"
  # ใช้ endpoint ที่ query ตาราง statuses จริง เพื่อไม่ให้ deploy ผ่านทั้งที่ต่อ DB/schema ไม่ได้
  for i in $(seq 1 18); do
    if ! docker compose -f "$compose" ps --status running --services | grep -qx app; then
      echo "[$env] API container หยุดทำงาน — status และ log ล่าสุด:" >&2
      docker compose -f "$compose" ps app >&2
      docker compose -f "$compose" logs --tail=100 app >&2
      return 1
    fi
    if curl -fsS --max-time 5 -o /dev/null "http://localhost:$port/api/statuses" 2>/dev/null; then
      echo "[$env] API และฐานข้อมูลขึ้นแล้วที่ :$port"
      return 0
    fi
    echo "   รอ... ($i/18)"
    sleep 5
  done

  echo "[$env] API หรือฐานข้อมูลไม่ตอบใน 90 วินาที — status และ log ล่าสุด:" >&2
  docker compose -f "$compose" ps app >&2
  docker compose -f "$compose" logs --tail=100 app >&2
  return 1
}

failed=()
for env in "${envs[@]}"; do
  deploy_one "$env" || failed+=("$env")
done

echo "==> ล้าง image เก่า"
docker image prune -f

if [ ${#failed[@]} -gt 0 ]; then
  echo "deploy ไม่สำเร็จ: ${failed[*]}" >&2
  exit 1
fi
echo "deploy สำเร็จ: ${envs[*]}"
