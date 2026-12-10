-- Rubrics no longer have a draft state: the form version's draft state guards edits.
-- Turn every draft rubric into an active (ready to use) one.
UPDATE rubrics
SET status_id = (SELECT id FROM statuses WHERE code = 'ACTIVE' AND is_active = true LIMIT 1),
    updated_by = 'system',
    updated_at = now()
WHERE is_active = true
  AND status_id IN (SELECT id FROM statuses WHERE code = 'DRAFT');
