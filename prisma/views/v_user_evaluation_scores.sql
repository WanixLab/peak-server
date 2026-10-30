-- v_user_evaluation_scores
-- ใครโดนประเมินอะไรบ้าง และได้คะแนนอะไรบ้าง
--
-- 1 แถว = ผู้ถูกประเมิน 1 คน x ผู้ประเมิน 1 คน x รายการคะแนน 1 รายการ
--   * target แบบ group จะกระจายเป็นสมาชิกทุกคนในกลุ่ม (ของรายวิชาเดียวกับ assignment)
--   * ถ้ายังไม่ได้เริ่มประเมิน / ยังไม่มีคะแนนรายข้อ คอลัมน์คะแนนจะเป็น NULL (ยังได้ 1 แถว)
--   * final_* มาจาก evaluation_results (คะแนนรวมจากผู้ประเมินทุกคน) จะซ้ำกันทุกแถวของ target เดียวกัน
CREATE OR REPLACE VIEW v_user_evaluation_scores AS
WITH target_users AS (
    -- target แบบนักศึกษารายคน
    SELECT t.id AS assignment_target_id, t.target_type, st.user_id,
           NULL::uuid AS group_id, NULL::varchar AS group_name
      FROM assignment_targets t
      JOIN students st ON st.id = t.student_id
     WHERE t.is_active AND t.student_id IS NOT NULL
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
)
SELECT
    -- ผู้ถูกประเมิน
    tu.user_id                AS target_user_id,
    tu_user.username          AS target_username,
    tu_user.name              AS target_name,
    tu_st.student_code        AS target_student_code,
    tu.target_type,
    tu.group_id               AS target_group_id,
    tu.group_name             AS target_group_name,

    -- การประเมิน
    a.id                      AS assignment_id,
    a.title                   AS assignment_title,
    a.evaluation_type,
    c.course_code,
    c.name                    AS course_name,
    f.name                    AS form_name,
    fv.version_no             AS form_version_no,
    a.start_at,
    a.due_at,

    -- ผู้ประเมิน
    ev_user.id                AS evaluator_user_id,
    ev_user.username          AS evaluator_username,
    ev_user.name              AS evaluator_name,
    a.is_anonymous,

    -- สถานะ / คะแนนรวมของผู้ประเมินคนนี้
    task.id                   AS evaluation_task_id,
    task_status.code          AS task_status_code,
    r.id                      AS evaluation_response_id,
    r.attempt_no,
    r.submitted_at,
    r.total_score             AS response_total_score,
    r.max_score               AS response_max_score,
    r.score_percent           AS response_score_percent,
    r.is_passed               AS response_is_passed,

    -- คะแนนรายข้อ / ราย criteria
    rs.id                     AS score_id,
    rs.field_id               AS score_field_id,
    ff.label                  AS score_field_label,
    rs.rubric_criteria_id     AS score_criteria_id,
    rc.label                  AS score_criteria_label,
    rl.label                  AS score_level_label,
    rs.raw_score,
    rs.max_score              AS item_max_score,
    rs.weight,
    rs.weighted_score,

    -- คะแนนสรุปของ target (รวมทุกผู้ประเมิน)
    er.final_score,
    er.max_score              AS final_max_score,
    er.score_percent          AS final_score_percent,
    er.is_passed              AS final_is_passed,
    er.evaluator_count        AS final_evaluator_count,
    er.calculated_at          AS final_calculated_at
FROM target_users tu
JOIN users tu_user                 ON tu_user.id = tu.user_id
LEFT JOIN students tu_st           ON tu_st.user_id = tu.user_id AND tu_st.is_active
JOIN assignment_matches m          ON m.assignment_target_id = tu.assignment_target_id AND m.is_active
JOIN evaluation_assignments a      ON a.id = m.assignment_id AND a.is_active
JOIN courses c                     ON c.id = a.course_id
JOIN form_versions fv              ON fv.id = a.form_version_id
JOIN forms f                       ON f.id = fv.form_id
JOIN assignment_evaluators ae      ON ae.id = m.assignment_evaluator_id AND ae.is_active
JOIN users ev_user                 ON ev_user.id = ae.user_id
LEFT JOIN evaluation_tasks task    ON task.assignment_match_id = m.id AND task.is_active
LEFT JOIN statuses task_status     ON task_status.id = task.status_id
LEFT JOIN evaluation_responses r   ON r.evaluation_task_id = task.id AND r.is_active
LEFT JOIN evaluation_response_scores rs ON rs.evaluation_response_id = r.id AND rs.is_active
LEFT JOIN form_fields ff           ON ff.id = rs.field_id
LEFT JOIN rubric_criteria rc       ON rc.id = rs.rubric_criteria_id
LEFT JOIN rubric_levels rl         ON rl.id = rs.rubric_level_id
LEFT JOIN evaluation_results er    ON er.assignment_target_id = tu.assignment_target_id
                                  AND er.assignment_id = a.id
                                  AND er.is_active;
