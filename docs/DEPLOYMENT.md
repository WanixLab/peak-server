# คู่มือตั้งค่าและ Deploy PEAK บน dekdee2

เอกสารนี้อธิบายการติดตั้งและ deploy ระบบ PEAK แบบ manual บน
`dekdee2.informatics.buu.ac.th` โดยครอบคลุมทั้งสอง repository:

- `~/peak-server` — NestJS API เปิดที่พอร์ต `9111`
- `~/peak-client` — Next.js web app เปิดที่พอร์ต `9110`

ระบบ production ใช้ PostgreSQL และ Valkey ที่ดูแลแยกจาก Docker Compose ของโปรเจกต์
จึงต้องได้รับ hostname, port, username และ password จากผู้ดูแลระบบก่อนเริ่มติดตั้ง

> ห้ามใส่รหัสผ่าน, JWT secret, private SSH key หรือเนื้อหาไฟล์ `.env` จริงลง Git
> และไม่ควรส่งข้อมูลเหล่านี้ผ่านแชท

## 1. ภาพรวม

| ส่วนประกอบ | URL/พอร์ตจากเครื่องผู้ใช้ | พอร์ตใน container |
| --- | --- | --- |
| Client | `http://dekdee2.informatics.buu.ac.th:9110` | `3000` |
| Server API | `http://dekdee2.informatics.buu.ac.th:9111/api` | `5000` |
| API documentation | `http://dekdee2.informatics.buu.ac.th:9111/docs` | `5000` |
| PostgreSQL | ใช้ค่าที่ผู้ดูแลระบบกำหนด | ไม่ได้รันใน compose นี้ |
| Valkey | ใช้ค่าที่ผู้ดูแลระบบกำหนด | ไม่ได้รันใน compose นี้ |

เบราว์เซอร์เรียก API ที่พอร์ต `9111` โดยตรง ไม่ได้ส่งผ่าน container ของ client
ดังนั้น firewall ต้องอนุญาตทั้งพอร์ต `9110` และ `9111`

## 2. สิ่งที่ต้องมีก่อนเริ่ม

1. อยู่ในเครือข่าย BUU หรือเชื่อมต่อ VPN ของมหาวิทยาลัย
2. มีบัญชี SSH ที่เข้า `dekdee2.informatics.buu.ac.th` ได้
3. เครื่อง server มี Git, Docker Engine, Docker Compose v2 และ `curl`
4. บัญชีหรือ deploy key มีสิทธิ์อ่าน repository `WanixLab/peak-server` และ
   `WanixLab/peak-client`
5. มีค่าการเชื่อมต่อ PostgreSQL และ Valkey สำหรับ production

ตรวจเครื่องมือบน server:

```bash
git --version
docker --version
docker compose version
curl --version
```

ตรวจว่าสามารถใช้งาน Docker ได้โดยไม่ต้องใช้ `sudo`:

```bash
docker ps
```

หากคำสั่งนี้ขึ้น `permission denied` ให้ผู้ดูแลเครื่องเพิ่มบัญชีเข้า Docker group
หรือกำหนดวิธีใช้งาน Docker ที่เหมาะสมก่อนดำเนินการต่อ

## 3. ตั้งสิทธิ์ดึงโค้ดจาก GitHub

ข้ามหัวข้อนี้ได้หากทั้งสอง repository ถูก clone และ `git pull` ทำงานอยู่แล้ว

กรณี repository เป็น private แนะนำให้ใช้ read-only deploy key แยกหนึ่ง key ต่อหนึ่ง
repository:

```bash
ssh-keygen -t ed25519 -f ~/.ssh/peak_server -N "" -C "peak-server@dekdee2"
ssh-keygen -t ed25519 -f ~/.ssh/peak_client -N "" -C "peak-client@dekdee2"
```

นำ public key ไปเพิ่มที่ GitHub repository ที่ตรงกันใน
**Settings → Deploy keys → Add deploy key** โดยไม่ต้องเปิด **Allow write access**:

```bash
cat ~/.ssh/peak_server.pub
cat ~/.ssh/peak_client.pub
```

เพิ่ม host alias ใน `~/.ssh/config`:

```sshconfig
Host gh-peak-server
  HostName github.com
  User git
  IdentityFile ~/.ssh/peak_server
  IdentitiesOnly yes

Host gh-peak-client
  HostName github.com
  User git
  IdentityFile ~/.ssh/peak_client
  IdentitiesOnly yes
```

