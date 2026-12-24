import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import { apiReference } from '@scalar/nestjs-api-reference';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { Logger as PinoLogger } from 'pino';
import { AppModule } from './app.module';
import { flushLogs } from './logging/log-files';
import { REQUEST_LOGGER } from './logging/logging.module';
import { requestLogMiddleware } from './logging/request-log.middleware';

// Pin the CDN bundle version — ทั้งกัน breaking change แบบไม่รู้ตัว และให้ CSS hack
// ด้านล่าง (อิง DOM ภายในที่ไม่ใช่ public API) มีโอกาสพังน้อยลงเมื่อ Scalar ออกเวอร์ชันใหม่
const SCALAR_CDN = 'https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.64.1';
const PHOSPHOR_CDN =
  'https://cdn.jsdelivr.net/npm/@phosphor-icons/core@2.1.1/assets/regular';

// documentId ที่ Scalar generate เอง — ตอนแรกเข้าใจว่าเป็น slugify(info.title) ตามที่ตาม
// source code (main branch) บอกไว้ แต่เช็คจาก DOM จริงของเวอร์ชันที่ pin (1.64.1) ผ่าน
// devtools แล้วพบว่าจริง ๆ เป็น 'api-1' (fallback เพราะไม่ได้ตั้ง config.slug/title explicit
// — main branch ที่เคยอ่านมาล้ำหน้ากว่า release ที่ใช้จริง) ยืนยันด้วย
// `document.querySelector('[data-sidebar-id]')` บนหน้า /docs ที่รันจริง
// ถ้าจะเปลี่ยนพฤติกรรมนี้ในอนาคต ให้เช็ค data-sidebar-id จาก DOM จริงอีกทีเสมอ อย่าเดาจาก source
const DOCUMENT_ID = 'api-1';

// ไอคอนของทั้ง document (โผล่ครั้งเดียวข้างชื่อ API บน sidebar) — x-scalar-icon อ่านที่ระดับ
// document เท่านั้น (traverse-document.ts: `icon: document['x-scalar-icon']`) ใช้ชื่อจาก
// รายการไอคอนภายในของ Scalar เอง (packages/icons/src/library/icons) ไม่ใช่ Phosphor
const DOCUMENT_ICON = 'programming-cloud';

