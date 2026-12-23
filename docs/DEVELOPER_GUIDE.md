# คู่มือนักพัฒนา — Backend (peak-server)

เอกสารนี้อธิบายภาพรวมของระบบ ขั้นตอนติดตั้งและรันโปรเจกต์ แนวทาง (pattern) การเขียนโค้ด และขั้นตอนการเพิ่มโมดูลใหม่ ตัวอย่างทั้งหมดอ้างอิงจากโค้ดจริงในโปรเจกต์ โดยเฉพาะ [`src/modules/academic-data/faculty/`](../src/modules/academic-data/faculty/) ซึ่งเป็นโมดูลอ้างอิงมาตรฐาน

## สารบัญ

1. [ภาพรวมของระบบ](#1-ภาพรวมของระบบ)
2. [การติดตั้งและรันโปรเจกต์](#2-การติดตั้งและรันโปรเจกต์)
3. [โครงสร้างโปรเจกต์](#3-โครงสร้างโปรเจกต์)
4. [แนวทางการเขียนโค้ด](#4-แนวทางการเขียนโค้ด)
5. [โครงสร้างของ 1 โมดูล](#5-โครงสร้างของ-1-โมดูล)
6. [การเพิ่มโมดูลใหม่](#6-การเพิ่มโมดูลใหม่)
7. [แนวทางเพิ่มเติมที่พบบ่อย](#7-แนวทางเพิ่มเติมที่พบบ่อย)
8. [การทดสอบ](#8-การทดสอบ)
9. [การตรวจสอบก่อน commit](#9-การตรวจสอบก่อน-commit)
10. [เอกสาร API](#10-เอกสาร-api)

---

## 1. ภาพรวมของระบบ

Backend ของแพลตฟอร์มประเมิน พัฒนาด้วย **NestJS 11** แบ่งการทำงานเป็นโมดูลตามฟีเจอร์ (feature module) ทุก endpoint อยู่ภายใต้ prefix `/api`

| องค์ประกอบ | เทคโนโลยี |
|---|---|
| Framework | NestJS 11 (Express) |
| ฐานข้อมูล | PostgreSQL ผ่าน Prisma 7 |
| แคช/เซสชัน | Valkey (โปรโตคอลเดียวกับ Redis) ผ่าน `ioredis` |
| การยืนยันตัวตน | JWT (`@nestjs/passport`, `passport-jwt`) |
| การตรวจสอบข้อมูล | `class-validator`, `class-transformer` ผ่าน global `ValidationPipe` |
| Configuration | `@nestjs/config` ตรวจสอบด้วย `joi` |
| เอกสาร API | `@nestjs/swagger` แสดงผลผ่าน Scalar (`/docs`) และ Swagger UI (`/swagger`) |
| Logging | `nestjs-pino` |
| การทดสอบ | อยู่ที่ repository ทดสอบแยก (repo นี้ไม่มี test tooling) |

### ข้อกำหนดของโค้ดในโปรเจกต์นี้

1. ทุก endpoint ต้องคืนค่าเป็น `ServiceResponse<T>` ผ่าน `ServiceResponse.ok/created/empty(...)` เท่านั้น
2. ทุกการเปลี่ยนแปลงข้อมูล (create/update/delete) ต้องบันทึก audit log ผ่าน `AuditLogService.track(...)`
3. ทุก query ที่ดึงข้อมูลร่วมกับความสัมพันธ์ (relation) ต้องประกาศ `select` แยกไว้ในไฟล์ `select/*.select.ts` — ห้ามใช้ `include` หรือกำหนด select ในตัว service โดยตรง

---

## 2. การติดตั้งและรันโปรเจกต์

### สิ่งที่ต้องมี

- Node.js 22 ขึ้นไป
- npm
- การเชื่อมต่อ PostgreSQL และ Valkey (ต่อ instance กลางของทีม หรือรันเองในเครื่องก็ได้)

### ขั้นตอน

```bash
git clone <repo-url>
cd peak-server
npm install
```

โปรเจกต์อ่านค่า environment จากไฟล์ **`.env`** (`ConfigModule.forRoot()` ใน [`app.module.ts`](../src/app.module.ts) ไม่โหลดไฟล์อื่นให้อัตโนมัติ) เปิดไฟล์แล้วกำหนดค่า `DATABASE_URL` ให้เป็น connection string จริง:

```bash
DATABASE_URL={CONNECTION_STRING}
```

ตัวอย่างรูปแบบ: `postgresql://<user>:<password>@<host>:<port>/<database>?schema=<schema>`
`.env` เป็นไฟล์ gitignored ห้าม commit ค่าจริงลง repository ค่า default อื่นที่ไม่ใช่ secret (JWT TTL, lockout, throttle ฯลฯ) ดูตัวอย่างได้จาก [`.env.example`](../.env.example)

จากนั้น generate Prisma client และรันเซิร์ฟเวอร์:

```bash
npm run prisma:generate
npm run start:dev
```

- API: `http://localhost:5000/api`
- เอกสาร API (Scalar): `http://localhost:5000/docs`

### โครงสร้างของฐานข้อมูล

Schema ถูกดูแลโดยฐานข้อมูลโดยตรง (สร้าง/แก้ไขผ่าน pgAdmin หรือ SQL) ไม่ใช้ `prisma migrate` Prisma ทำหน้าที่เป็น type-safe query client เท่านั้น เมื่อมีการแก้ไขตาราง ให้ดึง schema ล่าสุดเข้ามาใหม่:

```bash
npm run prisma:pull
```

---

## 3. โครงสร้างโปรเจกต์

```
src/
├── main.ts                  # bootstrap: security header, CORS, ValidationPipe, Swagger
├── app.module.ts            # ประกอบทุกโมดูลเข้าด้วยกัน — โมดูลใหม่ต้อง import ที่นี่
├── config/                  # การอ่านค่า environment และ validation schema
├── database/                # PrismaModule (global) และ PrismaService
├── redis/                   # RedisModule (global) — เชื่อมต่อ Valkey
├── logging/                  # ไฟล์ application log และ request log
├── common/
│   ├── dto/pagination.dto.ts   # PaginationQueryDto, PagedResult(), ApiPaginatedResponse
│   └── time.util.ts             # nowLocal() — ใช้แทน new Date() ทุกจุดที่บันทึกเวลาลงฐานข้อมูล
├── constants/                # ค่าคงที่ของระบบ เช่น audit event catalog
├── response/                 # ServiceResponse envelope, ApiServiceResponse, HttpExceptionFilter
└── modules/                  # จัดกลุ่มตาม TAG_GROUPS ใน main.ts (1 โฟลเดอร์ = 1 หมวด API)
    ├── authentication/       # auth — login/refresh/logout, JwtStrategy, JwtAuthGuard
    ├── permission-management/ # user, group-permission
    ├── academic-data/        # faculty (โมดูลอ้างอิงหลักของเอกสารนี้), department,
    │                         # academic-term, course, student, group
    ├── form-management/      # form-builder, scoring-rubric, template-library
    ├── evaluation/           # evaluation, evaluator-assignment
    ├── scores-reports/       # view-score, dashboard
    └── activity-logs/        # audit-log — AuditLogService (global), system-log
```

แต่ละโฟลเดอร์หมวดมี `<group>.module.ts` เป็น module กลางที่ import/export เฉพาะโมดูลย่อยในหมวดนั้น และ `app.module.ts` import แค่ 7 module กลางนี้

โมดูลใหม่ต้องสร้างเป็นโฟลเดอร์ใหม่ใต้โฟลเดอร์หมวดที่เกี่ยวข้อง (เช่น `src/modules/academic-data/course/`) แล้วเพิ่มเข้า module กลางของหมวดนั้น (Nest ไม่ auto-discover โมดูล) ถ้าเป็นหมวดใหม่ให้เพิ่มทั้งโฟลเดอร์หมวด + module กลาง แล้ว import เข้า `app.module.ts`

---

## 4. แนวทางการเขียนโค้ด

### 4.1 ServiceResponse

ทุก endpoint ตอบกลับในรูปแบบเดียวกันเสมอ ([`service-response.dto.ts`](../src/response/dto/service-response.dto.ts)):

```json
{
  "success": true,
  "message": "Faculty created successfully",
  "timestamp": "2026-07-12 10:00:00",
  "data": { "id": "...", "code": "ENG", "name": "..." }
}
```

ระบบไม่มี interceptor ห่อ response ให้อัตโนมัติ ทุก service ต้องคืนค่าผ่าน static method ของ `ServiceResponse`:

| Method | ใช้เมื่อ | HTTP status |
|---|---|---|
| `ok(data, message)` | อ่านหรือแก้ไขสำเร็จ | 200 |
| `created(data, message)` | สร้างข้อมูลใหม่สำเร็จ | 201 |
| `empty(message)` | ลบสำเร็จ (ไม่มีข้อมูลคืน) | 200 |

กรณีเกิดข้อผิดพลาด ให้ `throw` exception มาตรฐานของ Nest (`NotFoundException`, `BadRequestException` ฯลฯ) ตามปกติ `HttpExceptionFilter` (global) จะแปลงเป็น response รูปแบบเดียวกันให้เอง ไม่ต้อง try/catch เอง

### 4.2 Prisma select

ทุกโมดูลมีไฟล์ `select/<name>.select.ts` แยก shape ของ query ออกจาก service:

```ts
export const facultySelect = {
  id: true, code: true, name: true, description: true,
  is_active: true, created_by: true, created_at: true,
  updated_by: true, updated_at: true,
} satisfies Prisma.facultiesSelect;

export type FacultyRow = Prisma.facultiesGetPayload<{ select: typeof facultySelect }>;
```

เหตุผล: (1) นำ select เดียวกลับมาใช้ซ้ำได้ในทุก query ของโมดูล (2) `satisfies Prisma.XSelect` ทำให้ชื่อ field ที่พิมพ์ผิดกลายเป็น compile error ทันที (3) type ที่ export ออกมาใช้เป็น input ของ mapper ได้โดยตรง

### 4.3 Mapper

แปลง Prisma row ให้เป็น response model เสมอ ไม่ส่งคืน Prisma row โดยตรงจาก controller หรือ service:

```ts
export function toFacultyModel(row: FacultyRow): FacultyModel {
  return { id: row.id, code: row.code, name: row.name, /* ... */ };
}
```

### 4.4 การแบ่งหน้า (Pagination)

Endpoint ที่คืนรายการต้องใช้ `PaginationQueryDto` ([`common/dto/pagination.dto.ts`](../src/common/dto/pagination.dto.ts)) เป็น query parameter และคืนค่าเป็น `{ items, total_count }`:

```ts
@Get()
@ApiPaginatedResponse(FacultyModel)
findAll(@Query() query: PaginationQueryDto) {
  return this.facultyService.findAll(query);
}
```

```ts
async findAll(query: PaginationQueryDto): Promise<ServiceResponse<PagedFacultyModel>> {
  const [rows, total_count] = await Promise.all([
    this.prisma.faculties.findMany({
      where, select: facultySelect,
      skip: query.page * query.page_size,
      take: query.page_size,
    }),
    this.prisma.faculties.count({ where }),
  ]);
  return ServiceResponse.ok({ items: rows.map(toFacultyModel), total_count }, 'Faculties retrieved successfully');
}
```

`PagedFacultyModel` คือ `class PagedFacultyModel extends PagedResult(FacultyModel) {}` ประกาศไว้ท้ายไฟล์ `entity/*.model.ts` ของทุกโมดูลที่มี list endpoint

**ข้อยกเว้น — endpoint แบบ lookup:** endpoint ที่หน้าบ้านต้องใช้ข้อมูล "ทั้งชุด" เพื่อสร้าง dropdown หรือต้นไม้โครงสร้าง ไม่ต้องแบ่งหน้า และคืนเป็น array ตรง ๆ ได้ (เช่น `GET /faculties/with-departments` และ `GET /faculties/with-departments/summary`) เงื่อนไขคือ:

- ข้อมูลเป็น master data ที่มีจำนวนจำกัดโดยธรรมชาติ (คณะ/ภาควิชา) ไม่ใช่ข้อมูลที่โตตามการใช้งาน (นิสิต, คำตอบแบบฟอร์ม)
- คืนเฉพาะแถวที่ `is_active = true`
- เขียนคอมเมนต์ที่ service ว่า "ไม่แบ่งหน้า" พร้อมเหตุผล

### 4.5 การยืนยันตัวตน

```ts
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('faculties')
export class FacultyController {
  create(@Body() dto: CreateFacultyDto, @CurrentUser() actor: AuthUser) {
    return this.facultyService.create(dto, actor);
  }
}
```

`AuthUser` (`{ userId, email, username }`) มาจาก [`JwtStrategy.validate()`](../src/modules/authentication/auth/strategies/jwt.strategy.ts) ใช้ `actor.username` เป็นค่า `created_by`/`updated_by` เสมอ

**สิทธิ์ของเมนู (VIEW / MANAGE):** `JwtAuthGuard` ยืนยันแค่ว่า "เป็นใคร" ไม่ได้ยืนยันว่า "ทำอะไรได้" endpoint ที่เขียนข้อมูลต้องตรวจสิทธิ์ของเมนูด้วย `MenuPermissionGuard` + `@RequireMenuPermission()`:

```ts
@UseGuards(JwtAuthGuard, MenuPermissionGuard)
@Controller('faculties')
export class FacultyController {
  @Post()
  @RequireMenuPermission(MENU_PATH.ORGANIZATION, MENU_ACTION.MANAGE)
  create(/* ... */) {}
}
```

- guard อ่านสิทธิ์จากฐานข้อมูลตาม user ใน session ไม่เชื่อสิทธิ์ที่ client ส่งมา
- นับเฉพาะกลุ่มสิทธิ์สถานะ `ACTIVE` (กลุ่ม `DRAFT` ไม่ให้สิทธิ์) และ `MANAGE` ครอบคลุม `VIEW`
- ไม่มีสิทธิ์ → 403 ก่อนถึง service จึงไม่มีการเขียนข้อมูล
- endpoint อ่านที่ผูกกับหน้าเมนูเดียว (เช่น `GET /faculties/with-departments` และ `/summary` ของหน้าโครงสร้างองค์กร) ใช้ `MENU_ACTION.VIEW`; GET lookup เดิมที่หลายหน้าใช้ร่วมกันยังตรวจแค่ JWT
- path ของเมนูเก็บไว้ที่ `MENU_PATH` ใน [`constants/permission.constant.ts`](../src/constants/permission.constant.ts) ต้องตรงกับ `menus.path` และ route ของหน้าบ้าน

### 4.6 Audit log

ทุกการเปลี่ยนแปลงข้อมูลต้องบันทึก audit log ผ่าน `AuditLogService.track()`:

```ts
async create(dto: CreateFacultyDto, actor: AuthUser) {
  const created = await this.auditLog.track(
    {
      ...AUDIT_EVENT.FACULTY_CREATED,
      description: `code=${dto.code} name=${dto.name}`,
      actor: { id: actor.userId, name: actor.username, type: AUDIT_ACTOR_TYPE.USER },
    },
    () => this.prisma.faculties.create({ data: { /* ... */ }, select: { id: true } }),
    (result) => result.id,
  );
  return ServiceResponse.created(await this.getModel(created.id), 'Faculty created successfully');
}
```

`AuditLogService` เป็น global provider inject เข้า constructor ได้โดยไม่ต้อง import module `track()` จะบันทึกผลลัพธ์ทั้งสำเร็จและล้มเหลวให้อัตโนมัติ และไม่ทำให้ transaction หลักล้มเหลวแม้การบันทึก log จะผิดพลาด

### 4.7 Application log และ Request log

เก็บเป็นไฟล์ JSON บรรทัดละรายการ (โค้ดอยู่ที่ [`src/logging/`](../src/logging/)) และแสดงใน console ด้วย

| ไฟล์ | เก็บอะไร | เขียนโดย |
|---|---|---|
| `logs/application/application.<วันที่>.<ลำดับ>.log` | การทำงาน คำเตือน และ error พร้อม stack | `Logger` ของ Nest |
| `logs/request/request.<วันที่>.<ลำดับ>.log` | ทุก request ยกเว้น `OPTIONS` | `requestLogMiddleware` |

- ใน service ใช้ `private readonly logger = new Logger(XxxService.name)` ตามปกติ ถ้าเป็น error ให้ส่ง stack ด้วย: `this.logger.error('ข้อความ', error.stack)`
- ทั้งสองไฟล์ใช้ `reqId` เดียวกัน และส่งกลับทาง header `X-Request-Id`
- request log ไม่เก็บ body และปิดค่า query ที่เป็นความลับ ห้ามเขียนรหัสผ่านหรือ token ลง application log เอง
- ขึ้นไฟล์ใหม่ทุกวันหรือเมื่อครบ 10 MB และเก็บย้อนหลัง 30 ไฟล์ต่อชนิด ตั้งค่าที่ `log` ใน `app.setting.json` หรือใช้ `LOG_DIR`, `LOG_LEVEL`
- หน้าเว็บอ่านผ่าน `GET /api/system-log/application` และ `/api/system-log/request` ต้องรัน `npm run db:sql:system-log` แล้วเปิดสิทธิ์เมนูที่หน้ากลุ่มสิทธิ์ก่อน

---

## 5. โครงสร้างของ 1 โมดูล

อ้างอิงจาก [`src/modules/academic-data/faculty/`](../src/modules/academic-data/faculty/):

```
faculty/
├── faculty.module.ts          # ประกาศ controller และ service ของโมดูล
├── faculty.controller.ts      # กำหนด route, guard, swagger decorator เท่านั้น
├── faculty.service.ts         # business logic ทั้งหมด
├── dto/
│   ├── create-faculty.dto.ts
│   └── update-faculty.dto.ts
├── entity/
│   └── faculty.model.ts       # response model สำหรับ Swagger
├── mapper/
│   └── faculty.mapper.ts      # แปลง Prisma row เป็น response model
└── select/
    └── faculty.select.ts      # Prisma select ของโมดูล
```

| ไฟล์ | หน้าที่ |
|---|---|
| `*.controller.ts` | รับ request, ตรวจสอบผ่าน DTO, เรียก service — ไม่มี business logic |
| `*.service.ts` | logic ทั้งหมด: ตรวจสอบข้อมูล, query, เขียนข้อมูล, บันทึก audit log |
| `dto/create-*.dto.ts` | รูปแบบและการตรวจสอบข้อมูลของ request body |
| `entity/*.model.ts` | รูปแบบของ response ที่แสดงใน Swagger |
| `mapper/*.mapper.ts` | แปลง Prisma row เป็น model |
| `select/*.select.ts` | กำหนด shape ของ Prisma query |

---

## 6. การเพิ่มโมดูลใหม่

สร้างโครง module/controller/service ด้วยคำสั่งของ Nest CLI:

```bash
nest g resource modules/<group>/<name> --type rest
```

คำสั่งนี้สร้าง `module.ts`, `controller.ts`, `service.ts`, `dto/`, `*.service.spec.ts` และผูกโมดูลเข้า module กลางของหมวดให้อัตโนมัติ (ลบไฟล์ `*.service.spec.ts` ทิ้ง — repo นี้ไม่มีเทสต์ ดูหัวข้อ 8) จากนั้นปรับไฟล์ที่ได้ให้ตรงกับแนวทางของโปรเจกต์ (หัวข้อ 4-5):

1. เปลี่ยนโฟลเดอร์ `entities/` เป็น `entity/` และเปลี่ยนไฟล์ `<name>.entity.ts` เป็น `<name>.model.ts`
2. สร้างโฟลเดอร์ `mapper/` และ `select/` เพิ่ม
3. แก้ `service.ts` ให้ query ผ่าน `select` ที่ประกาศไว้ คืนค่าเป็น `ServiceResponse` และบันทึก audit log ทุก mutation
4. แก้ `controller.ts` ให้มี `@ApiBearerAuth()`, `@UseGuards(JwtAuthGuard)`, และ decorator `@ApiServiceResponse`/`@ApiPaginatedResponse` ตามความเหมาะสม
5. เพิ่ม audit event ของโมดูลใหม่ใน [`constants/audit-event.constant.ts`](../src/constants/audit-event.constant.ts)
6. เพิ่ม tag ของโมดูลใหม่ใน `TAG_GROUPS` ที่ [`main.ts`](../src/main.ts) เพื่อให้แสดงผลถูกต้องในหน้าเอกสาร API
7. ลบ `*.service.spec.ts` ที่ Nest CLI สร้างให้ทิ้ง แล้วไปเพิ่มเทสต์ที่ repo ทดสอบแทน (หัวข้อ 8)

ใช้ [`src/modules/academic-data/faculty/`](../src/modules/academic-data/faculty/) เป็นตัวอย่างอ้างอิงระหว่างปรับไฟล์

---

## 7. แนวทางเพิ่มเติมที่พบบ่อย

### 7.1 Sub-resource ของ resource หลัก

หากมีตารางที่ผูกกับ resource หลักแบบ many-to-many (เช่นสมาชิกในกลุ่ม) ให้เพิ่มเป็น endpoint ย่อยใต้ path เดิม ไม่แยกเป็นโมดูลใหม่ — ดูตัวอย่างที่ [`group-permission.controller.ts`](../src/modules/permission-management/group-permission/group-permission.controller.ts):

- `POST /group-permission/:id/users` — เพิ่มสมาชิก (เฉพาะที่ยังไม่มี)
- `PUT /group-permission/:id/users` — sync สมาชิกทั้งหมด (รายการที่ไม่ส่งมาจะถูกลบออก)

### 7.2 Transaction

หาก mutation หนึ่งครั้งต้องเขียนมากกว่า 1 ตาราง ต้องครอบด้วย `this.prisma.$transaction(async (tx) => { ... })` และใช้ `tx` แทน `this.prisma` ภายในทั้งหมด เพื่อป้องกันข้อมูลค้างเมื่อขั้นตอนใดขั้นตอนหนึ่งล้มเหลว ตรวจสอบความถูกต้องของข้อมูลอ้างอิงก่อนเปิด transaction เสมอ ดูตัวอย่างที่ [`group-permission.service.ts`](../src/modules/permission-management/group-permission/group-permission.service.ts) เมธอด `create()`

### 7.3 การตรวจสอบ foreign key ก่อนบันทึก

ตรวจสอบว่าข้อมูลที่อ้างอิง (เช่น `faculty_id`) มีอยู่จริงก่อน insert เสมอ เพื่อคืนค่า error ที่ชัดเจน (400) แทนที่จะปล่อยให้เกิด foreign key constraint error ที่ฐานข้อมูล ซึ่งจะกลายเป็น 500 Internal Server Error

### 7.4 เวลา

ใช้ `nowLocal()` ([`common/time.util.ts`](../src/common/time.util.ts)) แทน `new Date()` ทุกจุดที่บันทึกหรือเปรียบเทียบเวลา เนื่องจากฐานข้อมูลเก็บเวลาแบบไทยโดยไม่มี timezone

---

## 8. การทดสอบ

**repo นี้ไม่มีเทสต์** — unit / integration / e2e ทั้งหมดอยู่ที่ repository ทดสอบแยกต่างหาก ในนี้จึงไม่มี jest, supertest, playwright, โฟลเดอร์ `test/` หรือ `e2e/` และไม่มี script `npm test` ให้เรียก

ถ้า `nest g resource` สร้าง `*.service.spec.ts` ให้ ให้ลบทิ้งก่อน commit

---

## 9. การตรวจสอบก่อน commit

```bash
npx tsc --noEmit
npm run lint
npm run build
```

ทั้งสามคำสั่งต้องผ่านทั้งหมดก่อน commit (unit test รันที่ repo ทดสอบแยก — ดูหัวข้อ 8)

---

## 10. เอกสาร API

Swagger รวบรวม endpoint จาก decorator (`@ApiTags`, `@ApiProperty`, `@ApiServiceResponse`) โดยอัตโนมัติ tag ใหม่ต้องเพิ่มเข้า `TAG_GROUPS` ใน [`main.ts`](../src/main.ts) ด้วย เพื่อให้แสดงกลุ่มและป้ายกำกับถูกต้องในหน้า `/docs`
