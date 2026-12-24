-- Master data: the base rows the system needs to run.
-- Safe to re-run: each row is inserted only when it does not exist yet
-- (matched by code / path), existing rows are left untouched.
-- Apply with: npm run db:sql:master-data   (or npm run db:setup for everything)

BEGIN;

-- ---------------------------------------------------------------------------
-- statuses
-- ---------------------------------------------------------------------------

INSERT INTO statuses (code, name, description, created_by)
SELECT v.code, v.name, v.description, 'SYSTEM'
FROM (VALUES
  ('ACTIVE', 'ใช้งานอยู่', 'สถานะปกติ ใช้งานได้'),
  ('APPROVED', 'อนุมัติแล้ว', 'ผ่านการอนุมัติ'),
  ('ARCHIVED', 'เก็บถาวร', 'ปิดรอบ/เก็บเข้าคลัง ไม่แสดงในรายการหลัก'),
  ('DRAFT', 'ฉบับร่าง', 'ยังไม่เผยแพร่/ยังไม่ submit'),
  ('INACTIVE', 'ปิดใช้งาน', 'ถูกปิดใช้งาน ไม่สามารถใช้งานได้'),
  ('IN_PROGRESS', 'กำลังดำเนินการ', 'เริ่มดำเนินการแล้วแต่ยังไม่เสร็จ'),
  ('LOCKED', 'ถูกล็อก', 'ถูกล็อกจาก login ผิดเกินจำนวนที่กำหนด'),
  ('PENDING', 'รอดำเนินการ', 'ยังไม่เริ่มดำเนินการ'),
  ('PUBLISHED', 'เผยแพร่แล้ว', 'เผยแพร่ให้ใช้งานจริงแล้ว'),
  ('REJECTED', 'ถูกปฏิเสธ', 'ไม่ผ่านการอนุมัติ'),
  ('SUBMITTED', 'ส่งแล้ว', 'ส่งงาน/บันทึกผลเรียบร้อยแล้ว'),
  ('SUSPENDED', 'ถูกระงับ', 'ระงับการใช้งานชั่วคราว (เช่น บัญชีผู้ใช้)')
) AS v(code, name, description)
WHERE NOT EXISTS (SELECT 1 FROM statuses s WHERE s.code = v.code AND s.is_active);

-- ---------------------------------------------------------------------------
-- user_types
-- ---------------------------------------------------------------------------

INSERT INTO user_types (status_id, code, name, description, created_by)
SELECT s.id, v.code, v.name, v.description, 'SYSTEM'
FROM (VALUES
  ('ADMIN', 'ผู้ดูแลระบบ', 'บัญชีผู้ดูแลระบบ สิทธิ์สูงสุด', 'ACTIVE'),
  ('ADVISOR', 'ที่ปรึกษากลุ่ม', 'บทบาทใน group_members: อาจารย์ที่ปรึกษาของกลุ่ม', 'ACTIVE'),
  ('LEADER', 'หัวหน้ากลุ่ม', 'บทบาทใน group_members: หัวหน้ากลุ่มนักศึกษา', 'ACTIVE'),
  ('MEMBER', 'สมาชิกกลุ่ม', 'บทบาทใน group_members: สมาชิกทั่วไปของกลุ่ม', 'ACTIVE'),
  ('STAFF', 'เจ้าหน้าที่', 'บัญชีเจ้าหน้าที่ ดูแลข้อมูล/รายงาน', 'ACTIVE'),
  ('STUDENT', 'นักศึกษา', 'บัญชีนักศึกษา ผูกกับตาราง students แบบ 1:1', 'ACTIVE'),
  ('TEACHER', 'อาจารย์', 'บัญชีอาจารย์ ใช้เป็นผู้ประเมิน (assignment_evaluators)', 'ACTIVE'),
  ('SYSTEM_MANAGER', 'ผู้จัดการระบบ', 'ผู้รับผิดชอบดูแลการตั้งค่า อัปเดต และจัดการการทำงานของระบบ', 'ACTIVE')
) AS v(code, name, description, status_code)
JOIN statuses s ON s.code = v.status_code AND s.is_active
WHERE NOT EXISTS (SELECT 1 FROM user_types t WHERE t.code = v.code AND t.is_active);

-- ---------------------------------------------------------------------------
-- menu_actions
-- ---------------------------------------------------------------------------

INSERT INTO menu_actions (action_code, description, created_by)
SELECT v.action_code, v.description, 'SYSTEM'
FROM (VALUES
  ('MANAGE', 'สามารถจัดการข้อมูลได้'),
  ('VIEW', 'สามารถดูข้อมูลได้อย่างเดียว')
) AS v(action_code, description)
WHERE NOT EXISTS (SELECT 1 FROM menu_actions a WHERE a.action_code = v.action_code AND a.is_active);