// ชื่อ/ไอคอน/สี/คำอธิบายของแต่ละหมวด API — จัดกลุ่มให้ sidebar อ่านง่ายขึ้น (x-tagGroups)
// name ต้องตรงกับ @ApiTags(...) ของแต่ละ controller เป๊ะ ๆ ไม่งั้น swagger จะจับคู่ไม่ได้
//
// icon = ชื่อไอคอนจาก Phosphor (https://phosphoricons.com, regular weight) — ยิงตรงจาก
// jsdelivr เป็น mask-image ผ่าน CSS ด้านล่าง ไม่ต้องโหลดไฟล์มาเก็บเองในโปรเจกต์
const TAG_GROUPS: {
  name: string;
  /** ไอคอน + สีของหัวกลุ่ม (เช่น "Auth & Access") — สีจะอยู่ที่ระดับกลุ่มเท่านั้น */
  icon: string;
  color: string;
  /** tag ย่อยข้างใน มีแค่ไอคอน ไม่มีสีเฉพาะ (ให้สีของกลุ่มเป็นตัวจัดหมวดสายตา) */
  tags: {
    name: string;
    label: string;
    icon: string;
    description: string;
  }[];
}[] = [
  {
    name: '1. Authentication',
    icon: 'key',
    color: '#8b5cf6',
    tags: [
      {
        name: 'auth',
        label: 'Auth',
        icon: 'lock',
        description:
          'เข้าสู่ระบบ ออกจากระบบ ต่ออายุ token และดูข้อมูลผู้ใช้ที่ล็อกอินอยู่ — ทุกหมวดถัดไปต้องผ่าน JWT guard ตัวนี้ก่อน',
      },
    ],
  },
  {
    name: '2. Permission Management',
    icon: 'users-three',
    color: '#6366f1',
    tags: [
      {
        name: 'user',
        label: 'Users',
        icon: 'user',
        description: 'จัดการบัญชีผู้ใช้งานและการผูก role (เมนู Users)',
      },
      {
        name: 'group-permission',
        label: 'Group Permission',
        icon: 'shield-check',
        description:
          'กลุ่มสิทธิ์ (RBAC) สมาชิกในกลุ่ม เมนูที่เข้าถึงได้ และขอบเขตข้อมูล — ทุก endpoint ถัดไปเช็คสิทธิ์จากหมวดนี้ (เมนู Group Permission)',
      },
    ],
  },
  {
    name: '3. Academic Data',
    icon: 'database',
    color: '#06b6d4',
    tags: [
      {
        name: 'faculties',
        label: 'Faculties',
        icon: 'graduation-cap',
        description: 'ข้อมูลคณะ (เมนู Organization Structure)',
      },
      {
        name: 'departments',
        label: 'Departments',
        icon: 'buildings',
        description: 'ข้อมูลภาควิชา (เมนู Organization Structure)',
      },
      {
        name: 'academic-terms',
        label: 'Academic Terms',
        icon: 'calendar-blank',
        description:
          'ปีการศึกษาและภาคเรียน — คืนภาคเรียนมาพร้อมปีการศึกษาเสมอ (เมนู Academic Year / Semester)',
      },
      {
        name: 'courses',
        label: 'Courses',
        icon: 'book-open',
        description:
          'ข้อมูลรายวิชา — master data ที่หมวด Form/Evaluation อ้างอิงเป็น foreign key (เมนู Courses)',
      },
      {
        name: 'students',
        label: 'Students',
        icon: 'student',
        description:
          'โปรไฟล์ทางวิชาการของนักศึกษา (รหัสนักศึกษา ปีที่เข้า ภาควิชา) ผูก 1:1 กับบัญชีผู้ใช้ในหมวด Members และเป็นเป้าหมายของการประเมิน (เมนู Students)',
      },
      {
        name: 'groups',
        label: 'Groups',
        icon: 'users-four',
        description:
          'กลุ่มและสมาชิกกลุ่ม — สมาชิกผูกกับรายวิชา (group_id + user_id + course_id) จึงต้องระบุ course_id เสมอเมื่อเรียก /groups/:id/members ใช้เป็นเป้าหมายการประเมินแบบกลุ่ม (เมนู Groups)',
      },
    ],
  },
  {
    name: '4. Form Management',
    icon: 'note-pencil',
    color: '#10b981',
    tags: [
      {
        name: 'form-builder',
        label: 'Forms',
        icon: 'list-plus',
        description:
          'รายการฟอร์มและการแก้ไข schema ของฟอร์มประเมิน (เมนู Form List, Form Builder)',
      },
      {
        name: 'scoring-rubric',
        label: 'Rubric Config',
        icon: 'ruler',
        description:
          'เกณฑ์การให้คะแนนของฟอร์ม — ผูกกับฟอร์มเสมอ ไม่มีความหมายเดี่ยว ๆ (เมนู Rubric Config)',
      },
      {
        name: 'template-library',
        label: 'Template Library',
        icon: 'files',
        description:
          'คลังเทมเพลตฟอร์ม (ต้นแบบ) ที่นำไปสร้างฟอร์มจริงซ้ำได้ (เมนู Template Library)',
      },
    ],
  },
  {
    name: '5. Evaluation',
    icon: 'checks',
    color: '#f59e0b',
    tags: [
      {
        name: 'evaluation',
        label: 'Evaluations',
        icon: 'exam',
        description:
          'งานประเมินทั้งหมด — My Evaluations / Evaluation History เป็น resource เดียวกัน ต่างกันแค่ filter (เมนู Evaluation)',
      },
      {
        name: 'evaluator-assignment',
        label: 'Assignment',
        icon: 'user-check',
        description:
          'มอบหมายผู้ประเมินให้แต่ละงานประเมิน (เมนู Evaluation › Assignment)',
      },
    ],
  },
  {
    name: '6. Scores & Reports',
    icon: 'chart-pie-slice',
    color: '#3b82f6',
    tags: [
      {
        name: 'view-score',
        label: 'Scores',
        icon: 'target',
        description:
          'ผลคะแนนที่เป็น output ของการประเมิน — My Scores / View Scores ต่างกันที่ scope และสิทธิ์ (เมนู Score)',
      },
      {
        name: 'dashboard',
        label: 'Dashboard',
        icon: 'chart-line-up',
        description:
          'ตัวเลขสรุปภาพรวม อ่านจากข้อมูล evaluation/score ที่ประมวลผลแล้ว (เมนู Dashboard)',
      },
    ],
  },
  {
    name: '7. Activity Logs',
    icon: 'gear-six',
    color: '#ef4444',
    tags: [
      {
        name: 'audit-log',
        label: 'Audit Log',
        icon: 'clipboard-text',
        description:
          'บันทึกการใช้งานระบบ — cross-cutting ไม่มีหมวดไหนพึ่งพา (เมนู Audit Log)',
      },
      {
        name: 'system-log',
        label: 'System Log',
        icon: 'terminal-window',
        description:
          'Application log (การทำงานและ error ของแอป) และ Request log (request ที่เข้ามา) อ่านจากไฟล์ log ของ server',
      },
    ],
  },
  {
    name: '8. Other',
    icon: 'dots-three-outline',
    color: '#64748b',
    tags: [
      {
        name: 'notification',
        label: 'Notifications',
        icon: 'bell',
        description:
          'การแจ้งเตือนในระบบของผู้ใช้ที่ล็อกอินอยู่ และส่งอีเมลทดสอบ (ข้อความ/โลโก้/ลายเซ็นของอีเมลแก้ที่ app.setting.json > mail)',
      },
      {
        name: 'menus',
        label: 'Menus',
        icon: 'list-dashes',
        description:
          'แคตตาล็อกเมนูของระบบแบบ tree (เมนูหลัก + children) — ถ้าต้องการ tree พร้อม action ไว้ตั้งสิทธิ์ ใช้ GET /group-permissions/available-menus',
      },
      {
        name: 'statuses',
        label: 'Statuses',
        icon: 'toggle-left',
        description:
          'แคตตาล็อกสถานะของระบบ (ACTIVE / INACTIVE) — ไว้ดึง status_id ไปใช้ตอนสร้าง/แก้ไขข้อมูลที่ต้องอ้างสถานะ',
      },
      {
        name: 'support',
        label: 'Support',
        icon: 'lifebuoy',
        description:
          'ช่องทางติดต่อและคำขอความช่วยเหลือจากหน้า /help — เรียกได้โดยไม่ต้องเข้าสู่ระบบ',
      },
    ],
  },
];

