# คู่มือ Deploy — PEAK (client + server) บน dekdee2

คู่มือนี้ครอบคลุมทั้ง `peak-client` และ `peak-server` เพราะสองตัวนี้ deploy คู่กันเป็นระบบเดียว

---

## 1. ภาพรวมระบบ

```
                    ┌─────────────────────────────────────────┐
  ผู้ใช้            │  dekdee2.informatics.buu.ac.th          │
  (เบราว์เซอร์)      │                                         │
      │             │   :9110 ──► wanix-client (Next.js)      │
      ├────:9110────►│                                         │
      │             │   :9111 ──► wanix-server (NestJS)       │
      └────:9111────►│                │                        │
   (เรียก API ตรง)   │                ▼                        │
                    │   :9112 Postgres  :9114 Valkey          │
                    │   (ของสำนักคอมฯ ไม่ได้อยู่ใน compose)     │
                    └─────────────────────────────────────────┘
```

| พอร์ต | ใคร | หมายเหตุ |
| --- | --- | --- |
| 9110 | client (Next.js) | container ฟังที่ 3000 |
| 9111 | server (NestJS API) | container ฟังที่ 5000, prefix `/api` |
| 9112 | PostgreSQL | remote, สำนักคอมฯ ดูแล |
| 9113 | pgAdmin | web UI ไม่ใช่พอร์ต DB |
| 9114 | Valkey (Redis protocol) | remote |

**สำคัญ:** เบราว์เซอร์เรียก API ตรงไปที่ `:9111` ไม่ได้ผ่าน client — เพราะฉะนั้น 9111 ต้องเปิดให้เข้าจากภายนอกด้วย ไม่ใช่แค่ 9110

---

## 2. เตรียม server ครั้งแรก (ทำครั้งเดียว)

### 2.1 ตรวจว่ามีของครบ

```bash
git --version && docker --version && docker compose version
```

ต้องได้ Docker Engine 24.x และ compose v2.x ขึ้นไป

### 2.2 สร้าง deploy key ให้ server ดึงโค้ดจาก GitHub ได้

repo เป็น private ของ org `WanixLab` — ต้องมี key ต่อ repo (GitHub ไม่ให้ใช้ key ซ้ำข้าม repo)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/peak_client -N "" -C "peak-client@dekdee2"
ssh-keygen -t ed25519 -f ~/.ssh/peak_server -N "" -C "peak-server@dekdee2"
```

ตั้ง host alias ให้ git เลือก key ถูกดอก:

```bash
cat >> ~/.ssh/config <<'EOF'

Host gh-peak-client
  HostName github.com
  User git
  IdentityFile ~/.ssh/peak_client
  IdentitiesOnly yes

Host gh-peak-server
  HostName github.com
  User git
  IdentityFile ~/.ssh/peak_server
  IdentitiesOnly yes
EOF
chmod 600 ~/.ssh/config
```

เอา **public key** ไปใส่:
- `~/.ssh/peak_client.pub` → repo `peak-client` → Settings → Deploy keys → Add deploy key
- `~/.ssh/peak_server.pub` → repo `peak-server` → Settings → Deploy keys → Add deploy key

ไม่ต้องติ๊ก *Allow write access*

ทดสอบ:

```bash
ssh -T git@gh-peak-client
```

ได้ `Hi WanixLab/peak-client! You've successfully authenticated, but GitHub does not provide shell access.` = ผ่าน (ประโยคหลังเป็นเรื่องปกติ)

### 2.3 clone ทั้งสอง repo

```bash
cd ~
git clone git@gh-peak-client:WanixLab/peak-client.git
git clone git@gh-peak-server:WanixLab/peak-server.git
```

### 2.4 สร้าง key ให้ GitHub Actions ต่อเข้า server

คนละดอกกับข้อ 2.2 — อันนั้น server → GitHub, อันนี้ GitHub → server

```bash
ssh-keygen -t ed25519 -f ~/.ssh/gha_deploy -N "" -C "github-actions"
cat ~/.ssh/gha_deploy.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys && chmod 700 ~/.ssh
```

> **ห้ามใช้รหัสผ่านสำนักคอมฯ เป็น secret** — นั่นคือรหัสส่วนตัวที่ใช้ได้กับระบบมหาลัยทั้งหมด key เฉพาะกิจแบบนี้เพิกถอนได้โดยไม่กระทบอย่างอื่น

---

## 3. ไฟล์ .env (ไม่อยู่ใน git ต้องวางเอง)

| ไฟล์บน server | ใช้กับ | มีอะไร |
| --- | --- | --- |
| `~/peak-client/.env` | client ทุก compose | `NEXT_PUBLIC_API_URL` |
| `~/peak-server/.env.production` | `docker-compose.prod.yml` | DB / Valkey / JWT / CORS |

