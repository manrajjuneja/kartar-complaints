-- ---------------------------------------------------------------------------
-- 003 Product↔ size links and longer product names.
--
-- The KVPL product list folds size variants into one product row; which sizes
-- apply is stored here so the raise-complaint form can filter the size list.
-- ---------------------------------------------------------------------------

ALTER TABLE products
  MODIFY COLUMN name VARCHAR(255) NOT NULL;

CREATE TABLE product_sizes (
  product_id  INT UNSIGNED NOT NULL,
  size_id     INT UNSIGNED NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (product_id, size_id),
  KEY idx_product_sizes_size (size_id),
  CONSTRAINT fk_product_sizes_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE CASCADE,
  CONSTRAINT fk_product_sizes_size FOREIGN KEY (size_id)
    REFERENCES sizes (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