/**
 * แปะ description + x-displayName ลงในแต่ละ tag ของ OpenAPI document แล้วเพิ่ม x-tagGroups
 * ไว้จัดหมวดใน sidebar ของ Scalar และ x-scalar-icon ที่ document root
 */
function decorateDocument(document: OpenAPIObject): void {
  const extended = document as OpenAPIObject & Record<string, unknown>;
  extended['x-scalar-icon'] = DOCUMENT_ICON;

  const allTags = TAG_GROUPS.flatMap((group) => group.tags);
  document.tags = allTags.map((tag) => ({
    name: tag.name,
    description: tag.description,
    'x-displayName': tag.label,
  }));

  extended['x-tagGroups'] = TAG_GROUPS.map((group) => ({
    name: group.name,
    tags: group.tags.map((tag) => tag.name),
  }));
}

// slugify ชื่อกลุ่ม (เช่น "Auth & Access" → "auth-access") ให้ตรงกับที่ Scalar generate
// เป็น data-sidebar-id ของ tag-group — เทียบ pattern จาก DOM จริงบน /docs (ดูคอมเมนต์ DOCUMENT_ID)
function toGroupSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/[\s-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

// ไอคอน mask-image ตัวเดียว ใช้ซ้ำทั้งบรรทัด tag และ tag-group
// รับได้หลาย selector เพราะ tag ที่มี/ไม่มี endpoint คนละโครง DOM กัน (ดู buildSidebarIconCss)
function iconRule(selectors: string[], iconName: string): string {
  const iconUrl = `${PHOSPHOR_CDN}/${iconName}.svg`;
  return `
  ${selectors.map((selector) => `${selector}::before`).join(',\n  ')} {
    content: '';
    display: inline-block;
    flex-shrink: 0;
    width: 14px;
    height: 14px;
    margin-right: 6px;
    vertical-align: -2px;
    background-color: currentColor;
    -webkit-mask-image: url('${iconUrl}');
    mask-image: url('${iconUrl}');
    -webkit-mask-repeat: no-repeat;
    mask-repeat: no-repeat;
    -webkit-mask-size: contain;
    mask-size: contain;
  }`;
}

/**
 * ไอคอนต่อ tag/tag-group ใน sidebar (Phosphor, ผ่าน mask-image) + สีเฉพาะที่หัวกลุ่ม
 * (tag ย่อยข้างในมีแค่ไอคอน ไม่มีสีเฉพาะ — ให้สีของกลุ่มเป็นตัวจัดหมวดสายตา ไม่ลามไปโดน
 * ลูกศร toggle หรือ operation ย่อยข้างใน)
 *
 * ⚠️ ใช้ `[data-sidebar-id="..."]` + class `.group\/button-label` ซึ่งเป็น DOM ภายในของ
 * @scalar/sidebar (ไม่ใช่ public API / ไม่มีในเอกสาร) — ยืนยันโครงสร้างทั้งหมดนี้แล้วผ่าน
 * devtools บน /docs ที่รันจริง (เวอร์ชันที่ pin ไว้ที่ SCALAR_CDN):
 *  - tag ที่มี endpoint (พับได้):  li > div > button .group/button-label
 *  - tag ที่ยังไม่มี endpoint:     li > button .group/button-label   ← ไม่มี div คั่น
 *  - tag-group:                    li > div:nth-child(2) .group/button-label
 * สองเคสแรกต้องเขียนแยก selector เพราะ Scalar render tag ที่ไม่มี operation เป็น leaf
 * (ไม่มี wrapper div ของปุ่มพับ) — ถ้าจับแค่แบบเดียวไอคอนจะหายไปทั้งแถว
 * ถ้า Scalar เปลี่ยนโครง component พวกนี้ในเวอร์ชันใหม่ ไอคอน/สีอาจไม่ขึ้น (ข้อความยังอ่านได้ปกติ
 * เพราะ x-displayName เป็น mechanism คนละตัวที่ทำงานอิสระจากส่วนนี้) — ล็อกเวอร์ชัน CDN ไว้แล้ว
 * (ดู SCALAR_CDN) เพื่อลดความเสี่ยงตรงนี้
 */
function buildSidebarIconCss(): string {
  const tagRules = TAG_GROUPS.flatMap((group) => group.tags).map((tag) => {
    const item = `[data-sidebar-id="${DOCUMENT_ID}/tag/${tag.name}"]`;
    return iconRule(
      [
        `${item} > div > button .group\\/button-label`,
        `${item} > button .group\\/button-label`,
      ],
      tag.icon,
    );
  });

  const groupRules = TAG_GROUPS.map((group) => {
    const label = `[data-sidebar-id="${DOCUMENT_ID}/tag-group/${toGroupSlug(group.name)}"] > div:nth-child(2) .group\\/button-label`;
    return `
  ${label} {
    color: ${group.color};
  }
  ${iconRule([label], group.icon)}`;
  });

  return [...groupRules, ...tagRules].join('\n');
}

// Scalar theme — จับคู่กับ palette ของหน้าบ้าน (primary #6D28D9 / secondary #7c3aed)
// อ้างอิงชื่อ CSS variable จาก https://guides.scalar.com/scalar/scalar-api-references/themes
function buildScalarCustomCss(): string {
  return `
  .light-mode {
    --scalar-color-1: #22223b;
    --scalar-color-2: #4a4e69;
    --scalar-color-3: rgba(34, 34, 59, 0.45);
    --scalar-color-accent: #6d28d9;
    --scalar-background-1: #ffffff;
    --scalar-background-2: #f8fafc;
    --scalar-background-3: #eef1f6;
    --scalar-background-accent: rgba(109, 40, 217, 0.06);
    --scalar-border-color: rgba(15, 23, 42, 0.08);

    --scalar-sidebar-background-1: #f8fafc;
    --scalar-sidebar-color-1: #22223b;
    --scalar-sidebar-color-2: #4a4e69;
    --scalar-sidebar-border-color: rgba(15, 23, 42, 0.08);
    --scalar-sidebar-item-hover-background: rgba(109, 40, 217, 0.08);
    --scalar-sidebar-item-hover-color: #6d28d9;
    --scalar-sidebar-item-active-background: rgba(109, 40, 217, 0.12);
    --scalar-sidebar-color-active: #6d28d9;

    --scalar-button-1: #6d28d9;
    --scalar-button-1-color: #ffffff;
    --scalar-button-1-hover: #7c3aed;
  }
  .dark-mode {
    --scalar-color-1: #f8fafc;
    --scalar-color-2: #94a3b8;
    --scalar-color-3: rgba(148, 163, 184, 0.45);
    --scalar-color-accent: #a78bfa;
    --scalar-background-1: #111827;
    --scalar-background-2: #0b0f1a;
    --scalar-background-3: #1a2333;
    --scalar-background-accent: rgba(124, 58, 237, 0.16);
    --scalar-border-color: rgba(148, 163, 184, 0.14);

    --scalar-sidebar-background-1: #0b0f1a;
    --scalar-sidebar-color-1: #f8fafc;
    --scalar-sidebar-color-2: #94a3b8;
    --scalar-sidebar-border-color: rgba(148, 163, 184, 0.14);
    --scalar-sidebar-item-hover-background: rgba(124, 58, 237, 0.16);
    --scalar-sidebar-item-hover-color: #a78bfa;
    --scalar-sidebar-item-active-background: rgba(124, 58, 237, 0.22);
    --scalar-sidebar-color-active: #a78bfa;

    --scalar-button-1: #7c3aed;
    --scalar-button-1-color: #ffffff;
    --scalar-button-1-hover: #6d28d9;
  }

  /* โค้งมนขึ้น ให้เข้ากับสไตล์การ์ด/ปุ่มฝั่งหน้าบ้าน */
  :root {
    --scalar-radius: 8px;
    --scalar-radius-lg: 12px;
    --scalar-radius-xl: 16px;
  }

  /* ไอคอน + สีต่อหมวด API ใน sidebar */
  ${buildSidebarIconCss()}
`;
}

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const config = app.get(ConfigService);

  const logger = app.get(Logger);
  app.useLogger(logger);

  // error ที่ไม่มีใครจับ: ลง application log ให้ครบก่อนปิด process (Node ปิดอยู่แล้วตามปกติ)
  const exitOnError = (error: unknown) => {
    logger.fatal(error instanceof Error ? error : String(error), 'Process');
    flushLogs();
    process.exit(1);
  };
  process.on('uncaughtException', exitOnError);
  process.on('unhandledRejection', exitOnError);

  // ต้องเป็น middleware ตัวแรก ให้ request log เห็นทุก request
  app.use(requestLogMiddleware(app.get<PinoLogger>(REQUEST_LOGGER)));

  // Relax CSP so the API docs UIs can run: Scalar loads its script from the
  // jsdelivr CDN + an inline init script; Swagger UI uses inline scripts too.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'script-src': [
            "'self'",
            "'unsafe-inline'",
            'https://cdn.jsdelivr.net',
          ],
          'img-src': ["'self'", 'data:', 'https://cdn.jsdelivr.net'],
          'style-src': ["'self'", "'unsafe-inline'", 'https:'],
          'worker-src': ["'self'", 'blob:'],
          'connect-src': ["'self'", 'https:'],
        },
      },
    }),
  );
  // credentials: true = ยอมให้ browser แนบ cookie ของ session มาด้วย
  // (จึงระบุ origin ให้ชัด — spec ห้ามใช้ '*' คู่กับ credentials)
  app.enableCors({
    origin: config.get<string[]>('cors.origins'),
    credentials: true,
  });
  app.setGlobalPrefix('api');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // OpenAPI document generated by @nestjs/swagger from the decorators.
  const openapi = new DocumentBuilder()
    .setTitle('Wanix Server API')
    .setDescription('Evaluation platform backend — 18 modules ใน 8 หมวด API')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, openapi);
  decorateDocument(document);

  // Scalar UI (nicer, interactive) — loads its renderer from the jsdelivr CDN.
  // theme: 'none' + customCss เอง กัน built-in theme ทับ --scalar-* variables ที่กำหนดไว้
  app.use(
    '/docs',
    apiReference({
      content: document,
      cdn: SCALAR_CDN,
      theme: 'none',
      customCss: buildScalarCustomCss(),
    }),
  );

  // Swagger UI — fully self-hosted (assets from swagger-ui-dist), works offline
  // and behind networks that block the CDN. Same OpenAPI document.
  SwaggerModule.setup('swagger', app, document);

  const port = config.get<number>('port')!;
  await app.listen(port);
  logger.log(`🚀 Server running on http://localhost:${port}/api`);
  logger.log(`📚 Scalar docs:  http://localhost:${port}/docs`);
  logger.log(`📖 Swagger docs: http://localhost:${port}/swagger`);
}
void bootstrap();
