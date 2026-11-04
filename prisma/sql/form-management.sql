-- Form management: views and stored functions for list queries.
-- Safe to re-run. Apply with: npm run db:sql:form-management
--
-- Every get_* function returns a table. Nested child lists (tags, versions)
-- come back as jsonb columns; the service builds the API shape.

-- ---------------------------------------------------------------------------
-- rubrics.scoring_mode: FIELD = score from the answer of the mapped field,
-- LEVEL = evaluator picks a rubric level. The column comes from db push; this
-- adds the CHECK and backfills rubrics created before the column existed
-- (a rubric whose criteria map fields is FIELD). Re-running is a no-op.
-- ---------------------------------------------------------------------------

ALTER TABLE rubrics DROP CONSTRAINT IF EXISTS ck_rubrics_scoring_mode;
ALTER TABLE rubrics
  ADD CONSTRAINT ck_rubrics_scoring_mode CHECK (scoring_mode IN ('FIELD', 'LEVEL'));

UPDATE rubrics r
SET scoring_mode = 'FIELD'
WHERE r.scoring_mode <> 'FIELD'
  AND EXISTS (
    SELECT 1 FROM rubric_criteria rc
    WHERE rc.rubric_id = r.id AND rc.is_active AND rc.field_id IS NOT NULL
  );

-- ---------------------------------------------------------------------------
-- VIEW v_forms: one row per active form, with lookups and version flags.
-- Handy for ad-hoc browsing, and used by get_form_list / get_form_summary.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_forms AS
SELECT
  f.id,
  f.code,
  f.name,
  f.description,
  f.is_template,
  f.is_private,
  f.created_by,
  f.created_at,
  f.updated_by,
  f.updated_at,
  f.status_id,
  s.code  AS status_code,
  s.name  AS status_name,
  f.department_id,
  d.code  AS department_code,
  d.name  AS department_name,
  f.form_category_id,
  c.name  AS category_name,
  coalesce(t.tag_names, '')            AS tag_names,
  coalesce(v.version_count, 0)         AS version_count,
  v.latest_version_no,
  coalesce(v.has_active_version, false) AS has_active_version,
  coalesce(v.has_draft_version, false)  AS has_draft_version
FROM forms f
JOIN statuses s ON s.id = f.status_id AND s.is_active
LEFT JOIN departments d ON d.id = f.department_id
LEFT JOIN form_categories c ON c.id = f.form_category_id
LEFT JOIN LATERAL (
  SELECT string_agg(ft.name, ', ' ORDER BY ft.name) AS tag_names
  FROM form_tag_maps m
  JOIN form_tags ft ON ft.id = m.tag_id AND ft.is_active
  WHERE m.form_id = f.id AND m.is_active
) t ON true
LEFT JOIN LATERAL (
  SELECT
    count(*)              AS version_count,
    max(fv.version_no)    AS latest_version_no,
    bool_or(fv.published_at IS NOT NULL AND vs.code IN ('PUBLISHED', 'ACTIVE')) AS has_active_version,
    bool_or(fv.published_at IS NULL AND vs.code = 'DRAFT')                     AS has_draft_version
  FROM form_versions fv
  JOIN statuses vs ON vs.id = fv.status_id AND vs.is_active
  WHERE fv.form_id = f.id AND fv.is_active
) v ON true
WHERE f.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_form_versions: versions with form, status and content counts.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_form_versions AS
SELECT
  fv.id,
  fv.form_id,
  f.code  AS form_code,
  f.name  AS form_name,
  f.is_template,
  fv.version_no,
  fv.name,
  fv.description,
  fv.status_id,
  s.code  AS status_code,
  s.name  AS status_name,
  fv.published_at,
  fv.created_by,
  fv.created_at,
  fv.updated_by,
  fv.updated_at,
  (SELECT count(*) FROM form_sections fs
     WHERE fs.form_version_id = fv.id AND fs.is_active) AS section_count,
  (SELECT count(*) FROM form_fields ff
     JOIN form_sections fs ON fs.id = ff.form_section_id AND fs.is_active
     WHERE fs.form_version_id = fv.id AND ff.is_active) AS field_count,
  (SELECT count(*) FROM rubrics r
     WHERE r.form_version_id = fv.id AND r.is_active)   AS rubric_count
