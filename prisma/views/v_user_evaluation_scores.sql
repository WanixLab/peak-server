-- v_user_evaluation_scores
-- ใครโดนประเมินอะไรบ้าง ผู้ประเมินตอบอะไรมาทุกข้อ และได้คะแนนเท่าไหร่
--
-- 1 แถว = ผู้ถูกประเมิน 1 คน x ผู้ประเมิน 1 คน x ข้อในฟอร์ม 1 ข้อ
--   * ข้อ = ทุก field ในฟอร์ม (active) ของ form version ที่ assignment ใช้
--           + rubric criteria ที่ไม่ได้ผูกกับ field (field_* จะเป็น NULL)
--   * target แบบ group จะกระจายเป็นสมาชิกทุกคนในกลุ่ม (ของรายวิชาเดียวกับ assignment)
--   * คำตอบ: value_text / value_number / value_boolean / value_date / value_datetime
--            และตัวเลือกที่เลือก (selected_option_labels, รองรับเลือกหลายตัว)
--   * ยังไม่ได้ประเมิน / ข้อนั้นยังไม่ตอบ -> คอลัมน์คำตอบเป็น NULL
--   * คะแนน (เฉพาะข้อที่มี criteria หรือมี form_field_scoring):
--       1) ถ้ามีแถวใน evaluation_response_scores ใช้ค่านั้นก่อน
--       2) ไม่งั้นคำนวณจากคำตอบ: ผลรวม score ของตัวเลือกที่เลือก
--          -> value_number -> value_text ที่เป็นตัวเลข
--   * คะแนนเต็ม = form_field_scoring.max_score (หรือ score สูงสุดของ rubric_levels)
--   * weighted_score = raw_score / max_score * weight  (weight ของ criteria เป็น %)
--   * final_* มาจาก evaluation_results (คะแนนรวมจากผู้ประเมินทุกคน) ซ้ำกันทุกแถวของ target เดียวกัน
DROP VIEW IF EXISTS v_user_evaluation_scores;

CREATE VIEW v_user_evaluation_scores AS
WITH target_users AS (
    -- target แบบนักศึกษารายคน
    SELECT t.id AS assignment_target_id, t.target_type, st.user_id,
           NULL::uuid AS group_id, NULL::varchar AS group_name
      FROM assignment_targets t
      JOIN students st ON st.id = t.student_id
     WHERE t.is_active AND t.student_id IS NOT NULL
    UNION ALL
    -- target แบบผู้ใช้รายคนที่ไม่ใช่นักศึกษา
    SELECT t.id, t.target_type, t.user_id,
           NULL::uuid, NULL::varchar
      FROM assignment_targets t
     WHERE t.is_active AND t.user_id IS NOT NULL
    UNION ALL
    -- target แบบกลุ่ม -> สมาชิกทุกคนในกลุ่ม
    SELECT t.id, t.target_type, gm.user_id, g.id, g.name
      FROM assignment_targets t
      JOIN evaluation_assignments a ON a.id = t.assignment_id
      JOIN groups g ON g.id = t.group_id
      JOIN group_members gm ON gm.group_id = t.group_id
                           AND gm.course_id = a.course_id
                           AND gm.is_active
     WHERE t.is_active AND t.group_id IS NOT NULL
),
criteria AS (
    SELECT rb.form_version_id,
           rb.name AS rubric_name,
           rb.formula_type,
           rb.pass_threshold,
           rc.id   AS criteria_id,
           rc.label AS criteria_label,
           rc.sort_order AS criteria_sort_order,
           rc.weight,
           rc.field_id,
           (SELECT max(rl.score) FROM rubric_levels rl
             WHERE rl.rubric_criteria_id = rc.id AND rl.is_active) AS level_max_score
      FROM rubrics rb
      JOIN rubric_criteria rc ON rc.rubric_id = rb.id AND rc.is_active
     WHERE rb.is_active
),
items AS (
    -- ทุก field ในฟอร์ม (+ criteria ถ้าผูกอยู่)
    SELECT fs.form_version_id,
           fs.id AS section_id, fs.label AS section_label, fs.sort_order AS section_sort_order,
           ff.id AS field_id, ff.field_code, ff.field_type, ff.label AS field_label,
           ff.sort_order AS field_sort_order, ff.is_required,
           cr.rubric_name, cr.formula_type, cr.pass_threshold,
           cr.criteria_id, cr.criteria_label, cr.criteria_sort_order, cr.weight,
           ffs.id IS NOT NULL OR cr.criteria_id IS NOT NULL AS is_scored,
           COALESCE(ffs.max_score, cr.level_max_score) AS max_score
      FROM form_sections fs
      JOIN form_fields ff ON ff.form_section_id = fs.id AND ff.is_active
      LEFT JOIN criteria cr ON cr.field_id = ff.id AND cr.form_version_id = fs.form_version_id
      LEFT JOIN form_field_scoring ffs ON ffs.field_id = ff.id AND ffs.is_active
     WHERE fs.is_active
    UNION ALL
    -- criteria ที่ไม่ได้ผูกกับ field
    SELECT cr.form_version_id,
           NULL, NULL, NULL,
           NULL, NULL, NULL, NULL,
           NULL, NULL,
           cr.rubric_name, cr.formula_type, cr.pass_threshold,
           cr.criteria_id, cr.criteria_label, cr.criteria_sort_order, cr.weight,
           true,
           cr.level_max_score
      FROM criteria cr
     WHERE cr.field_id IS NULL
),
pairs AS (
    -- ผู้ถูกประเมิน x ผู้ประเมิน x การประเมิน
    SELECT tu.*, m.id AS assignment_match_id, m.assignment_evaluator_id, a.*
      FROM target_users tu
      JOIN assignment_matches m     ON m.assignment_target_id = tu.assignment_target_id AND m.is_active
      JOIN evaluation_assignments a ON a.id = m.assignment_id AND a.is_active
)
SELECT
    -- ผู้ถูกประเมิน
    p.user_id                 AS target_user_id,
    tu_user.username          AS target_username,
    tu_user.name              AS target_name,
    tu_st.student_code        AS target_student_code,
    p.target_type,
    p.group_id                AS target_group_id,
    p.group_name              AS target_group_name,

    -- การประเมิน
    p.id                      AS assignment_id,
    p.title                   AS assignment_title,
    p.evaluation_type,
    c.course_code,
    c.name                    AS course_name,
    f.name                    AS form_name,
    fv.version_no             AS form_version_no,
    p.start_at,
    p.due_at,

    -- ผู้ประเมิน
    ev_user.id                AS evaluator_user_id,
    ev_user.username          AS evaluator_username,
    ev_user.name              AS evaluator_name,
    p.is_anonymous,

    -- สถานะ
    task.id                   AS evaluation_task_id,
    task_status.code          AS task_status_code,
    r.id                      AS evaluation_response_id,
    r.attempt_no,
    r.submitted_at,

    -- ข้อในฟอร์ม
    it.section_label,
    it.section_sort_order,
    it.field_id,
    it.field_code,
    it.field_type,
    it.field_label,
    it.field_sort_order,
    it.is_required,

    -- คำตอบ
    v.id                      AS response_value_id,
    v.value_text,
    v.value_number,
    v.value_boolean,
    v.value_date,
    v.value_datetime,
    sel.option_codes          AS selected_option_codes,
    sel.option_labels         AS selected_option_labels,
    sel.option_values         AS selected_option_values,

    -- criteria
    it.rubric_name,
    it.formula_type,
    it.pass_threshold,
    it.criteria_id,
    it.criteria_label,
    it.criteria_sort_order,
    rs.rubric_level_id,
    rl.label                  AS rubric_level_label,

    -- คะแนน
    sc.raw_score,
    sc.max_score,
    it.weight,
    CASE WHEN sc.max_score > 0
         THEN round(sc.raw_score / sc.max_score * 100, 2) END            AS score_percent,
    COALESCE(rs.weighted_score,
             CASE WHEN sc.max_score > 0
                  THEN round(sc.raw_score / sc.max_score * it.weight, 2) END) AS weighted_score,

    -- คะแนนสรุปของ target (รวมทุกผู้ประเมิน)
    er.final_score,
    er.max_score              AS final_max_score,
    er.score_percent          AS final_score_percent,
    er.is_passed              AS final_is_passed,
    er.evaluator_count        AS final_evaluator_count,
    er.calculated_at          AS final_calculated_at
