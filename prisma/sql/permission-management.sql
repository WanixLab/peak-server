-- Permission management: views and stored functions for read queries.
-- Safe to re-run. Apply with: npm run db:sql:permission-management
--
-- Views (v_*) are for ad-hoc browsing only; the service calls the get_*
-- functions. Nested child lists come back as jsonb columns, timestamps inside
-- jsonb are formatted like Prisma reads timestamp(6) (UTC, "Z" suffix), and
-- the service builds the API shape.

-- ---------------------------------------------------------------------------
-- VIEW v_users: active users with status, user type and lock flag.
-- locked_until is stored as Thai local time, so compare against Bangkok now.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_users AS
SELECT
  u.id,
  u.username,
  u.name,
  u.email,
  u.profile_url,
  u.status_id,
  s.code  AS status_code,
  s.name  AS status_name,
  u.user_type_id,
  ut.code AS user_type_code,
  ut.name AS user_type_name,
  u.failed_login_attempts,
  u.locked_until,
  coalesce(u.locked_until > (now() AT TIME ZONE 'Asia/Bangkok'), false) AS is_locked,
  u.last_login_at,
  u.must_change_password,
  u.created_by,
  u.created_at,
  u.updated_by,
  u.updated_at
FROM users u
JOIN statuses s ON s.id = u.status_id
JOIN user_types ut ON ut.id = u.user_type_id
WHERE u.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_group_permissions: one row per active group with status and counts.
-- Used by get_group_permission_list.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_group_permissions AS
SELECT
  g.id,
  g.name,
  g.description,
  g.is_system,
  g.is_active,
  g.status_id,
  s.code AS status_code,
  s.name AS status_name,
  (SELECT count(*) FROM group_permission_users gu
     WHERE gu.group_permission_id = g.id AND gu.is_active)               AS total_users,
  (SELECT count(DISTINCT gd.menu_id) FROM group_permission_details gd
     WHERE gd.group_permission_id = g.id AND gd.is_active)               AS total_menus,
  (SELECT count(*) FROM group_permission_details gd
     WHERE gd.group_permission_id = g.id AND gd.is_active)               AS total_actions,
  (SELECT count(*) FROM group_permission_scopes gs
     WHERE gs.group_permission_id = g.id AND gs.is_active)               AS total_scopes,
  g.created_by,
  g.created_at,
  g.updated_by,
  g.updated_at
FROM group_permissions g
JOIN statuses s ON s.id = g.status_id
WHERE g.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_group_permission_members: who is in which group.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_group_permission_members AS
SELECT
  gu.id,
  gu.group_permission_id,
  g.name      AS group_name,
  gu.user_id,
  u.username,
  u.name      AS user_name,
  u.email,
  ut.code     AS user_type_code,
  ut.name     AS user_type_name,
  gu.created_by,
  gu.created_at AS joined_at
FROM group_permission_users gu
JOIN group_permissions g ON g.id = gu.group_permission_id AND g.is_active
JOIN users u ON u.id = gu.user_id
JOIN user_types ut ON ut.id = u.user_type_id
WHERE gu.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_group_permission_menu_actions: menu × action granted to each group.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_group_permission_menu_actions AS
SELECT
  gd.id,
  gd.group_permission_id,
  g.name          AS group_name,
  gd.menu_id,
  m.name          AS menu_name,
  m.path          AS menu_path,
  m.parent_id     AS menu_parent_id,
  gd.menu_action_id,
  ma.action_code,
  ma.description  AS action_description,
  gd.created_by,
  gd.created_at
FROM group_permission_details gd
JOIN group_permissions g ON g.id = gd.group_permission_id AND g.is_active
JOIN menus m ON m.id = gd.menu_id
JOIN menu_actions ma ON ma.id = gd.menu_action_id
WHERE gd.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_group_permission_scopes: faculty / department data scope per group.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_group_permission_scopes AS
SELECT
  gs.id,
  gs.group_permission_id,
  g.name   AS group_name,
  gs.faculty_id,
  f.code   AS faculty_code,
  f.name   AS faculty_name,
  gs.department_id,
  d.code   AS department_code,
  d.name   AS department_name,
  gs.created_by,
  gs.created_at