FROM form_versions fv
JOIN forms f ON f.id = fv.form_id AND f.is_active
JOIN statuses s ON s.id = fv.status_id
WHERE fv.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_rubrics: rubrics with form/version info, criteria count and weight.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_rubrics AS
SELECT
  r.id,
  r.name,
  r.formula_type,
  r.pass_threshold,
  r.status_id,
  s.code AS status_code,
  r.form_version_id,
  fv.version_no,
  fv.form_id,
  f.code AS form_code,
  f.name AS form_name,
  coalesce(cr.criteria_count, 0)    AS criteria_count,
  coalesce(cr.total_weight, 0)      AS total_weight,
  coalesce(cr.level_count, 0)       AS level_count,
  r.created_by,
  r.created_at,
  r.updated_at,
  r.scoring_mode
FROM rubrics r
JOIN statuses s ON s.id = r.status_id
JOIN form_versions fv ON fv.id = r.form_version_id AND fv.is_active
JOIN forms f ON f.id = fv.form_id AND f.is_active
LEFT JOIN LATERAL (
  SELECT
    count(*)        AS criteria_count,
    sum(rc.weight)  AS total_weight,
    sum((SELECT count(*) FROM rubric_levels rl
           WHERE rl.rubric_criteria_id = rc.id AND rl.is_active)) AS level_count
  FROM rubric_criteria rc
  WHERE rc.rubric_id = r.id AND rc.is_active
) cr ON true
WHERE r.is_active;

-- ---------------------------------------------------------------------------
-- Drop old signatures so return types / parameter names can change.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS get_form_list(text, boolean, uuid[], uuid, uuid, uuid, uuid, boolean, boolean, boolean, text, text, text, int, int);
DROP FUNCTION IF EXISTS get_form_list(text, boolean, uuid[], uuid, uuid, uuid, uuid, uuid, boolean, boolean, boolean, text, text, text, int, int);
DROP FUNCTION IF EXISTS get_form_summary(text, boolean, uuid[]);
DROP FUNCTION IF EXISTS get_form_version_list(uuid);
DROP FUNCTION IF EXISTS get_form_version_list(uuid, uuid);
DROP FUNCTION IF EXISTS get_rubric_list(uuid);
DROP FUNCTION IF EXISTS get_rubric_list(uuid, uuid);