ส่งขึ้นจากเครื่อง dev (สังเกตว่าฝั่ง client ต้อง**เปลี่ยนชื่อ**เป็น `.env`):

```bash
scp .env.production 'BUU\66160237@dekdee2.informatics.buu.ac.th:~/peak-client/.env'
```

```bash
scp .env.production 'BUU\66160237@dekdee2.informatics.buu.ac.th:~/peak-server/.env.production'
```

ล็อกสิทธิ์ทันทีหลังส่ง (ไฟล์ฝั่ง server มีรหัสผ่าน DB และ JWT secret):

```bash
chmod 600 ~/peak-server/.env.production ~/peak-client/.env
```

### ทำไม client ต้องใช้ชื่อ `.env`

`docker compose` อ่านไฟล์ชื่อ `.env` ในโฟลเดอร์ project เท่านั้นเพื่อแทนค่า `${...}` — ไม่รู้จัก `.env.production` (ต่างจากฝั่ง server ที่ระบุผ่าน `env_file:` ใน compose จึงตั้งชื่ออะไรก็ได้)

### กับดัก NEXT_PUBLIC_API_URL

Next.js **ฝังค่า `NEXT_PUBLIC_*` ลง bundle ตอน build** ไม่ใช่ตอนรัน แปลว่า:

- แก้ค่าแล้วต้อง `up -d --build` เสมอ แค่ `restart` ไม่พอ
- ค่าต้องเป็น URL ที่ **เบราว์เซอร์ผู้ใช้** เรียกถึงได้ → `http://dekdee2.informatics.buu.ac.th:9111/api`
- ห้ามใส่ `localhost` หรือชื่อ service ใน docker network (เช่น `http://app:5000`) เพราะโค้ดส่วนนี้รันบนเครื่องผู้ใช้ ไม่ได้รันใน container

---

## 4. Deploy ครั้งแรก (ด้วยมือ)

ต้องขึ้น **server ก่อน** เพราะ client จะ health check ไม่ผ่านถ้า API ยังไม่ตอบ

```bash
cd ~/peak-server && docker compose -f docker-compose.prod.yml up -d --build
```

```bash
cd ~/peak-client && docker compose -f docker-compose.prod.yml up -d --build
```

`prisma migrate deploy` ถูกสั่งใน `command:` ของ compose อยู่แล้ว — migration รันเองตอน container start ไม่ต้องสั่งแยก

ตรวจผล:

```bash
docker compose -f docker-compose.prod.yml ps
```

```bash
curl -I http://localhost:9110 && curl -I http://localhost:9111/api
```

---

## 5. ตั้ง CI/CD (GitHub Actions)

### 5.1 Workflow ที่มี

| ไฟล์ | ทำงานเมื่อ | ทำอะไร |
| --- | --- | --- |
| `.github/workflows/ci.yml` | ทุก push / PR เข้า main | lint + typecheck + build (client), lint + prisma generate + build (server) |
| `.github/workflows/deploy.yml` | push เข้า main หรือกดเอง | ssh → `git reset --hard origin/main` → `up -d --build` → health check |

### 5.2 ใส่ Secrets

ที่ **repo → Settings → Secrets and variables → Actions → Repository secrets** (ไม่ใช่ Environment/Organization) ใส่ทั้ง 2 repo

| Name | ค่า |
| --- | --- |
| `SSH_HOST` | `dekdee2.informatics.buu.ac.th` |
| `SSH_USER` | `BUU\66160237` |
| `SSH_KEY` | เนื้อไฟล์ `~/.ssh/gha_deploy` ทั้งไฟล์ รวมบรรทัด `-----BEGIN/END OPENSSH PRIVATE KEY-----` |
| `SSH_KNOWN_HOSTS` | ผลจาก `ssh-keyscan -p 22 dekdee2.informatics.buu.ac.th` |
| `DEPLOY_PATH` | `/home/BUU/66160237/peak-client` หรือ `/home/BUU/66160237/peak-server` |

มีตัวเดียวที่ต่างกันระหว่าง 2 repo คือ `DEPLOY_PATH`

แท็บ **Variables** ไม่ต้องใส่ (`SSH_PORT` default 22, `PUBLIC_PORT` default 9110/9111) ใส่เมื่ออยากเปลี่ยนพอร์ตโดยไม่แก้โค้ด

### 5.3 ทดสอบ

Actions → Deploy → Run workflow (ไม่ต้อง push)

---

## 6. งานประจำวัน