ล็อกสิทธิ์ไฟล์และทดสอบ key:

```bash
chmod 700 ~/.ssh
chmod 600 ~/.ssh/config ~/.ssh/peak_server ~/.ssh/peak_client
ssh -T git@gh-peak-server
ssh -T git@gh-peak-client
```

ข้อความ `GitHub does not provide shell access` หลังยืนยันตัวตนสำเร็จเป็นพฤติกรรมปกติ

## 4. Clone โปรเจกต์ครั้งแรก

```bash
cd ~
git clone git@gh-peak-server:WanixLab/peak-server.git
git clone git@gh-peak-client:WanixLab/peak-client.git
```

ตรวจว่าอยู่บน branch `main` และไม่มีไฟล์ source ที่แก้ค้าง:

```bash
git -C ~/peak-server status --short --branch
git -C ~/peak-client status --short --branch
```

## 5. ตั้งค่า environment

ไฟล์ environment จริงถูก `.gitignore` และต้องสร้างบน server เอง:

| Repository | ไฟล์ production | หน้าที่ |
| --- | --- | --- |
| `peak-server` | `.env.production` | DB, Valkey, JWT, CORS และค่าของ API |
| `peak-client` | `.env.production` | URL ของ API ที่ถูกฝังลง browser bundle |

หากเตรียมไฟล์ทั้งสองไว้บนเครื่อง Windows แล้ว ให้เปิด PowerShell และส่งไฟล์ไปยัง
dekdee2 ด้วยคำสั่งต่อไปนี้:

```powershell
scp C:/Users/User/Documents/GitHub/peak-client/.env.production 66160237@dekdee2.informatics.buu.ac.th:~/peak-client/.env.production
scp C:/Users/User/Documents/GitHub/peak-server/.env.production 66160237@dekdee2.informatics.buu.ac.th:~/peak-server/.env.production
```

คำสั่งนี้จะแทนที่ไฟล์ `.env.production` ที่ปลายทาง หากมีไฟล์เดิมอยู่แล้ว จึงควรตรวจ
path และค่าภายในไฟล์ต้นทางให้ถูกต้องก่อนรัน จากนั้นตรวจค่าตามหัวข้อด้านล่างและจำกัด
สิทธิ์การอ่านไฟล์บน dekdee2 ก่อน deploy

### 5.1 Server

เริ่มจากไฟล์ตัวอย่าง:

```bash
cd ~/peak-server
cp .env.production.example .env.production
nano .env.production
```

ค่าหลักที่ต้องตรวจมีดังนี้ โดยแทน `<...>` ด้วยค่าจริงจากผู้ดูแลระบบ:

```dotenv
NODE_ENV=production
PORT=5000
TZ=Asia/Bangkok
CORS_ORIGINS=http://dekdee2.informatics.buu.ac.th:9110

DATABASE_URL=postgresql://<user>:<password>@<postgres-host>:<postgres-port>/<database>?schema=<schema>

VALKEY_HOST=<valkey-host>
VALKEY_PORT=<valkey-port>
VALKEY_PASSWORD=<valkey-password>

JWT_SECRET=<random-secret-at-least-16-characters>
JWT_ACCESS_TTL=15m
JWT_REFRESH_SECRET=<different-random-secret-at-least-16-characters>
JWT_REFRESH_TTL=7d

AUTH_LOCKOUT_MAX_ATTEMPTS=5
AUTH_LOCKOUT_DURATION_SEC=900
AUTH_LOCKOUT_WINDOW_SEC=900
AUTH_IDLE_TIMEOUT_SEC=1800
AUTH_REMEMBER_ME_SEC=2592000

THROTTLE_TTL_SEC=60
THROTTLE_LIMIT=100
```

สร้าง JWT secrets คนละค่ากันได้ด้วย:

```bash
openssl rand -base64 48
openssl rand -base64 48
```

ข้อควรระวัง:

- `PORT` ต้องเป็น `5000` เพราะ compose map host `9111` ไป container `5000`
- `CORS_ORIGINS` ต้องตรงกับ URL ที่ผู้ใช้เปิด รวม protocol และ port
- hostname ของ PostgreSQL/Valkey ต้องเข้าถึงได้จากใน Docker container
- หาก user/password มีอักขระพิเศษ ต้อง URL-encode ก่อนใส่ใน `DATABASE_URL`
- ห้ามใช้ `localhost` เป็น DB/Valkey host หาก service อยู่คนละเครื่อง เพราะ
  `localhost` ภายใน container หมายถึง container ของ API เอง