FROM group_permission_scopes gs
JOIN group_permissions g ON g.id = gs.group_permission_id AND g.is_active
JOIN faculties f ON f.id = gs.faculty_id
JOIN departments d ON d.id = gs.department_id
WHERE gs.is_active;

-- ---------------------------------------------------------------------------
-- VIEW v_user_menu_permissions: each user's effective menu × action, through
-- active memberships of active groups whose status is ACTIVE.
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW v_user_menu_permissions AS
SELECT
  gu.user_id,
  u.username,
  g.id            AS group_permission_id,
  g.name          AS group_name,
  gd.menu_id,
  m.name          AS menu_name,
  m.path          AS menu_path,
  ma.id           AS menu_action_id,
  ma.action_code
FROM group_permission_users gu
JOIN users u ON u.id = gu.user_id
JOIN group_permissions g ON g.id = gu.group_permission_id AND g.is_active
JOIN statuses s ON s.id = g.status_id AND s.is_active AND s.code = 'ACTIVE'
JOIN group_permission_details gd ON gd.group_permission_id = g.id AND gd.is_active
JOIN menus m ON m.id = gd.menu_id
JOIN menu_actions ma ON ma.id = gd.menu_action_id
WHERE gu.is_active;

-- ---------------------------------------------------------------------------
-- Drop old signatures so return types / parameter names can change.
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS get_group_permission_list(text, int, int);
DROP FUNCTION IF EXISTS get_group_permission_list(text, text, text, int, int);
DROP FUNCTION IF EXISTS get_group_permission_list(text, text, text, int, int, text);
DROP FUNCTION IF EXISTS get_group_permission_detail(uuid);
DROP FUNCTION IF EXISTS get_user_permission_details(uuid);

-- ---------------------------------------------------------------------------
-- get_group_permission_list: paged group list for the list page.
-- Display fields and counts only; newest first, then by name.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_group_permission_list(
  search_keyword  text DEFAULT NULL,
  sort_by         text DEFAULT 'created_at',
  sort_direction  text DEFAULT 'desc',
  page_index      int  DEFAULT 0,
  page_size       int  DEFAULT 25,
  filter_status_code text DEFAULT NULL
)
RETURNS TABLE (
  id             uuid,
  name           varchar,
  description    text,
  is_system      boolean,
  is_active      boolean,
  status_id      uuid,
  status_code    varchar,
  status_name    varchar,
  total_users    bigint,
  total_menus    bigint,
  total_actions  bigint,
  total_scopes   bigint,
  created_by     varchar,
  created_at     timestamp,
  updated_by     varchar,
  updated_at     timestamp,
  total_count    bigint
)
LANGUAGE sql STABLE AS $$
  WITH keyword AS (
    SELECT CASE WHEN nullif(search_keyword, '') IS NULL THEN NULL
      ELSE '%' || replace(replace(replace(search_keyword, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    END AS pattern
  ),
  ranked AS (
    SELECT
      vg.*,
      count(*) OVER () AS row_total,
      row_number() OVER (ORDER BY
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'name'        THEN vg.name END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'description' THEN vg.description END ASC NULLS LAST,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'members'     THEN vg.total_users END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'menus'       THEN vg.total_menus END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'status'      THEN vg.status_name END ASC,
        CASE WHEN sort_direction = 'asc'  AND sort_by = 'created_at'  THEN vg.created_at END ASC NULLS FIRST,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'name'        THEN vg.name END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'description' THEN vg.description END DESC NULLS LAST,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'members'     THEN vg.total_users END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'menus'       THEN vg.total_menus END DESC,
        CASE WHEN sort_direction <> 'asc' AND sort_by = 'status'      THEN vg.status_name END DESC,
        vg.created_at DESC NULLS LAST, vg.name ASC, vg.id
      ) AS row_no
    FROM v_group_permissions vg, keyword kw
    -- system groups are managed outside the list page
    WHERE NOT vg.is_system
      AND (kw.pattern IS NULL OR vg.name ILIKE kw.pattern)
      AND (nullif(filter_status_code, '') IS NULL OR vg.status_code = filter_status_code)
  )
  SELECT
    r.id, r.name, r.description, r.is_system, r.is_active,
    r.status_id, r.status_code, r.status_name,
    r.total_users, r.total_menus, r.total_actions, r.total_scopes,
    r.created_by, r.created_at, r.updated_by, r.updated_at,
    r.row_total
  FROM ranked r
  WHERE r.row_no >  greatest(page_index, 0) * page_size
    AND r.row_no <= (greatest(page_index, 0) + 1) * page_size
  ORDER BY r.row_no
$$;

-- ---------------------------------------------------------------------------
-- get_group_permission_detail: one group (active or not) with its members,
-- granted menu actions and scopes as jsonb. No row = not found.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_group_permission_detail(target_group_id uuid)
RETURNS TABLE (
  id           uuid,
  name         varchar,
  description  text,
  is_system    boolean,
  is_active    boolean,
  status_id    uuid,
  status_code  varchar,
  status_name  varchar,
  users        jsonb,
  details      jsonb,
  scopes       jsonb,
  created_by   varchar,
  created_at   timestamp,
  updated_by   varchar,
  updated_at   timestamp
)
LANGUAGE sql STABLE AS $$
  SELECT
    g.id, g.name, g.description, g.is_system, g.is_active,
    g.status_id, s.code, s.name,
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', gu.id,
        'created_by', gu.created_by,
        'created_at', to_char(gu.created_at, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
        'users', jsonb_build_object(
          'id', u.id, 'username', u.username, 'name', u.name,
          'email', u.email, 'profile_url', u.profile_url
        )
      ) ORDER BY gu.created_at)
      FROM group_permission_users gu
      JOIN users u ON u.id = gu.user_id
      WHERE gu.group_permission_id = g.id AND gu.is_active
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', gd.id,
        'menu_id', gd.menu_id,
        'menu_action_id', gd.menu_action_id,
        'menu_actions', jsonb_build_object(
          'id', ma.id, 'action_code', ma.action_code, 'description', ma.description
        )
      ))
      FROM group_permission_details gd
      JOIN menu_actions ma ON ma.id = gd.menu_action_id
      WHERE gd.group_permission_id = g.id AND gd.is_active
    ), '[]'::jsonb),
    coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', gs.id,
        'faculty_id', gs.faculty_id,
        'department_id', gs.department_id,
        'faculties', jsonb_build_object('id', f.id, 'code', f.code, 'name', f.name),
        'departments', jsonb_build_object('id', d.id, 'code', d.code, 'name', d.name)
      ))
      FROM group_permission_scopes gs
      JOIN faculties f ON f.id = gs.faculty_id
      JOIN departments d ON d.id = gs.department_id
      WHERE gs.group_permission_id = g.id AND gs.is_active
    ), '[]'::jsonb),
    g.created_by, g.created_at, g.updated_by, g.updated_at
  FROM group_permissions g
  JOIN statuses s ON s.id = g.status_id
  WHERE g.id = target_group_id
