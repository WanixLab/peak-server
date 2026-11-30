-- Evaluation series: groups evaluation assignments that are rounds of the
-- same evaluation in one course (e.g. team evaluation, rounds 1-4).
-- Safe to re-run. Apply with: npm run db:sql:evaluation-series
--
-- Tables, columns, FKs and indexes come from prisma/schema.prisma (db push).
-- This file adds what Prisma cannot express: CHECK constraints and functions.

-- ---------------------------------------------------------------------------
-- CHECK constraints
-- ---------------------------------------------------------------------------

ALTER TABLE evaluation_series
  DROP CONSTRAINT IF EXISTS ck_evaluation_series_score_method,
  DROP CONSTRAINT IF EXISTS ck_evaluation_series_total_rounds;
ALTER TABLE evaluation_series
  ADD CONSTRAINT ck_evaluation_series_score_method
    CHECK (score_method IN ('SUM', 'AVERAGE', 'WEIGHTED_SUM', 'WEIGHTED')),
  ADD CONSTRAINT ck_evaluation_series_total_rounds
    CHECK (total_rounds IS NULL OR total_rounds >= 1);

ALTER TABLE evaluation_assignments
  DROP CONSTRAINT IF EXISTS ck_evaluation_assignments_series_round,
  DROP CONSTRAINT IF EXISTS ck_evaluation_assignments_round_no,
  DROP CONSTRAINT IF EXISTS ck_evaluation_assignments_weight;
ALTER TABLE evaluation_assignments
  -- series_id and round_no are set together or not at all
  ADD CONSTRAINT ck_evaluation_assignments_series_round
    CHECK ((series_id IS NULL) = (round_no IS NULL)),
  ADD CONSTRAINT ck_evaluation_assignments_round_no
    CHECK (round_no IS NULL OR round_no >= 1),
  ADD CONSTRAINT ck_evaluation_assignments_weight
    CHECK (weight IS NULL OR weight >= 0);

-- ---------------------------------------------------------------------------
-- Drop old signatures so return types / parameter names can change.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS get_evaluation_series_list(uuid, uuid, text, int, int);
DROP FUNCTION IF EXISTS get_evaluation_series_scores(uuid, uuid);

-- ---------------------------------------------------------------------------
-- get_evaluation_series_list: active series with course, semester, status
-- and round counts. total_count is repeated on every row for paging.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_evaluation_series_list(
  filter_course_id   uuid DEFAULT NULL,
  filter_semester_id uuid DEFAULT NULL,
  search_keyword     text DEFAULT NULL,
  page_index         int  DEFAULT 0,
  page_size          int  DEFAULT 25
)
RETURNS TABLE (
  id              uuid,
  code            varchar,
  name            varchar,
  description     text,
  total_rounds    int,
  score_method    varchar,
  course_id       uuid,
  course_code     varchar,
  course_name     varchar,
  semester_id     uuid,
  semester_name   varchar,
  status_id       uuid,
  status_code     varchar,
  status_name     varchar,
  round_count     bigint,
  latest_round_no int,
  created_by      varchar,
  created_at      timestamp,
  updated_by      varchar,
  updated_at      timestamp,
  total_count     bigint
)
LANGUAGE sql STABLE AS $$
  SELECT
    es.id,
    es.code,
    es.name,
    es.description,
    es.total_rounds,
    es.score_method,
    es.course_id,
    c.course_code,
    c.name  AS course_name,
    es.semester_id,
    sm.name AS semester_name,
    es.status_id,
    s.code  AS status_code,
    s.name  AS status_name,
    coalesce(r.round_count, 0) AS round_count,
    r.latest_round_no,
    es.created_by,
    es.created_at,
    es.updated_by,
    es.updated_at,
    count(*) OVER () AS total_count
  FROM evaluation_series es
  JOIN courses c   ON c.id = es.course_id
  JOIN statuses s  ON s.id = es.status_id
  LEFT JOIN semesters sm ON sm.id = es.semester_id
  LEFT JOIN LATERAL (
    SELECT count(*) AS round_count, max(a.round_no) AS latest_round_no
    FROM evaluation_assignments a
    WHERE a.series_id = es.id AND a.is_active
  ) r ON true
  WHERE es.is_active
    AND (filter_course_id IS NULL OR es.course_id = filter_course_id)
    AND (filter_semester_id IS NULL OR es.semester_id = filter_semester_id)
    AND (
      search_keyword IS NULL OR btrim(search_keyword) = ''
      OR es.code        ILIKE '%' || btrim(search_keyword) || '%'
      OR es.name        ILIKE '%' || btrim(search_keyword) || '%'
      OR c.course_code  ILIKE '%' || btrim(search_keyword) || '%'
      OR c.name         ILIKE '%' || btrim(search_keyword) || '%'
    )
  ORDER BY es.created_at DESC, es.id
  OFFSET greatest(page_index, 0) * greatest(page_size, 1)
  LIMIT greatest(page_size, 1);
$$;

