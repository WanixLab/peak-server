-- ---------------------------------------------------------------------------
-- ความยินยอม (PDPA) — รันซ้ำได้
-- 0) ตาราง consent_topics / user_consents (ตรงกับ schema.prisma; สร้างเฉพาะที่ยังไม่มี
--    ไม่แตะตารางอื่น จึงใช้แทน prisma db push ได้)
-- 1) เมนู /settings/consent (ถ้า master-data.sql ยังไม่ได้รัน)
-- 2) หัวข้อเริ่มต้น: นโยบายความเป็นส่วนตัว (จำเป็นต่อการใช้งาน)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS consent_topics (
  id           uuid         NOT NULL DEFAULT gen_random_uuid(),
  code         varchar(100) NOT NULL,
  title        varchar(500) NOT NULL,
  content      text         NOT NULL,
  version      integer      NOT NULL DEFAULT 1,
  is_required  boolean      NOT NULL DEFAULT false,
  is_published boolean      NOT NULL DEFAULT true,
  sort_order   integer      NOT NULL DEFAULT 1,
  is_active    boolean      NOT NULL DEFAULT true,
  created_by   varchar(255) NOT NULL,
  created_at   timestamp(6) DEFAULT now(),
  updated_by   varchar(255),
  updated_at   timestamp(6),
  CONSTRAINT consent_topics_pkey PRIMARY KEY (id)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_consent_topics_code
  ON consent_topics (code) WHERE (is_active = true);

CREATE TABLE IF NOT EXISTS user_consents (
  id               uuid         NOT NULL DEFAULT gen_random_uuid(),
  user_id          uuid         NOT NULL,
  consent_topic_id uuid         NOT NULL,
  topic_version    integer      NOT NULL,
  is_accepted      boolean      NOT NULL,
  ip_address       varchar(100),
  user_agent       text,
  responded_at     timestamp(6) NOT NULL DEFAULT now(),
  CONSTRAINT user_consents_pkey PRIMARY KEY (id),
  CONSTRAINT user_consents_user_id_fkey FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE ON UPDATE NO ACTION,
  CONSTRAINT user_consents_consent_topic_id_fkey FOREIGN KEY (consent_topic_id)
    REFERENCES consent_topics (id) ON DELETE NO ACTION ON UPDATE NO ACTION
);

CREATE INDEX IF NOT EXISTS idx_user_consents_user_topic
  ON user_consents (user_id, consent_topic_id, responded_at DESC);
CREATE INDEX IF NOT EXISTS idx_user_consents_topic_version
  ON user_consents (consent_topic_id, topic_version);

INSERT INTO menus (parent_id, name, path, icon, sort_order, created_by)
SELECT p.id, 'ความยินยอม (PDPA)', '/settings/consent', 'VerifiedUser', 3.00, 'SYSTEM'
FROM menus p
WHERE p.path = '/settings' AND p.is_active
  AND NOT EXISTS (SELECT 1 FROM menus m WHERE m.path = '/settings/consent' AND m.is_active)
LIMIT 1;

INSERT INTO consent_topics (code, title, content, is_required, is_published, sort_order, created_by)
SELECT 'PRIVACY_POLICY',
       'นโยบายความเป็นส่วนตัว',
       E'ระบบ PEAK เก็บและใช้ข้อมูลส่วนบุคคลของคุณ ได้แก่ ชื่อ อีเมล ชื่อผู้ใช้ ข้อมูลการศึกษา และผลการประเมิน เพื่อใช้ในการประเมินผลการเรียนและการบริหารจัดการการศึกษาเท่านั้น\n\nข้อมูลจะถูกเก็บตลอดระยะเวลาที่คุณมีสถานะในสถาบัน และจะไม่ถูกเปิดเผยแก่บุคคลภายนอกโดยไม่ได้รับอนุญาต เว้นแต่กฎหมายกำหนด\n\nคุณมีสิทธิ์ขอเข้าถึง แก้ไข หรือขอลบข้อมูลของคุณ ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 โดยติดต่อผู้ดูแลระบบ',
       true, true, 1, 'consent.sql'
WHERE NOT EXISTS (
  SELECT 1 FROM consent_topics WHERE code = 'PRIVACY_POLICY' AND is_active
);
