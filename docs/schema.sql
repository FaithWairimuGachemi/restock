-- Restock database schema (MySQL 8)
CREATE DATABASE IF NOT EXISTS restock;
USE restock;

CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)  NOT NULL UNIQUE,
  email         VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  -- the shop's public address: /shop/<shop_slug>
  shop_slug     VARCHAR(60)  NULL UNIQUE,
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE products (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  user_id         INT NOT NULL,
  name            VARCHAR(150) NOT NULL,
  quantity        INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  low_stock_level INT NOT NULL DEFAULT 20,
  -- price in whole shillings; 0 means the product is not shown in the online shop
  price           INT NOT NULL DEFAULT 0 CHECK (price >= 0),
  -- the store front: which aisle, the brand, the price before the discount (shown crossed out)
  category        VARCHAR(30)   NULL,
  brand           VARCHAR(40)   NULL,
  old_price       INT           NULL,
  description     VARCHAR(1000) NULL,
  -- a JSON object of label -> value, e.g. {"Screen": "43 inch Full HD"}
  specs           TEXT          NULL,
  -- the photo's address, e.g. /img/products/tv-43-b.jpg
  image           VARCHAR(200)  NULL,
  -- flash sale: the discount is shown with a countdown until this moment
  sale_ends_at    DATETIME      NULL,
  created_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_user_product (user_id, name),
  INDEX idx_product_name (user_id, name),
  INDEX idx_product_category (user_id, category)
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

-- An order from the online shop. The stock is held as soon as the order is made,
-- so two customers can't pay for the last item. An order that is not paid
-- within 15 minutes is cancelled and its items go back on the shelf.
-- shoppers' accounts (separate from the staff accounts in users)
CREATE TABLE customers (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  name           VARCHAR(80)  NOT NULL,
  email          VARCHAR(120) NOT NULL UNIQUE,
  phone          VARCHAR(12)  NULL,
  password_hash  VARCHAR(255) NOT NULL,
  token_version  INT NOT NULL DEFAULT 0,      -- raised on a password change: signs out other devices
  reset_hash     CHAR(64)     NULL,           -- sha256 of the emailed reset link's token
  reset_expires  DATETIME     NULL,
  created_at     TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- saved delivery details, filled in at checkout
CREATE TABLE customer_addresses (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  customer_id  INT NOT NULL,
  label        VARCHAR(30)  NOT NULL,
  name         VARCHAR(80)  NOT NULL,
  phone        VARCHAR(12)  NOT NULL,
  place        VARCHAR(200) NOT NULL,
  is_default   TINYINT(1)   NOT NULL DEFAULT 0,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  INDEX idx_address_customer (customer_id)
);

CREATE TABLE orders (
  id                INT AUTO_INCREMENT PRIMARY KEY,
  user_id           INT NOT NULL,
  code              VARCHAR(12)  NOT NULL UNIQUE,
  view_token        CHAR(32)     NOT NULL,
  customer_name     VARCHAR(80)  NOT NULL,
  customer_phone    VARCHAR(12)  NOT NULL,
  delivery_note     VARCHAR(200) NULL,
  total             INT NOT NULL CHECK (total > 0),
  status            ENUM('awaiting_payment', 'paid', 'packed', 'dispatched', 'delivered', 'cancelled')
                    NOT NULL DEFAULT 'awaiting_payment',
  payment_mode      ENUM('mpesa', 'test') NOT NULL,
  mpesa_checkout_id VARCHAR(80)  NULL,
  mpesa_receipt     VARCHAR(30)  NULL,
  mpesa_note        VARCHAR(160) NULL,
  customer_id       INT NULL,                 -- set when the shopper was signed in, or claimed the order later
  created_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  paid_at           TIMESTAMP NULL,
  updated_at        TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  INDEX idx_order_shop (user_id, status),
  INDEX idx_order_checkout (mpesa_checkout_id),
  INDEX idx_order_customer (customer_id),
  FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

-- the name and price are copied in, so an old order stays correct after a product changes
CREATE TABLE order_items (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  order_id   INT NOT NULL,
  product_id INT NULL,
  name       VARCHAR(150) NOT NULL,
  unit_price INT NOT NULL CHECK (unit_price > 0),
  quantity   INT NOT NULL CHECK (quantity > 0),
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

-- "Tell me when it's back": a customer leaves a phone number on a sold-out product.
-- The owner sees the list when restocking; notified_at is set once they have been told.
CREATE TABLE stock_requests (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT NOT NULL,
  phone       VARCHAR(12) NOT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  notified_at TIMESTAMP NULL,
  FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uniq_request (product_id, phone)
);
