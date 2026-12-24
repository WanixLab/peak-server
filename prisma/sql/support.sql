-- ---------------------------------------------------------------------------
-- ศูนย์ช่วยเหลือ (/help) — รันซ้ำได้
-- 0) ตาราง support_channels / support_requests (ตรงกับ schema.prisma; สร้างเฉพาะที่ยังไม่มี
--    ไม่แตะตารางอื่น จึงใช้แทน prisma db push ได้)
-- 1) เมนู /settings/support สำหรับผู้ดูแล (ยังไม่ให้สิทธิ์กลุ่มใด เปิดได้ที่หน้ากลุ่มสิทธิ์)
-- 2) ช่องทางติดต่อเริ่มต้น (ใส่เฉพาะตอนตารางยังว่าง ไม่ทับค่าที่แก้ไว้)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS support_channels (
  id           uuid         NOT NULL DEFAULT gen_random_uuid(),
  code         varchar(100) NOT NULL,
  type         varchar(20)  NOT NULL,
  title        varchar(255) NOT NULL,
  value        varchar(500) NOT NULL,
  description  text,
  availability varchar(255),
  sort_order   integer      NOT NULL DEFAULT 1,
  is_published boolean      NOT NULL DEFAULT true,
  is_active    boolean      NOT NULL DEFAULT true,
  created_by   varchar(255) NOT NULL,
  created_at   timestamp(6) DEFAULT now(),
  updated_by   varchar(255),
  updated_at   timestamp(6),
  CONSTRAINT support_channels_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_channels_code
  ON support_channels (code) WHERE (is_active = true);

CREATE TABLE IF NOT EXISTS support_requests (
  id              uuid         NOT NULL DEFAULT gen_random_uuid(),
  request_no      serial       NOT NULL,
  issue_type      varchar(50)  NOT NULL,
  name            varchar(255) NOT NULL,
  email           varchar(255) NOT NULL,
  username        varchar(255),
  details         text         NOT NULL,
  status          varchar(20)  NOT NULL DEFAULT 'NEW',
  resolution_note text,
  resolved_at     timestamp(6),
  ip_address      varchar(100),
  user_agent      text,
  created_at      timestamp(6) NOT NULL DEFAULT now(),
  updated_by      varchar(255),
  updated_at      timestamp(6),
  CONSTRAINT support_requests_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_support_requests_no
  ON support_requests (request_no);
CREATE INDEX IF NOT EXISTS idx_support_requests_status
  ON support_requests (status, created_at DESC);

INSERT INTO support_channels (code, type, title, value, description, availability, sort_order, created_by)
SELECT v.code, v.type, v.title, v.value, v.description, v.availability, v.sort_order, 'support.sql'
FROM (VALUES
  ('EMAIL', 'EMAIL', 'อีเมล Support', 'support@peak.example.com',
   'เหมาะสำหรับคำถามทั่วไปหรือเรื่องที่มีไฟล์ประกอบ', 'ตอบกลับภายใน 1 วันทำการ', 1),
  ('PHONE', 'PHONE', 'โทรศัพท์', '02-000-0000',
   'ติดต่อทีมงานสำหรับปัญหาที่ต้องการความช่วยเหลือเร่งด่วน', 'จ.–ศ. 08:30–16:30 น.', 2)
) AS v (code, type, title, value, description, availability, sort_order)
WHERE NOT EXISTS (SELECT 1 FROM support_channels);

INSERT INTO menus (parent_id, name, path, icon, sort_order, created_by)
SELECT p.id, 'ศูนย์ช่วยเหลือ', '/settings/support', 'SupportAgent', 4.00, 'SYSTEM'
FROM menus p
WHERE p.path = '/settings' AND p.is_active
  AND NOT EXISTS (SELECT 1 FROM menus m WHERE m.path = '/settings/support' AND m.is_active)
LIMIT 1;
