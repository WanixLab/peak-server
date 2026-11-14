-- ---------------------------------------------------------------------------
-- action ของเมนู (menu_actions) — รันซ้ำได้
-- ทุกเมนูเลือกได้ทุก action ที่ active
-- เพิ่ม action ใหม่: เพิ่มแถวที่นี่ + MENU_ACTION (src/constants/permission.constant.ts)
--
-- กติกา (MenuPermissionGuard)
--   VIEW   ดู (มี action ใดก็ถือว่าดูได้)
--   CREATE เพิ่ม และแก้/ลบได้เฉพาะของที่ตัวเองสร้าง
--   EDIT   แก้ของทุกคนที่เห็น และลบได้เฉพาะของที่ตัวเองสร้าง
--   DELETE ลบของทุกคนที่เห็น
--   MANAGE ทุก action
-- ---------------------------------------------------------------------------

INSERT INTO menu_actions (action_code, description, created_by)
SELECT v.code, v.description, 'menu-actions.sql'
FROM (VALUES
  ('VIEW',   'ดูข้อมูล'),
  ('CREATE', 'เพิ่มข้อมูล'),
  ('EDIT',   'แก้ไขข้อมูล'),
  ('DELETE', 'ลบข้อมูล'),
  ('MANAGE', 'จัดการทั้งหมด')
) AS v(code, description)
WHERE NOT EXISTS (
  SELECT 1 FROM menu_actions ma
  WHERE upper(ma.action_code) = v.code AND ma.is_active
);

-- เลิกใช้ EXPORT / PUBLISH (ส่งออกใช้ VIEW, เผยแพร่ใช้ EDIT)
UPDATE group_permission_details gd
SET is_active = false, updated_by = 'menu-actions.sql', updated_at = now()
FROM menu_actions ma
WHERE ma.id = gd.menu_action_id
  AND upper(ma.action_code) IN ('EXPORT', 'PUBLISH')
  AND gd.is_active;

UPDATE menu_actions
SET is_active = false, updated_by = 'menu-actions.sql', updated_at = now()
WHERE upper(action_code) IN ('EXPORT', 'PUBLISH') AND is_active;