-- ---------------------------------------------------------------------------
-- menus (top level first, then children; parent matched by path)
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE seed_menus (name text, path text, icon text, sort_order numeric, parent_path text) ON COMMIT DROP;
INSERT INTO seed_menus VALUES
  ('หน้าหลัก', '/home', 'Home', 1.00, NULL),
  ('แดชบอร์ด', '/dashboard', 'Dashboard', 2.00, NULL),
  ('การประเมิน', '/evaluation', 'Assignment', 3.00, NULL),
  ('คะแนน', '/score', 'Assessment', 4.00, NULL),
  ('จัดการแบบฟอร์ม', '/form-management', 'DynamicForm', 5.00, NULL),
  ('ข้อมูลการศึกษา', '/academic-data', 'School', 6.00, NULL),
  ('การจัดการสิทธิ์', '/permission-management', 'AdminPanelSettings', 7.00, NULL),
  ('การตั้งค่าระบบ', '/settings', 'Settings', 8.00, NULL),
  ('ประวัติการใช้งาน', '/activity-logs', 'History', 9.00, NULL),
  ('โครงสร้างองค์กร', '/academic-data/organization', 'AccountTree', 1.00, '/academic-data'),
  ('บันทึกการตรวจสอบ', '/activity-logs/audit-log', 'FactCheck', 1.00, '/activity-logs'),
  ('บันทึกการทำงานของระบบ', '/activity-logs/application-log', 'Terminal', 2.00, '/activity-logs'),
  ('บันทึกการเรียกใช้ API', '/activity-logs/request-log', 'Http', 3.00, '/activity-logs'),
  ('การประเมินของฉัน', '/evaluation/my-evaluations', 'FactCheck', 1.00, '/evaluation'),
  ('รายการแบบฟอร์ม', '/form-management/forms', 'Description', 1.00, '/form-management'),
  ('ผู้ใช้งาน', '/permission-management/user', 'People', 1.00, '/permission-management'),
  ('คะแนนของฉัน', '/score/my-scores', 'Assessment', 1.00, '/score'),
  ('ปีการศึกษา / ภาคการศึกษา', '/academic-data/academic-period', 'CalendarMonth', 2.00, '/academic-data'),
  ('มอบหมายการประเมิน', '/evaluation/assignment', 'AssignmentInd', 2.00, '/evaluation'),
  ('กลุ่มสิทธิ์', '/permission-management/group-permission', 'Groups', 2.00, '/permission-management'),
  ('ดูผลคะแนน', '/score/view-scores', 'Dashboard', 2.00, '/score'),
  ('ตั้งค่าการแจ้งเตือน', '/settings/notification-settings', 'NotificationsActive', 2.00, '/settings'),
  ('ความยินยอม (PDPA)', '/settings/consent', 'VerifiedUser', 3.00, '/settings'),
  ('ศูนย์ช่วยเหลือ', '/settings/support', 'SupportAgent', 4.00, '/settings'),
  ('รายวิชา', '/academic-data/courses', 'MenuBook', 3.00, '/academic-data'),
  ('ประวัติการประเมิน', '/evaluation/history', 'History', 3.00, '/evaluation'),
  ('คลังแม่แบบ', '/form-management/templates', 'LibraryBooks', 2.00, '/form-management'),
  ('นักศึกษา', '/academic-data/students', 'School', 4.00, '/academic-data'),
  ('Rubric และคะแนน', '/form-management/rubric', 'Rule', 3.00, '/form-management'),
  ('กลุ่ม / ทีม', '/academic-data/groups', 'Groups', 5.00, '/academic-data');

INSERT INTO menus (parent_id, name, path, icon, sort_order, created_by)
SELECT NULL, v.name, v.path, v.icon, v.sort_order, 'SYSTEM'
FROM seed_menus v
WHERE v.parent_path IS NULL
  AND NOT EXISTS (SELECT 1 FROM menus m WHERE m.path = v.path AND m.is_active);

INSERT INTO menus (parent_id, name, path, icon, sort_order, created_by)
SELECT p.id, v.name, v.path, v.icon, v.sort_order, 'SYSTEM'
FROM seed_menus v
JOIN menus p ON p.path = v.parent_path AND p.is_active
WHERE v.parent_path IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM menus m WHERE m.path = v.path AND m.is_active);

-- Form management follows the setup flow: list -> templates -> rubric.
-- Forms are created from the list page (template or blank), so the builder
-- has no menu of its own; its pages resolve permission against the forms menu.
-- Renames / reorders existing rows too, so re-running brings older databases up to date.
UPDATE menus SET is_active = false, updated_by = 'SYSTEM', updated_at = now()
WHERE path = '/form-management/builder' AND is_active;

-- Retired menus: team evaluation and report export (scores are exported from view-scores).
-- Their group permissions go too, so no group keeps pointing at an inactive menu.
UPDATE group_permission_details gd
SET is_active = false, updated_by = 'SYSTEM', updated_at = now()
FROM menus m
WHERE m.id = gd.menu_id AND gd.is_active
  AND m.path IN ('/evaluation/team', '/score/export');

UPDATE menus SET is_active = false, updated_by = 'SYSTEM', updated_at = now()
WHERE path IN ('/evaluation/team', '/score/export') AND is_active;

UPDATE menus m
SET name = v.name, sort_order = v.sort_order, updated_by = 'SYSTEM', updated_at = now()
FROM seed_menus v
WHERE m.path = v.path AND m.is_active
  AND v.path LIKE '/form-management/%'
  AND (m.name IS DISTINCT FROM v.name OR m.sort_order IS DISTINCT FROM v.sort_order);

-- ---------------------------------------------------------------------------
-- First admin user: admin / P@ssw0rd!  (must change password on first login)
-- ---------------------------------------------------------------------------

INSERT INTO users (status_id, user_type_id, username, name, email, password, must_change_password, created_by)
SELECT s.id, t.id, 'admin', 'Admin', 'admin@wanix.com',
       '$2b$10$bQ5OQGYK9.l2FmTgGgVB2efLKz387MvMlKn5Dw0.Efi1M50scMfA.', true, 'SYSTEM'
FROM statuses s
JOIN user_types t ON t.code = 'ADMIN' AND t.is_active
WHERE s.code = 'ACTIVE' AND s.is_active
  AND NOT EXISTS (SELECT 1 FROM users x WHERE x.username = 'admin' AND x.is_active);

COMMIT;
