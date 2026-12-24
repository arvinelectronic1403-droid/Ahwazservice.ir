-- Arvin Electronic
-- Migration 0002 - Store expansion
-- Existing products and data are preserved.

PRAGMA foreign_keys = ON;

-- Upgrade the original core schema to the names and columns used by the Worker.
ALTER TABLE sessions RENAME TO admin_sessions;
ALTER TABLE settings RENAME COLUMN key TO setting_key;
ALTER TABLE settings RENAME COLUMN value TO setting_value;
ALTER TABLE services ADD COLUMN image_url TEXT NOT NULL DEFAULT '';
ALTER TABLE services ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;
UPDATE services SET image_url = image WHERE image_url = '' AND image <> '';

-- 1. Product categories
CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT
);

-- 2. Extend the EXISTING products table
ALTER TABLE products ADD COLUMN category_id INTEGER;
ALTER TABLE products ADD COLUMN slug TEXT;
ALTER TABLE products ADD COLUMN sku TEXT;
ALTER TABLE products ADD COLUMN specifications_json TEXT NOT NULL DEFAULT '{}';
ALTER TABLE products ADD COLUMN price_toman INTEGER;
ALTER TABLE products ADD COLUMN compare_at_price_toman INTEGER;
ALTER TABLE products ADD COLUMN stock_quantity INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN created_at TEXT;
ALTER TABLE products ADD COLUMN updated_at TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug
ON products(slug);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku
ON products(sku)
WHERE sku IS NOT NULL AND sku <> '';

CREATE INDEX IF NOT EXISTS idx_products_category
ON products(category_id);

-- 3. Additional product images
CREATE TABLE IF NOT EXISTS product_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    image_url TEXT NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (product_id)
        REFERENCES products(id) ON DELETE CASCADE
);

-- 4. Customers
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT,
    updated_at TEXT
);

-- 5. Customer addresses
CREATE TABLE IF NOT EXISTS customer_addresses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    customer_id INTEGER NOT NULL,
    title TEXT NOT NULL DEFAULT 'نشانی اصلی',
    province TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL,
    postal_code TEXT NOT NULL DEFAULT '',
    recipient_name TEXT NOT NULL DEFAULT '',
    recipient_phone TEXT NOT NULL DEFAULT '',
    is_default INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (customer_id)
        REFERENCES customers(id) ON DELETE CASCADE
);

-- 6. Orders
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_number TEXT NOT NULL UNIQUE,
    customer_id INTEGER,
    customer_name TEXT NOT NULL,
    customer_phone TEXT NOT NULL,
    shipping_address TEXT NOT NULL DEFAULT '',
    postal_code TEXT NOT NULL DEFAULT '',
    customer_note TEXT NOT NULL DEFAULT '',
    subtotal_toman INTEGER NOT NULL DEFAULT 0,
    shipping_toman INTEGER NOT NULL DEFAULT 0,
    discount_toman INTEGER NOT NULL DEFAULT 0,
    total_toman INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending',
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    created_at TEXT,
    updated_at TEXT,
    FOREIGN KEY (customer_id)
        REFERENCES customers(id) ON DELETE SET NULL
);

-- 7. Order items
CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER,
    product_title TEXT NOT NULL,
    product_sku TEXT NOT NULL DEFAULT '',
    product_image TEXT NOT NULL DEFAULT '',
    unit_price_toman INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    line_total_toman INTEGER NOT NULL,
    FOREIGN KEY (order_id)
        REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id)
        REFERENCES products(id) ON DELETE SET NULL
);

-- 8. Payment records
CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    provider TEXT NOT NULL DEFAULT '',
    authority TEXT NOT NULL DEFAULT '',
    reference_id TEXT NOT NULL DEFAULT '',
    amount_toman INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT,
    updated_at TEXT,
    FOREIGN KEY (order_id)
        REFERENCES orders(id) ON DELETE CASCADE
);

-- 9. Editable pages
CREATE TABLE IF NOT EXISTS pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT ''
);

-- 10. Indexes
CREATE INDEX IF NOT EXISTS idx_product_images_product
ON product_images(product_id);

CREATE INDEX IF NOT EXISTS idx_addresses_customer
ON customer_addresses(customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_customer
ON orders(customer_id);

CREATE INDEX IF NOT EXISTS idx_orders_status
ON orders(status);

CREATE INDEX IF NOT EXISTS idx_order_items_order
ON order_items(order_id);

CREATE INDEX IF NOT EXISTS idx_payments_order
ON payments(order_id);