-- ---------------------------------------------------------------------------
-- get_evaluation_series_scores: one row per target x round of a series.
--
-- * Target = a student or a group (assignment_targets), matched across rounds
--   by target_type + student_id / group_id.
-- * Every target that appears in any round gets a row for every round;
--   rounds with no evaluation_results yet have NULL scores.
-- * Round percent = evaluation_results.score_percent, or final/max * 100.
--   Percent is used for AVERAGE / WEIGHTED so rounds with different max
--   scores are comparable.
-- * Totals (repeated on every row of the same target), over graded rounds:
--     SUM      total_score = sum(final_score), total_percent = sum / sum(max)
--     AVERAGE  total_percent = avg(round percent)
--     WEIGHTED total_percent = sum(percent * w) / sum(w), w = coalesce(weight, 1)
-- * filter_target_id matches students.id or groups.id.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_evaluation_series_scores(
  p_series_id      uuid,
  filter_target_id uuid DEFAULT NULL
)
RETURNS TABLE (
  target_type       varchar,
  target_id         uuid,
  target_code       varchar,
  target_name       varchar,
  round_no          int,
  assignment_id     uuid,
  assignment_title  varchar,
  weight            numeric,
  score             numeric,
  max_score         numeric,
  score_percent     numeric,
  is_passed         boolean,
  calculated_at     timestamp,
  score_method      varchar,
  total_rounds      int,
  graded_rounds     bigint,
  total_score       numeric,
  total_max_score   numeric,
  total_percent     numeric
)
LANGUAGE sql STABLE AS $$
  WITH series AS (
    SELECT es.id, es.score_method, es.total_rounds
    FROM evaluation_series es
    WHERE es.id = p_series_id AND es.is_active
  ),
  rounds AS (
    SELECT a.id, a.round_no, a.title, a.weight
    FROM evaluation_assignments a
    JOIN series ON series.id = a.series_id
    WHERE a.is_active
  ),
  targets AS (
    SELECT DISTINCT
      t.target_type,
      coalesce(t.student_id, t.user_id, t.group_id) AS target_id
    FROM assignment_targets t
    JOIN rounds r ON r.id = t.assignment_id
    WHERE t.is_active
      AND (filter_target_id IS NULL
           OR coalesce(t.student_id, t.user_id, t.group_id) = filter_target_id)
  ),
  cells AS (
    SELECT
      tg.target_type,
      tg.target_id,
      r.round_no,
      r.id     AS assignment_id,
      r.title  AS assignment_title,
      r.weight,
      er.final_score AS score,
      er.max_score,
      coalesce(
        er.score_percent,
        CASE WHEN er.max_score > 0
             THEN round(er.final_score / er.max_score * 100, 2) END
      ) AS score_percent,
      er.is_passed,
      er.calculated_at
    FROM targets tg
    CROSS JOIN rounds r
    LEFT JOIN assignment_targets t
      ON t.assignment_id = r.id
     AND t.is_active
     AND t.target_type = tg.target_type
     AND coalesce(t.student_id, t.user_id, t.group_id) = tg.target_id
    LEFT JOIN evaluation_results er
      ON er.assignment_id = r.id
     AND er.assignment_target_id = t.id
     AND er.is_active
  ),
  totals AS (
    SELECT
      c.target_type,
      c.target_id,
      count(c.score_percent) AS graded_rounds,
      sum(c.score)          FILTER (WHERE c.score_percent IS NOT NULL) AS sum_score,
      sum(c.max_score)      FILTER (WHERE c.score_percent IS NOT NULL) AS sum_max,
      -- WEIGHTED_SUM: คะแนนแต่ละครั้งคูณน้ำหนักแล้วรวม (เหมือน weighted_sum ของเกณฑ์)
      sum(c.score * coalesce(c.weight, 1))
        FILTER (WHERE c.score_percent IS NOT NULL) AS wsum_score,
      sum(c.max_score * coalesce(c.weight, 1))
        FILTER (WHERE c.score_percent IS NOT NULL) AS wsum_max,
      avg(c.score_percent)  AS avg_percent,
      sum(c.score_percent * coalesce(c.weight, 1))
        / nullif(sum(coalesce(c.weight, 1)) FILTER (WHERE c.score_percent IS NOT NULL), 0)
        AS weighted_percent
    FROM cells c
    GROUP BY c.target_type, c.target_id
  )
  SELECT
    c.target_type,
    c.target_id,
    coalesce(st.student_code, u.username)::varchar AS target_code,
    coalesce(st.name, u.name, g.name)::varchar     AS target_name,
    c.round_no,
    c.assignment_id,
    c.assignment_title,
    c.weight,
    c.score,
    c.max_score,
    c.score_percent,
    c.is_passed,
    c.calculated_at,
    series.score_method,
    coalesce(series.total_rounds, (SELECT count(*) FROM rounds)::int) AS total_rounds,
    tt.graded_rounds,
    CASE WHEN series.score_method = 'WEIGHTED_SUM' THEN tt.wsum_score ELSE tt.sum_score END AS total_score,
    CASE WHEN series.score_method = 'WEIGHTED_SUM' THEN tt.wsum_max   ELSE tt.sum_max   END AS total_max_score,
    round(
      CASE series.score_method
        WHEN 'SUM'     THEN CASE WHEN tt.sum_max > 0
                                 THEN tt.sum_score / tt.sum_max * 100 END
        WHEN 'AVERAGE' THEN tt.avg_percent
        WHEN 'WEIGHTED_SUM' THEN CASE WHEN tt.wsum_max > 0
                                      THEN tt.wsum_score / tt.wsum_max * 100 END
        ELSE tt.weighted_percent
      END, 2) AS total_percent
  FROM cells c
  CROSS JOIN series
  JOIN totals tt
    ON tt.target_type = c.target_type AND tt.target_id = c.target_id
  LEFT JOIN students st ON c.target_type = 'student' AND st.id = c.target_id
  LEFT JOIN groups g    ON c.target_type = 'group'   AND g.id = c.target_id
  LEFT JOIN users u     ON c.target_type = 'user'    AND u.id = c.target_id
  ORDER BY target_name, c.target_id, c.round_no;
$$;
