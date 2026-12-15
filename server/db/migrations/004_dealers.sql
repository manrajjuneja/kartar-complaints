-- ---------------------------------------------------------------------------
-- 004 Dealers catalog (KVPL dealer list).
--
-- Complaints still store dealer_name as text; the raise/edit form picks from
-- this catalog via typeahead. Rows stay when deactivated so reloads are safe.
-- ---------------------------------------------------------------------------

CREATE TABLE dealers (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  match_key   VARCHAR(255) NOT NULL,
  name        VARCHAR(160) NOT NULL,
  state       VARCHAR(80) NOT NULL DEFAULT '',
  station     VARCHAR(80) NOT NULL DEFAULT '',
  rsh         VARCHAR(80) NOT NULL DEFAULT '',
  sm_name     VARCHAR(80) NOT NULL DEFAULT '',
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_dealers_match_key (match_key),
  KEY idx_dealers_name (name),
  KEY idx_dealers_active_sort (is_active, sort_order, name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