- รองรับชื่อ `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` เป็น fallback แต่ production
  ใหม่ควรใช้ชื่อ `VALKEY_*`

### 5.2 Client

```bash
cd ~/peak-client
cp .env.example .env.production
nano .env.production
```

กำหนดค่า:

```dotenv
NEXT_PUBLIC_API_URL=http://dekdee2.informatics.buu.ac.th:9111/api
```

`NEXT_PUBLIC_API_URL` ต้องเป็น URL ที่เบราว์เซอร์ของผู้ใช้เข้าถึงได้ จึงห้ามใช้
`localhost`, `host.docker.internal` หรือชื่อ Docker service

Next.js ฝังค่า `NEXT_PUBLIC_*` ตอน build หากแก้ `.env.production` ต้อง build client ใหม่เสมอ
การสั่ง `docker compose restart` อย่างเดียวไม่ทำให้ค่าใหม่มีผล

`deploy.sh` ส่งไฟล์นี้ให้ Docker Compose ผ่าน `--env-file .env.production` โดยตรง
หากสั่ง compose เองต้องระบุ option เดียวกัน

ล็อกสิทธิ์ไฟล์ environment:

```bash
chmod 600 ~/peak-server/.env.production ~/peak-client/.env.production
```

## 6. Deploy ครั้งแรก

Deploy server ก่อน client:

```bash
cd ~/peak-server
chmod +x deploy.sh
./deploy.sh
```

เมื่อ server ขึ้นแล้วจึง deploy client:

```bash
cd ~/peak-client
chmod +x deploy.sh
./deploy.sh
```

สคริปต์แต่ละ repository จะ:

1. ตรวจว่ามีไฟล์ environment
2. ดึง `main` ล่าสุดด้วย `git pull --ff-only`
3. build Docker image ใหม่
4. start/recreate container
5. ล้าง dangling images
6. รอ endpoint ตอบไม่เกิน 90 วินาที

ฝั่ง server ไม่เรียก `prisma migrate deploy` เพราะฐานข้อมูลดูแลด้วย SQL/pgAdmin และใช้
Prisma แบบ introspection ต้องเตรียม schema/tables ภายนอกให้พร้อมก่อน deploy ส่วน health
check ของสคริปต์จะเรียก `/api/statuses` เพื่อยืนยันว่า API query ฐานข้อมูลได้จริง

## 7. ตรวจผลหลัง Deploy

### 7.1 ตรวจ container

```bash
cd ~/peak-server
docker compose -f docker-compose.prod.yml ps

cd ~/peak-client
docker compose -f docker-compose.prod.yml ps
```

สถานะควรเป็น `running` หรือ `Up` และไม่ restart วน

### 7.2 ตรวจจากในเครื่อง dekdee2

```bash
curl -sS -o /dev/null -w "server HTTP %{http_code}\n" http://localhost:9111/api
curl -sS -o /dev/null -w "client HTTP %{http_code}\n" http://localhost:9110
```

`/api` ไม่มี route ตรง จึงอาจตอบ `404` ได้ แต่แสดงว่า API process รับ connection แล้ว
ส่วน client ควรตอบ `200` หรือ redirect ที่สมเหตุสมผล

ตรวจ API documentation เพิ่มเติม:

```bash
curl -sS -o /dev/null -w "docs HTTP %{http_code}\n" http://localhost:9111/docs
```

### 7.3 ตรวจจากเครื่องผู้ใช้

เปิด:

- `http://dekdee2.informatics.buu.ac.th:9110`
- `http://dekdee2.informatics.buu.ac.th:9111/docs`

หาก localhost บน dekdee2 ใช้งานได้แต่ URL ภายนอก timeout ให้ตรวจ VPN, firewall และ
การเปิดพอร์ตกับผู้ดูแลระบบ ไม่ใช่แก้ Docker image ซ้ำ

## 8. Deploy เวอร์ชันใหม่

แต่ละ env build จาก branch ของตัวเอง:

| env | branch | client | server |
| --- | --- | --- | --- |
| DEV | `develop` | `:9152` | `:9153` |
| UAT | `uat` | `:9150` | `:9151` |
| PROD | `main` | `:9110` | `:9111` |

หลัง merge และ push โค้ดเข้า branch ของ env แล้ว ให้ต่อ VPN, SSH เข้า dekdee2 และรัน:

```bash
cd ~/peak-server && ./deploy.sh dev      # prod | uat | dev | all (ไม่ใส่ = prod)
cd ~/peak-client && ./deploy.sh dev
```

`deploy.sh` จะ fetch แล้ว checkout branch ของ env นั้นก่อน build ทุกครั้ง

หากเปลี่ยนเฉพาะ repository เดียว deploy เฉพาะตัวนั้นได้ ยกเว้นการเปลี่ยน API contract
หรือ environment ที่ต้องอัปเดตทั้งคู่

ระบบนี้ deploy แบบ manual เนื่องจาก dekdee2 อยู่ในเครือข่ายภายใน GitHub-hosted runner
จึง SSH เข้ามาไม่ได้ หากต้องการ auto-deploy ต้องใช้ self-hosted runner ที่ผ่านการอนุมัติ
จากผู้ดูแลเครื่อง

## 9. คำสั่งดูแลระบบ

รันคำสั่งใน repository ที่ต้องการจัดการ:

```bash
# ดูสถานะ
docker compose -f docker-compose.prod.yml ps

# ดู log ล่าสุด
docker compose -f docker-compose.prod.yml logs --tail=100 app

# ดู log แบบต่อเนื่อง กด Ctrl+C เพื่อออก
docker compose -f docker-compose.prod.yml logs -f app

# ดูไฟล์ application log / request log (อยู่ใน volume app-logs ไม่หายเมื่อ deploy ใหม่)
docker compose -f docker-compose.prod.yml exec app sh -c 'tail -n 100 logs/application/*.log'
docker compose -f docker-compose.prod.yml exec app sh -c 'tail -n 100 logs/request/*.log'

# restart โดยไม่ build
docker compose -f docker-compose.prod.yml restart app

# build และ recreate
docker compose -f docker-compose.prod.yml up -d --build

# หยุด stack นี้
docker compose -f docker-compose.prod.yml down

# เข้า shell ใน container ที่กำลังทำงาน
docker compose -f docker-compose.prod.yml exec app sh
```

## 10. แก้ปัญหาที่พบบ่อย

### `git pull --ff-only` ไม่ผ่าน

ตรวจไฟล์ที่แก้ค้างก่อน:

```bash
git status --short --branch
```

อย่าลบหรือ reset งานบน server โดยไม่ทราบว่าใครเป็นเจ้าของ ให้เก็บ diff และประสานทีมก่อน
production server ไม่ควรมีการแก้ source code โดยตรง

### `npm ci` แจ้งว่า `package.json` และ `package-lock.json` ไม่ตรงกัน

แก้ที่เครื่องพัฒนา ไม่ใช่แก้ Dockerfile ให้ใช้ `npm install`:

```bash
npm install
npm ci
git add package.json package-lock.json
git commit -m "fix(deps): sync package lock"
git push
```

จากนั้นกลับมา deploy ใหม่เพื่อให้ dekdee2 ดึง lock file ที่แก้แล้ว

### Container server หยุดหรือ restart วน

```bash
cd ~/peak-server
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=100 app
```

สาเหตุที่พบบ่อย:

- `.env.production` ไม่มีหรือค่าบังคับไม่ครบ
- `DATABASE_URL` ผิด, database/schema ไม่มี หรือ network ไป PostgreSQL ไม่ถึง
- schema ที่ระบุใน `DATABASE_URL` ไม่มีตารางตาม `prisma/schema.prisma`
- Valkey host/port/password ผิด
- พอร์ต `9111` ถูก process อื่นใช้อยู่

### Client build ล้ม

```bash
cd ~/peak-client
docker compose -f docker-compose.prod.yml logs --tail=100 app
docker compose -f docker-compose.prod.yml build --no-cache app
```

หากเป็น `npm ci` ให้ sync lock file ตามหัวข้อก่อนหน้า หากเป็น Next.js build error ต้องแก้
source code ที่เครื่องพัฒนาแล้ว commit/push ก่อน deploy ใหม่

### หน้าเว็บขึ้นแต่เรียก API ไม่ได้

เปิด Browser DevTools → Network/Console แล้วตรวจ:

- request ไป `localhost` — ค่า `NEXT_PUBLIC_API_URL` ผิด แก้ `~/peak-client/.env.production`
  แล้วรัน `./deploy.sh` เพื่อ build ใหม่
- CORS error — แก้ `CORS_ORIGINS` ใน `~/peak-server/.env.production` ให้ตรงกับ
  URL ของ client แล้ว deploy server ใหม่
