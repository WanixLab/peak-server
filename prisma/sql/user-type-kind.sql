-- ---------------------------------------------------------------------------
-- user_types.kind — แยกประเภทผู้ใช้หลักของระบบออกจากบทบาทที่ใช้กับกลุ่ม (รันซ้ำได้)
--   USER       ประเภทผู้ใช้หลัก (ADMIN, STAFF, STUDENT, TEACHER)
--   GROUP_ROLE บทบาทใน group_members (ADVISOR, LEADER, MEMBER)
--   SYSTEM     บัญชีจัดการระบบ (SYSTEM_MANAGER)
-- ---------------------------------------------------------------------------

ALTER TABLE user_types
  ADD COLUMN IF NOT EXISTS kind varchar(20) NOT NULL DEFAULT 'USER';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ck_user_types_kind') THEN
    ALTER TABLE user_types
      ADD CONSTRAINT ck_user_types_kind CHECK (kind IN ('USER', 'GROUP_ROLE', 'SYSTEM'));
  END IF;
END $$;

UPDATE user_types SET kind = 'GROUP_ROLE' WHERE code IN ('ADVISOR', 'LEADER', 'MEMBER') AND kind <> 'GROUP_ROLE';
UPDATE user_types SET kind = 'SYSTEM'     WHERE code IN ('SYSTEM_MANAGER') AND kind <> 'SYSTEM';
