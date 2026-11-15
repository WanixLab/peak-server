-- ---------------------------------------------------------------------------
-- action ของเมนู (menu_actions) — รันซ้ำได้
-- ทุกเมนูมีแค่ 2 action (MenuPermissionGuard)
--   VIEW   ดูข้อมูล
--   MANAGE จัดการทั้งหมด (เพิ่ม แก้ไข ลบ ฯลฯ) และดูได้
-- SYSTEM_MANAGER ทำได้ทุกอย่างโดยไม่ต้องมีกลุ่มสิทธิ์
-- ---------------------------------------------------------------------------

INSERT INTO menu_actions (action_code, description, created_by)
SELECT v.code, v.description, 'menu-actions.sql'
FROM (VALUES
  ('VIEW',   'ดูข้อมูล'),
  ('MANAGE', 'จัดการทั้งหมด')
) AS v(code, description)
WHERE NOT EXISTS (
  SELECT 1 FROM menu_actions ma
  WHERE upper(ma.action_code) = v.code AND ma.is_active
);

-- สิทธิ์ CREATE / EDIT / DELETE เดิม → MANAGE ของเมนูเดียวกัน
INSERT INTO group_permission_details
  (group_permission_id, menu_id, menu_action_id, created_by)
SELECT DISTINCT gd.group_permission_id, gd.menu_id, m.id, 'menu-actions.sql'
FROM group_permission_details gd
JOIN menu_actions old ON old.id = gd.menu_action_id
CROSS JOIN LATERAL (
  SELECT id FROM menu_actions
  WHERE upper(action_code) = 'MANAGE' AND is_active
  LIMIT 1
) m
WHERE gd.is_active
  AND upper(old.action_code) IN ('CREATE', 'EDIT', 'DELETE', 'EXPORT', 'PUBLISH')
  AND NOT EXISTS (
    SELECT 1 FROM group_permission_details x
    WHERE x.group_permission_id = gd.group_permission_id
      AND x.menu_id = gd.menu_id
      AND x.menu_action_id = m.id
      AND x.is_active
  );

-- เลิกใช้ action อื่นนอกจาก VIEW / MANAGE
UPDATE group_permission_details gd
SET is_active = false, updated_by = 'menu-actions.sql', updated_at = now()
FROM menu_actions ma
WHERE ma.id = gd.menu_action_id
  AND upper(ma.action_code) NOT IN ('VIEW', 'MANAGE')
  AND gd.is_active;

UPDATE menu_actions
SET is_active = false, updated_by = 'menu-actions.sql', updated_at = now()
WHERE upper(action_code) NOT IN ('VIEW', 'MANAGE') AND is_active;