- `ERR_CONNECTION_REFUSED` หรือ timeout ที่ `:9111` — ตรวจ server container และ firewall
- `401/403` — API ทำงานแล้ว แต่ credential, permission หรือ session ไม่ถูกต้อง

### พอร์ตถูกใช้งานอยู่

```bash
ss -ltn | grep -E ':9110|:9111'
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

หยุดเฉพาะ container/process ที่ยืนยันแล้วว่าเป็นของ deployment เก่า อย่าหยุด container
ของผู้ใช้อื่นบนเครื่องรวม

### Docker แจ้ง `all predefined address pools have been fully subnetted`

compose production ของทั้งสอง repository ใช้ `network_mode: bridge` เพื่อไม่สร้าง network
ใหม่อยู่แล้ว ตรวจว่า dekdee2 ดึง `main` ล่าสุดก่อน หากยังพบ error อย่าลบ Docker network
ของผู้อื่น ให้ประสานผู้ดูแลเครื่อง

### Deploy script แจ้งว่าไม่ตอบใน 90 วินาที

ฝั่ง server จะแสดง status และ log ล่าสุดให้อัตโนมัติ หากต้องตรวจเพิ่ม:

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs --tail=200 app
```

อย่ารัน deploy ซ้ำต่อเนื่องโดยไม่อ่าน error จริง เพราะปัญหา environment, database หรือ
port conflict จะไม่หายด้วยการ rebuild ซ้ำ

## 11. Rollback

ดู commit ที่ต้องการย้อนกลับก่อน:

```bash
git log --oneline -10
```

ทดสอบ rollback แบบ detached โดยไม่แก้ประวัติ branch:

```bash
git switch --detach <known-good-commit>
docker compose -f docker-compose.prod.yml up -d --build
```

เมื่อพร้อมกลับมาใช้ `main`:

```bash
git switch main
git pull --ff-only
./deploy.sh
```

การ rollback database ต้องวางแผนแยกจาก application ห้ามย้อน schema หรือข้อมูล production
โดยไม่มี backup และการอนุมัติจากผู้ดูแลฐานข้อมูล

## 12. ความปลอดภัยและข้อจำกัด

- ระบบปัจจุบันใช้ HTTP หากใช้งานกับข้อมูลจริงควรให้ผู้ดูแลระบบติดตั้ง HTTPS ผ่าน
  reverse proxy และ certificate ที่เชื่อถือได้
- ห้ามเก็บรหัสผ่านบัญชีมหาวิทยาลัยไว้ใน `.env`, GitHub secrets หรือ CI ให้ใช้ deploy key
  ที่เพิกถอนได้แทน
- private SSH key และไฟล์ `.env*` ต้องอ่านได้เฉพาะเจ้าของ หากข้อมูลลับหลุดให้ revoke
  หรือ rotate ทันที
- การเปลี่ยน JWT secrets ทำให้ session เดิมใช้ต่อไม่ได้ ผู้ใช้ต้อง login ใหม่
- ห้ามลบ Docker images, containers หรือ networks ที่ยังไม่ได้ยืนยันว่าเป็นของโปรเจกต์นี้
  เพราะ dekdee2 เป็นเครื่องที่ใช้งานร่วมกัน
- production และ UAT ใช้พอร์ตซ้ำกันในค่าปัจจุบัน จึงไม่ควรรันพร้อมกันบน host เดียว
  จนกว่าจะกำหนดพอร์ตแยก

## 13. Checklist

ก่อน deploy:

- [ ] โค้ดถูก merge และ push ขึ้น `main`
- [ ] `git status` บน dekdee2 ไม่มี source code แก้ค้าง
- [ ] `.env.production` ของทั้งสอง repository อยู่ครบและสิทธิ์เป็น `600`
- [ ] ไม่มี secret ถูก commit
- [ ] ทราบว่าการเปลี่ยนแปลงกระทบ DB หรือ API contract หรือไม่

หลัง deploy:

- [ ] `peak-server` container เป็น `running`
- [ ] `peak-client` container เป็น `running`/`healthy`
- [ ] localhost `:9110` และ `:9111` ตอบ
- [ ] URL ภายนอกเปิดได้ผ่านเครือข่าย BUU/VPN
- [ ] login และหน้าหลักเรียก API ได้โดยไม่มี CORS error
- [ ] ตรวจ log แล้วไม่มี restart loop หรือ error ต่อเนื่อง