-- ---------------------------------------------------------------------------
-- get_form_list: paged form/template list with access, filters and sorting.
-- One row per form; tags and versions are jsonb columns.
-- All filters are optional: pass nothing to list all, or filter_form_id for one.
-- show_archived: NULL = both, true = archived only, false = not archived.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_form_list(
  actor_username        text,
  actor_is_admin        boolean,
  actor_department_ids  uuid[],
  filter_form_id        uuid    DEFAULT NULL,
  filter_status_id      uuid    DEFAULT NULL,
  filter_department_id  uuid    DEFAULT NULL,
  filter_category_id    uuid    DEFAULT NULL,
  filter_tag_id         uuid    DEFAULT NULL,
  filter_is_template    boolean DEFAULT NULL,
  filter_is_private     boolean DEFAULT NULL,
  show_archived         boolean DEFAULT NULL,
  search_keyword        text    DEFAULT NULL,
  sort_by               text    DEFAULT 'created_at',
  sort_direction        text    DEFAULT 'desc',
  page_index            int     DEFAULT 0,
  page_size             int     DEFAULT 25
)
RETURNS TABLE (
  id                uuid,
  code              varchar,
  name              varchar,
  description       text,
  is_template       boolean,
  is_private        boolean,
  is_active         boolean,
  status_id         uuid,
  status_code       varchar,
  status_name       varchar,
  department_id     uuid,
  department_code   varchar,
  department_name   varchar,
  form_category_id  uuid,
  category_name     varchar,
  tags              jsonb,
  versions          jsonb,
  can_manage        boolean,
  created_by        varchar,
  created_at        timestamp,
  updated_by        varchar,
  updated_at        timestamp,
  total_count       bigint
)
LANGUAGE sql STABLE AS $$
  WITH keyword AS (
    SELECT CASE WHEN nullif(search_keyword, '') IS NULL THEN NULL
      ELSE '%' || replace(replace(replace(search_keyword, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    END AS pattern
  ),
  filtered AS (
    SELECT vf.*
    FROM v_forms vf, keyword kw
    WHERE (actor_is_admin
           OR vf.is_private = false
           OR vf.created_by = actor_username
           OR vf.department_id = ANY (coalesce(actor_department_ids, '{}')))
      AND (filter_form_id       IS NULL OR vf.id = filter_form_id)
      AND (filter_status_id     IS NULL OR vf.status_id = filter_status_id)
      AND (filter_department_id IS NULL OR vf.department_id = filter_department_id)
      AND (filter_category_id   IS NULL OR vf.form_category_id = filter_category_id)
      AND (filter_is_template   IS NULL OR vf.is_template = filter_is_template)
      AND (filter_is_private    IS NULL OR vf.is_private = filter_is_private)
      AND (show_archived IS NULL
           OR (vf.status_code = 'ARCHIVED') = show_archived)
      AND (filter_tag_id IS NULL OR EXISTS (
            SELECT 1 FROM form_tag_maps m
            WHERE m.form_id = vf.id AND m.tag_id = filter_tag_id AND m.is_active))
      AND (kw.pattern IS NULL
           OR vf.code ILIKE kw.pattern
           OR vf.name ILIKE kw.pattern
           OR vf.description ILIKE kw.pattern
           OR vf.tag_names ILIKE kw.pattern)
  ),
  ranked AS (
    SELECT
      fl.*,
      count(*) OVER () AS row_total,
      row_number() OVER (ORDER BY
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'code'       THEN fl.code END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'name'       THEN fl.name END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'updated_at' THEN fl.updated_at END ASC NULLS FIRST,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'status'     THEN fl.status_name END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'category'   THEN fl.category_name END ASC NULLS LAST,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'department' THEN fl.department_name END ASC NULLS FIRST,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'visibility' THEN fl.is_private END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by NOT IN ('code', 'name', 'updated_at', 'status', 'category', 'department', 'visibility') THEN fl.created_at END ASC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'code'       THEN fl.code END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'name'       THEN fl.name END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'updated_at' THEN fl.updated_at END DESC NULLS LAST,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'status'     THEN fl.status_name END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'category'   THEN fl.category_name END DESC NULLS LAST,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'department' THEN fl.department_name END DESC NULLS LAST,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'visibility' THEN fl.is_private END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by NOT IN ('code', 'name', 'updated_at', 'status', 'category', 'department', 'visibility') THEN fl.created_at END DESC,
        fl.created_at DESC,
        fl.id
      ) AS row_no
    FROM filtered fl
  )
  SELECT
    r.id, r.code, r.name, r.description, r.is_template, r.is_private, true,
    r.status_id, r.status_code, r.status_name,
    r.department_id, r.department_code, r.department_name,
    r.form_category_id, r.category_name,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', ft.id, 'name', ft.name,
        'description', ft.description, 'is_active', ft.is_active
      ) ORDER BY m.created_at)
      FROM form_tag_maps m
      JOIN form_tags ft ON ft.id = m.tag_id
      WHERE m.form_id = r.id AND m.is_active
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', fv.id,
        'status_id', fv.status_id,
        'version_no', fv.version_no,
        'name', fv.name,
        'description', fv.description,
        'published_at', to_char(fv.published_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'created_at', to_char(fv.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'statuses', jsonb_build_object('id', vs.id, 'code', vs.code, 'name', vs.name)
      ) ORDER BY fv.version_no DESC)
      FROM form_versions fv
      JOIN statuses vs ON vs.id = fv.status_id
      WHERE fv.form_id = r.id AND fv.is_active
    ), '[]'::jsonb),
    (actor_is_admin
     OR r.created_by = actor_username
     OR r.department_id = ANY (coalesce(actor_department_ids, '{}'))),
    r.created_by, r.created_at, r.updated_by, r.updated_at,
    r.row_total
  FROM ranked r
  WHERE r.row_no >  greatest(page_index, 0) * page_size
    AND r.row_no <= (greatest(page_index, 0) + 1) * page_size
  ORDER BY r.row_no
$$;

-- ---------------------------------------------------------------------------
-- get_form_summary: dashboard counts for forms and templates in one row.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_form_summary(
  actor_username        text,
  actor_is_admin        boolean,
  actor_department_ids  uuid[]
)
RETURNS TABLE (
  form_total bigint, form_active bigint, form_draft bigint, form_archived bigint,
  template_total bigint, template_ready bigint, template_shared bigint, template_archived bigint
)
LANGUAGE sql STABLE AS $$
  SELECT
    count(*) FILTER (WHERE NOT vf.is_template AND vf.status_code <> 'ARCHIVED'),
    count(*) FILTER (WHERE NOT vf.is_template AND vf.status_code <> 'ARCHIVED' AND vf.has_active_version),
    count(*) FILTER (WHERE NOT vf.is_template AND vf.status_code <> 'ARCHIVED' AND vf.has_draft_version),
    count(*) FILTER (WHERE NOT vf.is_template AND vf.status_code =  'ARCHIVED'),
    count(*) FILTER (WHERE vf.is_template AND vf.status_code <> 'ARCHIVED'),
    count(*) FILTER (WHERE vf.is_template AND vf.status_code <> 'ARCHIVED' AND vf.has_active_version),
    count(*) FILTER (WHERE vf.is_template AND vf.status_code <> 'ARCHIVED' AND NOT vf.is_private),
    count(*) FILTER (WHERE vf.is_template AND vf.status_code =  'ARCHIVED')
  FROM v_forms vf
  WHERE actor_is_admin
     OR vf.is_private = false
     OR vf.created_by = actor_username
     OR vf.department_id = ANY (coalesce(actor_department_ids, '{}'))