| อยากทำ | คำสั่ง |
| --- | --- |
| deploy | merge เข้า `main` (อัตโนมัติ) |
| deploy ด้วยมือ | `git pull && docker compose -f docker-compose.prod.yml up -d --build` |
| ดู log สด | `docker compose -f docker-compose.prod.yml logs -f app` |
| restart | `docker compose -f docker-compose.prod.yml restart` |
| หยุด | `docker compose -f docker-compose.prod.yml down` |
| เข้า shell ใน container | `docker compose -f docker-compose.prod.yml exec app sh` |
| ล้าง image เก่า | `docker image prune -f` |

---

## 7. แก้ปัญหาที่เจอบ่อย

### `Repository not found` ตอน clone
ชื่อ org ผิด (ต้องเป็น `WanixLab`) หรือ deploy key ใส่สลับ repo — GitHub ตอบข้อความเดียวกันทั้งกรณีไม่มี repo และไม่มีสิทธิ์

### `Load key: invalid format` ใน Actions
`SSH_KEY` ขาดบรรทัด BEGIN/END หรือบรรทัดถูกตัด ให้ดึงไฟล์ด้วย `scp` มาเปิดใน text editor แล้วก๊อป อย่าก๊อปจากหน้าจอ terminal

### Deploy job ค้างที่ขั้น ssh แล้ว timeout
GitHub runner (อยู่นอกเครือข่าย BUU) ต่อเข้า dekdee2:22 ไม่ได้ ทางแก้คือติดตั้ง **self-hosted runner** บน dekdee2 แล้วเปลี่ยน `runs-on: ubuntu-latest` เป็น `runs-on: self-hosted` (ไม่ต้องใช้สิทธิ์ root)

### หน้าเว็บขึ้น แต่ login ไม่ได้ / เรียก API ไม่ผ่าน
เปิด DevTools → Console ดูว่า

- **CORS error** → `CORS_ORIGINS` ใน `.env.production` ไม่ตรงกับ URL ที่เปิดจริง ต้องตรงทั้ง scheme + host + port
- **เรียกไปที่ `localhost:5000`** → ตอน build ไม่ได้รับ `NEXT_PUBLIC_API_URL` (ไฟล์ `.env` ไม่อยู่ หรือชื่อไฟล์ผิด) แก้แล้วต้อง build ใหม่
- **ERR_CONNECTION_REFUSED ที่ :9111** → พอร์ต 9111 ไม่ได้เปิดออกนอก firewall ต้องแจ้งสำนักคอมฯ

### `prisma migrate deploy` ล้ม
ดู log ด้วย `docker compose -f docker-compose.prod.yml logs app` — ส่วนใหญ่คือ `DATABASE_URL` ผิด หรือ schema `peak_prod` ยังไม่ถูกสร้าง

### client ขึ้นแล้วแต่ health check ใน Actions ไม่ผ่าน
ปกติ Next.js standalone ใช้เวลาบูตไม่ถึง 20 วิ ถ้าเกิน 2 นาทีแปลว่า container ตาย ให้ดู `docker compose logs`

---

## 8. เรื่องความปลอดภัยที่ต้องรู้

- `.env`, `.env.production`, `~/.ssh/*` (ที่ไม่มี `.pub`) — **ห้าม commit ห้ามส่งในแชท** ถ้าหลุดให้เปลี่ยนค่าใหม่ทันที
- JWT secret ของ prod ต้องคนละชุดกับ dev — สร้างด้วย `openssl rand -base64 48`
- เปลี่ยน JWT secret = ผู้ใช้ทุกคนหลุด session ต้อง login ใหม่ (ตั้งใจให้เป็นแบบนั้นเวลา key รั่ว)
- ถ้า key ของ GitHub Actions หลุด: สร้างใหม่แล้วลบดอกเก่าออกจาก `~/.ssh/authorized_keys` ด้วย ไม่ใช่แค่เปลี่ยน secret

---

## 9. ยังไม่ได้ทำ / ข้อจำกัดปัจจุบัน

- **ยังเป็น HTTP ไม่ใช่ HTTPS** — รหัสผ่านและ JWT วิ่งเป็น plaintext ถ้าจะใช้งานจริงกับข้อมูลนิสิต ควรขอ reverse proxy + ใบรับรองจากสำนักคอมฯ
- **ยังไม่ได้ยืนยันว่า GitHub runner ต่อเข้า dekdee2 ได้** ตรวจสอบได้แค่ว่าพอร์ต 22 เปิดจากในเครือข่าย ถ้า deploy job timeout ให้ดูข้อ 7
- **uat กับ prod ใช้พอร์ตชนกัน** (9110/9111 ทั้งคู่) รันพร้อมกันบนเครื่องเดียวไม่ได้ ถ้าต้องการต้องแยกพอร์ตก่อน
- **ไม่มี test ใน CI** เพราะ test อยู่คนละ repo
- **rollback ต้องทำมือ** — `git reset --hard <commit เก่า> && docker compose -f docker-compose.prod.yml up -d --build`