FROM pairs p
JOIN users tu_user                 ON tu_user.id = p.user_id
LEFT JOIN students tu_st           ON tu_st.user_id = p.user_id AND tu_st.is_active
JOIN courses c                     ON c.id = p.course_id
JOIN form_versions fv              ON fv.id = p.form_version_id
JOIN forms f                       ON f.id = fv.form_id
JOIN assignment_evaluators ae      ON ae.id = p.assignment_evaluator_id AND ae.is_active
JOIN users ev_user                 ON ev_user.id = ae.user_id
LEFT JOIN evaluation_tasks task    ON task.assignment_match_id = p.assignment_match_id AND task.is_active
LEFT JOIN statuses task_status     ON task_status.id = task.status_id
LEFT JOIN evaluation_responses r   ON r.evaluation_task_id = task.id AND r.is_active
LEFT JOIN items it                 ON it.form_version_id = p.form_version_id
LEFT JOIN evaluation_response_values v
                                   ON v.evaluation_response_id = r.id
                                  AND v.field_id = it.field_id
                                  AND v.is_active
-- ตัวเลือกที่เลือก (หลายตัวมาจาก evaluation_response_options, ตัวเดียวอาจอยู่ที่ v.option_id)
LEFT JOIN LATERAL (
    SELECT string_agg(o.option_code, ', ' ORDER BY o.sort_order) AS option_codes,
           string_agg(o.label,       ', ' ORDER BY o.sort_order) AS option_labels,
           string_agg(o.value,       ', ' ORDER BY o.sort_order) AS option_values,
           sum(o.score)                                          AS option_score
      FROM form_field_options o
     WHERE o.id IN (SELECT ro.option_id FROM evaluation_response_options ro
                     WHERE ro.response_value_id = v.id AND ro.is_active)
        OR o.id = v.option_id
) sel ON v.id IS NOT NULL
LEFT JOIN evaluation_response_scores rs
                                   ON rs.evaluation_response_id = r.id
                                  AND rs.rubric_criteria_id = it.criteria_id
                                  AND rs.is_active
LEFT JOIN rubric_levels rl         ON rl.id = rs.rubric_level_id
LEFT JOIN LATERAL (
    SELECT CASE WHEN it.is_scored THEN
               COALESCE(
                   rs.raw_score,
                   sel.option_score,
                   v.value_number,
                   CASE WHEN btrim(v.value_text) ~ '^-?[0-9]+(\.[0-9]+)?$'
                        THEN btrim(v.value_text)::numeric END
               )::numeric(10, 2)
           END                                                   AS raw_score,
           CASE WHEN it.is_scored THEN COALESCE(rs.max_score, it.max_score) END AS max_score
) sc ON true
LEFT JOIN evaluation_results er    ON er.assignment_target_id = p.assignment_target_id
                                  AND er.assignment_id = p.id
                                  AND er.is_active;
