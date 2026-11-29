-- ผู้ถูกประเมินเป็นผู้ใช้ในรายวิชาที่ไม่ใช่นักศึกษาได้ (target_type = 'user')
-- รันซ้ำได้: npm run db:sql:assignment-target-user
ALTER TABLE assignment_targets ADD COLUMN IF NOT EXISTS user_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'assignment_targets_user_id_fkey') THEN
    ALTER TABLE assignment_targets
      ADD CONSTRAINT assignment_targets_user_id_fkey
      FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE NO ACTION ON UPDATE NO ACTION;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_assignment_targets_user_id ON assignment_targets (user_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_assignment_targets_assignment_user
  ON assignment_targets (assignment_id, user_id)
  WHERE is_active = true AND user_id IS NOT NULL;
