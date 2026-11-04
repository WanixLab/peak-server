-- เพิ่มผลลัพธ์ 3 ระดับให้ audit_logs (SUCCESS / WARNING / FAILED)
-- รันซ้ำได้ (idempotent)
ALTER TABLE audit_logs
  ADD COLUMN IF NOT EXISTS result VARCHAR(20) NOT NULL DEFAULT 'SUCCESS';

CREATE INDEX IF NOT EXISTS idx_audit_logs_result ON audit_logs (result);

-- log เก่าที่ล้มเหลว: error จากฝั่งผู้ใช้ (4xx) → WARNING ที่เหลือ → FAILED
UPDATE audit_logs
SET result = CASE
  WHEN description ~* '(not found|already exists|duplicate|invalid|required|must|cannot|not allowed|forbidden|unauthorized|conflict|ไม่พบ|ซ้ำ|ไม่ถูกต้อง|ไม่มีสิทธิ์)'
    THEN 'WARNING'
  ELSE 'FAILED'
END
WHERE status = false AND result = 'SUCCESS';
