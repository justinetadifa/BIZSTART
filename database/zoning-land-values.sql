CREATE TABLE IF NOT EXISTS zoning_land_value_datasets (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  kind VARCHAR(12) NOT NULL,
  status VARCHAR(12) NOT NULL DEFAULT 'draft',
  issuer VARCHAR(190) NOT NULL,
  document VARCHAR(255) NOT NULL,
  version VARCHAR(100) NOT NULL,
  effective_date DATE NOT NULL,
  source_url VARCHAR(1000) NOT NULL,
  certification_reference VARCHAR(500) NULL,
  certification_url VARCHAR(1000) NULL,
  replaces_dataset_id INT NULL,
  replaces_bir_dataset_id INT NULL,
  replaces_reference VARCHAR(500) NULL,
  source_crs VARCHAR(100) NULL,
  overlay_coverage_confirmed TINYINT(1) NOT NULL DEFAULT 0,
  checksum_sha256 CHAR(64) NOT NULL,
  source_checksum_sha256 CHAR(64) NULL,
  source_notes TEXT NULL,
  issues_json JSON NOT NULL,
  record_count INT NOT NULL,
  error_count INT NOT NULL,
  warning_count INT NOT NULL,
  created_by INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  verified_by INT NULL,
  verified_at DATETIME NULL,
  published_by INT NULL,
  published_at DATETIME NULL,
  UNIQUE KEY uniq_zlv_package (kind, checksum_sha256),
  KEY idx_zlv_timeline (kind, status, effective_date, id),
  CONSTRAINT fk_zlv_predecessor FOREIGN KEY (replaces_dataset_id) REFERENCES zoning_land_value_datasets(id),
  CONSTRAINT fk_zlv_bir_predecessor FOREIGN KEY (replaces_bir_dataset_id) REFERENCES zoning_land_value_datasets(id),
  CONSTRAINT fk_zlv_created_by FOREIGN KEY (created_by) REFERENCES users(id),
  CONSTRAINT fk_zlv_verified_by FOREIGN KEY (verified_by) REFERENCES users(id),
  CONSTRAINT fk_zlv_published_by FOREIGN KEY (published_by) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_rows (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dataset_id INT NOT NULL,
  barangay_key VARCHAR(190) NOT NULL,
  street_key VARCHAR(255) NOT NULL,
  class_key VARCHAR(80) NOT NULL,
  row_json JSON NOT NULL,
  KEY idx_zlv_location (dataset_id, barangay_key),
  CONSTRAINT fk_zlv_row_dataset FOREIGN KEY (dataset_id) REFERENCES zoning_land_value_datasets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_districts (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dataset_id INT NOT NULL,
  min_lng DOUBLE NOT NULL,
  min_lat DOUBLE NOT NULL,
  max_lng DOUBLE NOT NULL,
  max_lat DOUBLE NOT NULL,
  geometry_json JSON NOT NULL,
  district_json JSON NOT NULL,
  KEY idx_zlv_district_dataset (dataset_id),
  CONSTRAINT fk_zlv_district_dataset FOREIGN KEY (dataset_id) REFERENCES zoning_land_value_datasets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_rules (
  id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dataset_id INT NOT NULL,
  district_code VARCHAR(80) NOT NULL,
  activity_code VARCHAR(80) NOT NULL,
  rule_json JSON NOT NULL,
  UNIQUE KEY uniq_zlv_district_activity (dataset_id, district_code, activity_code),
  CONSTRAINT fk_zlv_rule_dataset FOREIGN KEY (dataset_id) REFERENCES zoning_land_value_datasets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_events (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  dataset_id INT NOT NULL,
  action VARCHAR(20) NOT NULL,
  actor_id INT NULL,
  actor_name VARCHAR(140) NOT NULL,
  happened_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_zlv_event_dataset (dataset_id, id),
  CONSTRAINT fk_zlv_event_dataset FOREIGN KEY (dataset_id) REFERENCES zoning_land_value_datasets(id),
  CONSTRAINT fk_zlv_event_actor FOREIGN KEY (actor_id) REFERENCES users(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_publications (
  kind VARCHAR(12) NOT NULL PRIMARY KEY,
  latest_dataset_id INT NULL,
  CONSTRAINT fk_zlv_latest_publication FOREIGN KEY (latest_dataset_id) REFERENCES zoning_land_value_datasets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS zoning_land_value_sync_status (
  kind VARCHAR(12) NOT NULL PRIMARY KEY,
  source_url VARCHAR(1000) NULL,
  last_checked_at DATETIME NULL,
  last_success_at DATETIME NULL,
  last_error TEXT NULL,
  last_status VARCHAR(24) NOT NULL DEFAULT 'idle',
  dataset_id INT NULL,
  CONSTRAINT fk_zlv_sync_dataset FOREIGN KEY (dataset_id) REFERENCES zoning_land_value_datasets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO zoning_land_value_publications (kind) VALUES ('zoning'), ('bir'), ('smv');
INSERT IGNORE INTO zoning_land_value_sync_status (kind) VALUES ('bir');
