-- Complete schema for a new database.
-- Existing databases should be upgraded with `npm run db:init`, not this file.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admin_sessions (
    token_hash TEXT PRIMARY KEY,
    expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS gallery (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    image TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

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

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price TEXT NOT NULL DEFAULT '0',
    image_url TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    category_id INTEGER,
    slug TEXT,
    sku TEXT,
    specifications_json TEXT NOT NULL DEFAULT '{}',
    price_toman INTEGER,
    compare_at_price_toman INTEGER,
    stock_quantity INTEGER NOT NULL DEFAULT 0,
    is_featured INTEGER NOT NULL DEFAULT 0,
    created_at TEXT,
    updated_at TEXT
);

CREATE TABLE IF NOT EXISTS product_images (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    product_id INTEGER NOT NULL,
    image_url TEXT NOT NULL,
    alt_text TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL DEFAULT '',
    created_at TEXT,
    updated_at TEXT
);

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
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE
);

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
    FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL
);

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
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE SET NULL
);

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
    FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT ''
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku
    ON products(sku)
    WHERE sku IS NOT NULL AND sku <> '';
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);
CREATE INDEX IF NOT EXISTS idx_addresses_customer ON customer_addresses(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(order_id);

INSERT OR IGNORE INTO settings(setting_key, setting_value) VALUES
    ('phone', '061-XXXXXXXX'),
    ('address', 'اهواز، آدرس دفتر خود را وارد کنید'),
    ('description', 'مشاوره، تأمین و اجرای سیستم‌های حفاظتی، نظارتی و زیرساخت شبکه.'),
    ('hero_title', 'امنیت و زیرساخت، با اجرای تخصصی'),
    ('hero_description', 'مشاوره، تأمین و اجرای سیستم‌های حفاظتی، نظارتی و زیرساخت شبکه.'),
    ('logo', '');

INSERT INTO services(title, description, image, image_url, sort_order)
SELECT 'دوربین مداربسته', 'فروش، مشاوره، طراحی و نصب سیستم‌های نظارت تصویری.', '', '', 1
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'دوربین مداربسته');
INSERT INTO services(title, description, image, image_url, sort_order)
SELECT 'دزدگیر اماکن', 'تأمین و نصب سیستم‌های اعلام سرقت و حفاظت از اماکن.', '', '', 2
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'دزدگیر اماکن');
INSERT INTO services(title, description, image, image_url, sort_order)
SELECT 'اعلام و اطفاء حریق', 'طراحی و اجرای سیستم‌های اعلام و اطفاء حریق.', '', '', 3
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'اعلام و اطفاء حریق');
INSERT INTO services(title, description, image, image_url, sort_order)
SELECT 'شبکه و فیبر نوری', 'راه‌اندازی شبکه، فیبر نوری و زیرساخت اینترنت.', '', '', 4
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'شبکه و فیبر نوری');
INSERT INTO services(title, description, image, image_url, sort_order)
SELECT 'درب‌های اتوماتیک', 'فروش، نصب و راه‌اندازی درب‌های اتوماتیک و برقی.', '', '', 5
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'درب‌های اتوماتیک');