$$;

-- ---------------------------------------------------------------------------
-- get_user_permission_details: the groups a user gets menus from (active
-- membership, active group, ACTIVE status) and every menu action they grant.
-- One row per group × menu action; a group with no grants still appears once
-- with NULL menu columns.
-- ---------------------------------------------------------------------------

CREATE FUNCTION get_user_permission_details(target_user_id uuid)
RETURNS TABLE (
  group_permission_id  uuid,
  group_name           varchar,
  status_id            uuid,
  status_code          varchar,
  status_name          varchar,
  menu_id              uuid,
  menu_action_id       uuid,
  action_code          varchar,
  action_description   text
)
LANGUAGE sql STABLE AS $$
  SELECT
    g.id, g.name, s.id, s.code, s.name,
    gd.menu_id, ma.id, ma.action_code, ma.description
  FROM group_permission_users gu
  JOIN group_permissions g ON g.id = gu.group_permission_id AND g.is_active
  JOIN statuses s ON s.id = g.status_id AND s.is_active AND s.code = 'ACTIVE'
  LEFT JOIN group_permission_details gd
    ON gd.group_permission_id = g.id AND gd.is_active
  LEFT JOIN menu_actions ma ON ma.id = gd.menu_action_id
  WHERE gu.user_id = target_user_id AND gu.is_active
  ORDER BY gu.created_at, g.id
$$;

-- ---------------------------------------------------------------------------
-- is_full_access was removed: data scope now comes from group scopes only.
-- Safe to re-run.
-- ---------------------------------------------------------------------------
ALTER TABLE group_permissions DROP COLUMN IF EXISTS is_full_access;
