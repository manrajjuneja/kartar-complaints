-- ---------------------------------------------------------------------------
-- 005 Complaint reference numbers
--
-- Format: KAR0001-HAR001-K604
--   KAR + 4-digit global sequence
--   first 3 letters of raiser's name + 3-digit per-raiser sequence
--   product code with non-alphanumerics stripped
-- ---------------------------------------------------------------------------

ALTER TABLE complaints
  ADD COLUMN reference_number VARCHAR(80) NULL AFTER id,
  ADD UNIQUE KEY uq_complaints_reference_number (reference_number);

CREATE TABLE complaint_ref_counters (
  counter_key VARCHAR(64) NOT NULL,
  value       INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (counter_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO complaint_ref_counters (counter_key, value) VALUES ('global', 0);

-- Recreate the list/detail view so reference_number is available to the API.
CREATE OR REPLACE VIEW v_complaints AS
SELECT
  c.id,
  c.reference_number,
  c.created_by,
  c.sending_material,
  c.status,
  c.dealer_name,
  c.customer_name,
  c.customer_phone,
  c.city,
  c.product_id,
  c.size_id,
  c.complaint_type_id,
  c.details,
  c.suggested_resolution,

  c.material_received_at,
  c.material_received_by,
  c.material_notes,
  c.observations,
  c.observations_at,
  c.observations_by,
  c.solution,
  c.improvement_notes,
  c.solution_at,
  c.solution_by,
  c.bo_confirmed_at,
  c.bo_confirmed_by,
  c.rsh_confirmed_at,
  c.rsh_confirmed_by,
  c.cost_amount,
  c.cost_updated_at,
  c.cost_updated_by,
  c.closed_at,
  c.closed_by,
  c.closure_notes,
  c.created_at,
  c.updated_at,

  creator.full_name    AS created_by_name,
  creator.username     AS created_by_username,
  creator.role         AS created_by_role,
  creator.department_id AS creator_department_id,
  dept.name            AS creator_department_name,

  p.code               AS product_code,
  p.name               AS product_name,
  s.label              AS size_label,
  ct.name              AS complaint_type_name,

  material_by.full_name AS material_received_by_name,
  obs_by.full_name      AS observations_by_name,
  sol_by.full_name      AS solution_by_name,
  bo_by.full_name       AS bo_confirmed_by_name,
  rsh_by.full_name      AS rsh_confirmed_by_name,
  cost_by.full_name     AS cost_updated_by_name,
  closed_by.full_name   AS closed_by_name,

  CAST(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') AS DATE) AS today_local,

  CASE WHEN c.status = 'CLOSED' THEN 0 ELSE 1 END AS is_open,

  DATEDIFF(
    CASE
      WHEN c.status = 'CLOSED' AND c.closed_at IS NOT NULL
        THEN CAST(CONVERT_TZ(c.closed_at, '+00:00', '+05:30') AS DATE)
      ELSE CAST(CONVERT_TZ(UTC_TIMESTAMP(), '+00:00', '+05:30') AS DATE)
    END,
    CAST(CONVERT_TZ(c.created_at, '+00:00', '+05:30') AS DATE)
  ) AS days_open,

  CONCAT(p.code, ' · ', s.label, ' · ', ct.name) AS display_title,

  (SELECT COUNT(*) FROM complaint_attachments a WHERE a.complaint_id = c.id) AS attachment_count,
  (SELECT COUNT(*) FROM complaint_events e WHERE e.complaint_id = c.id AND e.event = 'COMMENTED') AS comment_count

FROM complaints c
JOIN users creator ON creator.id = c.created_by
LEFT JOIN departments dept ON dept.id = creator.department_id
JOIN products p ON p.id = c.product_id
JOIN sizes s ON s.id = c.size_id
JOIN complaint_types ct ON ct.id = c.complaint_type_id
LEFT JOIN users material_by ON material_by.id = c.material_received_by
LEFT JOIN users obs_by ON obs_by.id = c.observations_by
LEFT JOIN users sol_by ON sol_by.id = c.solution_by
LEFT JOIN users bo_by ON bo_by.id = c.bo_confirmed_by
LEFT JOIN users rsh_by ON rsh_by.id = c.rsh_confirmed_by
LEFT JOIN users cost_by ON cost_by.id = c.cost_updated_by
LEFT JOIN users closed_by ON closed_by.id = c.closed_by
WHERE c.deleted_at IS NULL;