$$;

-- ---------------------------------------------------------------------------
-- get_form_version_list: form versions with their status.
-- Filter by form, by one version, or pass nothing to list all.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_form_version_list(
  filter_form_id          uuid DEFAULT NULL,
  filter_form_version_id  uuid DEFAULT NULL
)
RETURNS TABLE (
  id            uuid,
  form_id       uuid,
  version_no    int,
  name          varchar,
  description   text,
  published_at  timestamp,
  is_active     boolean,
  status_id     uuid,
  status_code   varchar,
  status_name   varchar,
  created_by    varchar,
  created_at    timestamp,
  updated_by    varchar,
  updated_at    timestamp
)
LANGUAGE sql STABLE AS $$
  SELECT
    fv.id, fv.form_id, fv.version_no, fv.name, fv.description, fv.published_at,
    fv.is_active, fv.status_id, s.code, s.name,
    fv.created_by, fv.created_at, fv.updated_by, fv.updated_at
  FROM form_versions fv
  JOIN statuses s ON s.id = fv.status_id
  JOIN forms f ON f.id = fv.form_id AND f.is_active
  WHERE fv.is_active
    AND (filter_form_id         IS NULL OR fv.form_id = filter_form_id)
    AND (filter_form_version_id IS NULL OR fv.id = filter_form_version_id)
  ORDER BY fv.form_id, fv.version_no DESC
$$;

-- ---------------------------------------------------------------------------
-- get_rubric_list: rubrics filtered by version and/or rubric id (or all), one row per rubric x criterion x
-- level (criterion / level columns are NULL when missing). The service groups
-- rows back into rubric -> criteria -> levels.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_rubric_list(
  filter_form_version_id  uuid DEFAULT NULL,
  filter_rubric_id        uuid DEFAULT NULL
)
RETURNS TABLE (
  rubric_id                uuid,
  rubric_name              varchar,
  rubric_description       text,
  formula_type             varchar,
  scoring_mode             varchar,
  pass_threshold           numeric,
  rubric_status_id         uuid,
  rubric_status_code       varchar,
  rubric_status_name       varchar,
  rubric_created_by        varchar,
  rubric_created_at        timestamp,
  rubric_updated_by        varchar,
  rubric_updated_at        timestamp,
  form_version_id          uuid,
  form_id                  uuid,
  version_no               int,
  version_name             varchar,
  version_published_at     timestamp,
  criteria_id              uuid,
  criteria_field_id        uuid,
  criteria_label           varchar,
  criteria_description     text,
  criteria_weight          numeric,
  criteria_sort_order      int,
  criteria_created_by      varchar,
  criteria_created_at      timestamp,
  criteria_updated_by      varchar,
  criteria_updated_at      timestamp,
  level_id                 uuid,
  level_no                 int,
  level_score              numeric,
  level_label              varchar,
  level_description        text,
  level_sort_order         int,
  level_created_by         varchar,
  level_created_at         timestamp,
  level_updated_by         varchar,
  level_updated_at         timestamp
)
LANGUAGE sql STABLE AS $$
  SELECT
    r.id, r.name, r.description, r.formula_type, r.scoring_mode, r.pass_threshold,
    s.id, s.code, s.name,
    r.created_by, r.created_at, r.updated_by, r.updated_at,
    fv.id, fv.form_id, fv.version_no, fv.name, fv.published_at,
    rc.id, rc.field_id, rc.label, rc.description, rc.weight, rc.sort_order,
    rc.created_by, rc.created_at, rc.updated_by, rc.updated_at,
    rl.id, rl.level_no, rl.score, rl.label, rl.description, rl.sort_order,
    rl.created_by, rl.created_at, rl.updated_by, rl.updated_at
  FROM rubrics r
  JOIN statuses s ON s.id = r.status_id
  JOIN form_versions fv ON fv.id = r.form_version_id
  LEFT JOIN rubric_criteria rc ON rc.rubric_id = r.id AND rc.is_active
  LEFT JOIN rubric_levels rl ON rl.rubric_criteria_id = rc.id AND rl.is_active
  WHERE r.is_active
    AND (filter_form_version_id IS NULL OR r.form_version_id = filter_form_version_id)
    AND (filter_rubric_id       IS NULL OR r.id = filter_rubric_id)
  ORDER BY r.created_at, r.id,
           rc.sort_order, rc.created_at, rc.id,
           rl.sort_order, rl.level_no
$$;
