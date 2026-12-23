-- ---------------------------------------------------------------------------
-- เมนู Application log และ Request log — รันซ้ำได้
-- ข้อมูล log อยู่ในไฟล์ฝั่ง server ไม่มีตาราง
-- ยังไม่ให้สิทธิ์กลุ่มใด เปิดได้ที่หน้ากลุ่มสิทธิ์
-- ---------------------------------------------------------------------------

INSERT INTO menus (parent_id, name, path, icon, sort_order, created_by)
SELECT p.id, v.name, v.path, v.icon, v.sort_order, 'SYSTEM'
FROM (VALUES
  ('บันทึกการทำงานของระบบ', '/activity-logs/application-log', 'Terminal', 2.00),
  ('บันทึกการเรียกใช้ API', '/activity-logs/request-log', 'Http', 3.00)
) AS v (name, path, icon, sort_order)
JOIN menus p ON p.path = '/activity-logs' AND p.is_active
WHERE NOT EXISTS (SELECT 1 FROM menus m WHERE m.path = v.path AND m.is_active);
