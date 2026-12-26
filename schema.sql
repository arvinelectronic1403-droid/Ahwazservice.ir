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

CREATE TABLE IF NOT EXISTS admin_rate_limits (
    bucket_key TEXT PRIMARY KEY,
    window_started_at INTEGER NOT NULL,
    attempt_count INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
    setting_key TEXT PRIMARY KEY,
    setting_value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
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

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS pages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    content TEXT NOT NULL DEFAULT ''
);

INSERT OR IGNORE INTO settings(setting_key, setting_value) VALUES
    ('phone', '061-XXXXXXXX'),
    ('address', 'اهواز، آدرس دفتر خود را وارد کنید'),
    ('description', 'مشاوره، تأمین و اجرای سیستم‌های حفاظتی، نظارتی و زیرساخت شبکه.'),
    ('logo', '');

INSERT INTO services(title, description, sort_order)
SELECT 'دوربین مداربسته', 'فروش، مشاوره، طراحی و نصب سیستم‌های نظارت تصویری.', 1
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'دوربین مداربسته');

INSERT INTO services(title, description, sort_order)
SELECT 'دزدگیر اماکن', 'تأمین و نصب سیستم‌های اعلام سرقت و حفاظت از اماکن.', 2
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'دزدگیر اماکن');

INSERT INTO services(title, description, sort_order)
SELECT 'اعلام و اطفاء حریق', 'طراحی و اجرای سیستم‌های اعلام و اطفاء حریق.', 3
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'اعلام و اطفاء حریق');

INSERT INTO services(title, description, sort_order)
SELECT 'شبکه و فیبر نوری', 'راه‌اندازی شبکه، فیبر نوری و زیرساخت اینترنت.', 4
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'شبکه و فیبر نوری');

INSERT INTO services(title, description, sort_order)
SELECT 'درب‌های اتوماتیک', 'فروش، نصب و راه‌اندازی درب‌های اتوماتیک و برقی.', 5
WHERE NOT EXISTS (SELECT 1 FROM services WHERE title = 'درب‌های اتوماتیک');
