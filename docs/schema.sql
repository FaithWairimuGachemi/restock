-- Restock database schema (MySQL 8)
CREATE DATABASE IF NOT EXISTS restock;
USE restock;

CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  email         VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  name            VARCHAR(100) NOT NULL,
  quantity        INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  low_stock_level INT NOT NULL DEFAULT 20,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_user_product (user_id, name),
  INDEX idx_product_name (user_id, name)
);

-- one row for each stock update, used to see which products sell fastest
CREATE TABLE stock_updates (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  product_id    INT NOT NULL,
  quantity_sold INT NOT NULL CHECK (quantity_sold > 0),
  update_date   DATE NOT NULL,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_stock_date (product_id, update_date)
);

-- is_resolved stops duplicate alerts: a new one is only added
-- if the product has no open alert. It is closed when restocked.
CREATE TABLE alerts (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT NOT NULL,
  message     VARCHAR(255) NOT NULL,
  is_read     BOOLEAN DEFAULT FALSE,
  is_resolved BOOLEAN DEFAULT FALSE,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  INDEX idx_alert_state (product_id, is_resolved)
);