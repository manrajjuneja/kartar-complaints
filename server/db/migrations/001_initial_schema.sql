-- ---------------------------------------------------------------------------
-- 001 Initial schema for the Kartar Valves complaint handling app.
--
-- Conventions:
--   * All DATETIME columns hold UTC. The API sets the session zone to +00:00.
--   * DATE columns are plain calendar dates in IST.
--   * Money-free besides cost_amount; single-tenant by design.
-- ---------------------------------------------------------------------------

CREATE TABLE departments (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name          VARCHAR(100) NOT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_departments_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE users (
  id                    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  username              VARCHAR(50) NOT NULL,
  full_name             VARCHAR(120) NOT NULL,
  password_hash         VARCHAR(255) NOT NULL,
  role                  ENUM('SUPER_ADMIN','MANAGEMENT','QC','BACK_OFFICE','RSH') NOT NULL DEFAULT 'RSH',
  phone_e164            VARCHAR(20) NULL,
  department_id         INT UNSIGNED NULL,
  designation           VARCHAR(100) NULL,
  must_change_password  TINYINT(1) NOT NULL DEFAULT 1,
  token_version         INT UNSIGNED NOT NULL DEFAULT 1,
  is_active             TINYINT(1) NOT NULL DEFAULT 1,
  failed_login_attempts INT UNSIGNED NOT NULL DEFAULT 0,
  locked_until          DATETIME NULL,
  last_login_at         DATETIME NULL,
  joined_at             DATETIME NULL,
  created_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at            DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_username (username),
  KEY idx_users_role (role),
  KEY idx_users_active (is_active),
  KEY idx_users_department (department_id),
  CONSTRAINT fk_users_department FOREIGN KEY (department_id)
    REFERENCES departments (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE user_invites (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id     INT UNSIGNED NOT NULL,
  token       CHAR(32) NOT NULL,
  code        CHAR(6) NOT NULL,
  expires_at  DATETIME NOT NULL,
  used_at     DATETIME NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_user_invites_token (token),
  KEY idx_user_invites_user (user_id, used_at),
  KEY idx_user_invites_code (code, used_at),
  CONSTRAINT fk_invites_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_invites_creator FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE products (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  code        VARCHAR(40) NOT NULL,
  name        VARCHAR(160) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_products_code (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE sizes (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  label       VARCHAR(40) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_sizes_label (label)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE complaint_types (
  id          INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name        VARCHAR(80) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  is_active   TINYINT(1) NOT NULL DEFAULT 1,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_complaint_types_name (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE complaints (
  id                      INT UNSIGNED NOT NULL AUTO_INCREMENT,
  created_by              INT UNSIGNED NOT NULL,
  sending_material        TINYINT(1) NOT NULL DEFAULT 0,
  status                  ENUM(
                            'AWAITING_MATERIAL',
                            'MATERIAL_RECEIVED',
                            'AWAITING_OBSERVATIONS',
                            'OBSERVATIONS',
                            'SOLUTION',
                            'AWAITING_BO_RSH_CONFIRM',
                            'AWAITING_CLOSURE',
                            'CLOSED'
                          ) NOT NULL,
  dealer_name             VARCHAR(160) NOT NULL,
  customer_name           VARCHAR(160) NULL,
  customer_phone          VARCHAR(20) NULL,
  city                    VARCHAR(120) NULL,
  product_id              INT UNSIGNED NOT NULL,
  size_id                 INT UNSIGNED NOT NULL,
  complaint_type_id       INT UNSIGNED NOT NULL,
  details                 TEXT NOT NULL,
  suggested_resolution    TEXT NULL,

  material_received_at    DATETIME NULL,
  material_received_by    INT UNSIGNED NULL,
  material_notes          TEXT NULL,

  observations            TEXT NULL,
  observations_at         DATETIME NULL,
  observations_by         INT UNSIGNED NULL,

  solution                TEXT NULL,
  improvement_notes       TEXT NULL,
  solution_at             DATETIME NULL,
  solution_by             INT UNSIGNED NULL,

  bo_confirmed_at         DATETIME NULL,
  bo_confirmed_by         INT UNSIGNED NULL,
  rsh_confirmed_at        DATETIME NULL,
  rsh_confirmed_by        INT UNSIGNED NULL,

  cost_amount             DECIMAL(12,2) NULL,
  cost_updated_at         DATETIME NULL,
  cost_updated_by         INT UNSIGNED NULL,

  closed_at               DATETIME NULL,
  closed_by               INT UNSIGNED NULL,
  closure_notes           TEXT NULL,

  deleted_at              DATETIME NULL,
  created_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

  PRIMARY KEY (id),
  KEY idx_complaints_status (status),
  KEY idx_complaints_creator (created_by, status),
  KEY idx_complaints_product (product_id, status),
  KEY idx_complaints_type (complaint_type_id),
  KEY idx_complaints_deleted (deleted_at),
  KEY idx_complaints_created_at (created_at),
  CONSTRAINT fk_complaints_creator FOREIGN KEY (created_by)
    REFERENCES users (id) ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_size FOREIGN KEY (size_id)
    REFERENCES sizes (id) ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_type FOREIGN KEY (complaint_type_id)
    REFERENCES complaint_types (id) ON DELETE RESTRICT,
  CONSTRAINT fk_complaints_material_by FOREIGN KEY (material_received_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_obs_by FOREIGN KEY (observations_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_solution_by FOREIGN KEY (solution_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_bo_by FOREIGN KEY (bo_confirmed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_rsh_by FOREIGN KEY (rsh_confirmed_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_cost_by FOREIGN KEY (cost_updated_by)
    REFERENCES users (id) ON DELETE SET NULL,
  CONSTRAINT fk_complaints_closed_by FOREIGN KEY (closed_by)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE complaint_events (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaint_id INT UNSIGNED NOT NULL,
  actor_id     INT UNSIGNED NULL,
  event        ENUM(
                 'CREATED',
                 'EDITED',
                 'MATERIAL_RECEIVED',
                 'OBSERVATIONS_RECORDED',
                 'SOLUTION_RECORDED',
                 'BO_CONFIRMED',
                 'RSH_CONFIRMED',
                 'CLOSED',
                 'COMMENTED',
                 'COST_UPDATED',
                 'ATTACHMENT_ADDED',
                 'ATTACHMENT_REMOVED'
               ) NOT NULL,
  from_status  VARCHAR(40) NULL,
  to_status    VARCHAR(40) NULL,
  note         TEXT NULL,
  meta         JSON NULL,
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_complaint_events_complaint (complaint_id, created_at),
  KEY idx_complaint_events_actor (actor_id),
  CONSTRAINT fk_complaint_events_complaint FOREIGN KEY (complaint_id)
    REFERENCES complaints (id) ON DELETE CASCADE,
  CONSTRAINT fk_complaint_events_actor FOREIGN KEY (actor_id)
    REFERENCES users (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE complaint_attachments (
  id             INT UNSIGNED NOT NULL AUTO_INCREMENT,
  complaint_id   INT UNSIGNED NOT NULL,
  uploaded_by    INT UNSIGNED NOT NULL,
  stored_name    VARCHAR(160) NOT NULL,
  original_name  VARCHAR(255) NOT NULL,
  mime_type      VARCHAR(120) NOT NULL,
  size_bytes     INT UNSIGNED NOT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_attachments_stored_name (stored_name),
  KEY idx_attachments_complaint (complaint_id),
  CONSTRAINT fk_attachments_complaint FOREIGN KEY (complaint_id)
    REFERENCES complaints (id) ON DELETE CASCADE,
  CONSTRAINT fk_attachments_uploader FOREIGN KEY (uploaded_by)
    REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE push_subscriptions (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  endpoint      TEXT NOT NULL,
  endpoint_hash CHAR(64) NOT NULL,
  p256dh        VARCHAR(255) NOT NULL,
  auth          VARCHAR(255) NOT NULL,
  user_agent    VARCHAR(255) NULL,
  platform      VARCHAR(40) NULL,
  failure_count INT UNSIGNED NOT NULL DEFAULT 0,
  last_seen_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_endpoint_hash (endpoint_hash),
  KEY idx_push_user (user_id),
  CONSTRAINT fk_push_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE notifications (
  id            INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id       INT UNSIGNED NOT NULL,
  complaint_id  INT UNSIGNED NULL,
  type          VARCHAR(60) NOT NULL,
  title         VARCHAR(160) NOT NULL,
  body          VARCHAR(500) NOT NULL,
  url           VARCHAR(255) NULL,
  read_at       DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notifications_user_unread (user_id, read_at, created_at),
  KEY idx_notifications_complaint (complaint_id),
  CONSTRAINT fk_notifications_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_notifications_complaint FOREIGN KEY (complaint_id)
    REFERENCES complaints (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


CREATE TABLE notification_outbox (
  id                  BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id             INT UNSIGNED NOT NULL,
  complaint_id        INT UNSIGNED NULL,
  channel             ENUM('PUSH','WHATSAPP') NOT NULL,
  template            VARCHAR(60) NOT NULL,
  payload             JSON NOT NULL,
  status              ENUM('QUEUED','SENT','FAILED','SKIPPED') NOT NULL DEFAULT 'QUEUED',
  attempts            INT UNSIGNED NOT NULL DEFAULT 0,
  next_attempt_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_error          VARCHAR(500) NULL,
  provider_message_id VARCHAR(120) NULL,
  sent_at             DATETIME NULL,
  created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_outbox_pickup (status, next_attempt_at),
  KEY idx_outbox_user (user_id),
  KEY idx_outbox_complaint (complaint_id),
  CONSTRAINT fk_outbox_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_outbox_complaint FOREIGN KEY (complaint_id)
    REFERENCES complaints (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


INSERT INTO products (code, name, sort_order) VALUES
  ('GV', 'Gate Valve', 10),
  ('GL', 'Globe Valve', 20),
  ('CK', 'Check Valve', 30),
  ('BV', 'Ball Valve', 40),
  ('BF', 'Butterfly Valve', 50),
  ('SV', 'Strainers', 60);

INSERT INTO sizes (label, sort_order) VALUES
  ('15 mm', 10),
  ('20 mm', 20),
  ('25 mm', 30),
  ('32 mm', 40),
  ('40 mm', 50),
  ('50 mm', 60),
  ('65 mm', 70),
  ('80 mm', 80),
  ('100 mm', 90),
  ('150 mm', 100),
  ('200 mm', 110),
  ('250 mm', 120),
  ('300 mm', 130);

INSERT INTO complaint_types (name, sort_order) VALUES
  ('Leakage', 10),
  ('Casting defect', 20),
  ('Dimension / fitment', 30),
  ('Operation / torque', 40),
  ('Painting / finish', 50),
  ('Wrong supply', 60),
  ('Packing / transit damage', 70),
  ('Other', 80);
