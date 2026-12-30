const json = (data, status = 200, extraHeaders = {}) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...extraHeaders,
    },
  });

const enc = new TextEncoder();
const hex = (buffer) =>
  [...new Uint8Array(buffer)].map((x) => x.toString(16).padStart(2, "0")).join("");
const random = (length) => {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
};
const now = () => new Date().toISOString();

async function digest(value) {
  return hex(await crypto.subtle.digest("SHA-256", enc.encode(value)));
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  return hex(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", salt: enc.encode(salt), iterations: 100000, hash: "SHA-256" },
      key,
      256
    )
  );
}

function getCookie(request, name) {
  return (request.headers.get("Cookie") || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(name + "="))
    ?.slice(name.length + 1) || "";
}

function sessionCookie(token, maxAge = 28800, secure = true) {
  const secureAttribute = secure ? "; Secure" : "";
  return `arvin_session=${token}; HttpOnly${secureAttribute}; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}

export function hasValidImageSignature(type, bytes) {
  const startsWith = (...signature) => signature.every((byte, index) => bytes[index] === byte);
  if (type === "image/jpeg") return startsWith(0xff, 0xd8, 0xff);
  if (type === "image/png") return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
  if (type === "image/gif") {
    return startsWith(0x47, 0x49, 0x46, 0x38, 0x37, 0x61)
      || startsWith(0x47, 0x49, 0x46, 0x38, 0x39, 0x61);
  }
  if (type === "image/webp") {
    return startsWith(0x52, 0x49, 0x46, 0x46)
      && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
  }
  return false;
}

async function rateLimit(request, env, scope, maximum, windowMs = 15 * 60 * 1000) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const bucket = await digest(`${scope}:${ip}`);
  const timestamp = Date.now();
  const windowStart = timestamp - windowMs;
  const attempt = await env.DB.prepare(
    `INSERT INTO admin_rate_limits(bucket_key, window_started_at, attempt_count)
     VALUES(?, ?, 1)
     ON CONFLICT(bucket_key) DO UPDATE SET
       attempt_count = CASE WHEN admin_rate_limits.window_started_at <= ? THEN 1
                            ELSE admin_rate_limits.attempt_count + 1 END,
       window_started_at = CASE WHEN admin_rate_limits.window_started_at <= ?
                                THEN excluded.window_started_at
                                ELSE admin_rate_limits.window_started_at END
     RETURNING window_started_at, attempt_count`
  ).bind(bucket, timestamp, windowStart, windowStart).first();

  if (!attempt || !Number.isSafeInteger(Number(attempt.attempt_count))) {
    return json({ error: "محدودیت درخواست در دسترس نیست." }, 503);
  }
  if (Number(attempt.attempt_count) <= maximum) return null;
  const retryAfter = Math.max(
    1,
    Math.ceil((Number(attempt.window_started_at) + windowMs - timestamp) / 1000)
  );
  return json(
    { error: "تعداد تلاش‌ها بیش از حد مجاز است؛ کمی بعد دوباره امتحان کنید." },
    429,
    { "retry-after": String(retryAfter) }
  );
}

async function isAdmin(request, env) {
  const token = getCookie(request, "arvin_session");
  if (!token) return false;
  const tokenHash = await digest(token);
  const session = await env.DB.prepare(
    "SELECT expires_at FROM admin_sessions WHERE token_hash = ?"
  ).bind(tokenHash).first();
  return !!session && Number(session.expires_at) > Date.now();
}

async function readBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

function text(value, max = 2000) {
  return String(value ?? "").trim().slice(0, max);
}

function integer(value, fallback = 0) {
  const number = Number(value);
  return Number.isSafeInteger(number) ? number : fallback;
}

function safeJson(value, fallback = {}) {
  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value && typeof value === "object" ? value : fallback;
}


const BUILDER_DRAFT_KEY = "page_builder:draft:v1";
const BUILDER_PUBLISHED_KEY = "page_builder:published:v1";
const BUILDER_PUBLISHED_AT_KEY = "page_builder:published_at";

function boundedNumber(value, fallback, min, max) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function validBuilderColor(value, fallback = "transparent") {
  const color = String(value ?? fallback).trim();
  return /^(transparent|#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\)|white|black)$/i.test(color)
    ? color : fallback;
}

function validBuilderImageUrl(value) {
  const source = String(value ?? "").trim();
  if (/^\/media\/[a-zA-Z0-9-]{8,100}$/.test(source)) return source;
  if (/^https:\/\/[a-zA-Z0-9.-]+(?::\d{1,5})?(?:\/[^\s"'<>]*)?$/i.test(source)) return source.slice(0, 1200);
  return "";
}

function normalizeBuilderProject(input) {
  if (!input || typeof input !== "object" || !Array.isArray(input.elements)) return null;
  const width = boundedNumber(input.width, 1440, 320, 3840);
  const height = boundedNumber(input.height, 1000, 400, 10000);
  if (input.elements.length > 250) return null;
  const allowedTypes = new Set(["text", "heading", "button", "image", "shape"]);
  const elements = [];
  for (const raw of input.elements) {
    if (!raw || typeof raw !== "object" || !allowedTypes.has(raw.type)) return null;
    const type = raw.type;
    const src = type === "image" ? validBuilderImageUrl(raw.src) : "";
    if (type === "image" && !src) return null;
    const fontFamily = String(raw.fontFamily || "Tahoma, Arial, sans-serif").slice(0, 160);
    if (!/^[A-Za-z0-9 ,"'_-]+$/.test(fontFamily)) return null;
    const align = ["right", "center", "left"].includes(raw.align) ? raw.align : "right";
    const shape = ["rect", "circle", "line"].includes(raw.shape) ? raw.shape : "rect";
    elements.push({
      id: String(raw.id || crypto.randomUUID()).slice(0, 80),
      name: String(raw.name || "جزء صفحه").slice(0, 120),
      type,
      x: boundedNumber(raw.x, 0, -5000, 10000),
      y: boundedNumber(raw.y, 0, -5000, 12000),
      w: boundedNumber(raw.w, 160, 8, 3840),
      h: boundedNumber(raw.h, 60, 5, 10000),
      text: String(raw.text || "").slice(0, 4000),
      color: validBuilderColor(raw.color, "#ffffff"),
      bg: validBuilderColor(raw.bg, "transparent"),
      fontSize: boundedNumber(raw.fontSize, 20, 6, 240),
      fontFamily,
      weight: ["400", "500", "600", "700", "800", "900"].includes(String(raw.weight)) ? String(raw.weight) : "700",
      align,
      radius: boundedNumber(raw.radius, 0, 0, 500),
      border: validBuilderColor(raw.border, "transparent"),
      borderWidth: boundedNumber(raw.borderWidth, 0, 0, 40),
      opacity: boundedNumber(raw.opacity, 1, 0, 1),
      shadow: Boolean(raw.shadow),
      src,
      fit: raw.fit === "contain" ? "contain" : "cover",
      locked: Boolean(raw.locked),
      hidden: Boolean(raw.hidden),
      z: boundedNumber(raw.z, 1, -1000, 10000),
      shape,
    });
  }
  return {
    version: 1,
    name: String(input.name || "صفحه اصلی آروین الکترونیک").slice(0, 160),
    width,
    height,
    background: validBuilderColor(input.background, "#04112a"),
    elements,
  };
}

async function readBuilderSetting(env, key) {
  const row = await env.DB.prepare(
    "SELECT setting_value FROM settings WHERE setting_key = ?"
  ).bind(key).first();
  return row?.setting_value || null;
}

async function writeBuilderSetting(env, key, value) {
  await env.DB.prepare(
    `INSERT INTO settings(setting_key, setting_value) VALUES(?, ?)
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`
  ).bind(key, value).run();
}

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

const PUBLIC_SETTING_KEYS = ["phone", "address", "description", "logo", "site_title", "working_hours"];

async function publicData(env) {
  const [settings, services, gallery, categories, products] = await Promise.all([
    env.DB.prepare(
      `SELECT setting_key, setting_value FROM settings
       WHERE setting_key IN (?, ?, ?, ?, ?, ?)`
    ).bind(...PUBLIC_SETTING_KEYS).all(),
    env.DB.prepare(
      "SELECT id, title, description, image_url, image_url AS image, sort_order FROM services WHERE is_active = 1 ORDER BY sort_order, id"
    ).all(),
    env.DB.prepare(
      "SELECT id, image, caption FROM gallery ORDER BY id DESC"
    ).all(),
    env.DB.prepare(
      "SELECT id, title, slug, description, image_url, sort_order FROM categories WHERE is_active = 1 ORDER BY sort_order, id"
    ).all(),
    env.DB.prepare(
      `SELECT id, title, description, image_url, category_id, slug, sku,
              specifications_json, price_toman, compare_at_price_toman,
              stock_quantity, is_featured
       FROM products WHERE is_active = 1 ORDER BY is_featured DESC, id DESC`
    ).all(),
  ]);

  return {
    settings: Object.fromEntries(
      (settings.results || []).map((row) => [row.setting_key, row.setting_value])
    ),
    services: services.results || [],
    gallery: gallery.results || [],
    categories: categories.results || [],
    products: (products.results || []).map((product) => ({
      ...product,
      specifications: safeJson(product.specifications_json),
    })),
  };
}

async function adminData(env) {
  const [base, customers, orders] = await Promise.all([
    publicData(env),
    env.DB.prepare(
      "SELECT id, full_name, phone, email, created_at FROM customers ORDER BY id DESC LIMIT 500"
    ).all(),
    env.DB.prepare(
      `SELECT id, order_number, customer_name, customer_phone, total_toman,
              status, payment_status, created_at
       FROM orders ORDER BY id DESC LIMIT 500`
    ).all(),
  ]);
  return {
    ...base,
    customers: customers.results || [],
    orders: orders.results || [],
  };
}

async function api(request, env, url) {
  const path = url.pathname;
  const method = request.method;
  const secureCookie = url.protocol === "https:";

  if (method !== "GET" && method !== "HEAD" && request.headers.get("Origin") !== url.origin) {
    return json({ error: "مبدأ درخواست معتبر نیست." }, 403);
  }

  if (path === "/api/public" && method === "GET") {
    return json(await publicData(env));
  }

  if (path === "/api/builder/published" && method === "GET") {
    const raw = await readBuilderSetting(env, BUILDER_PUBLISHED_KEY);
    if (!raw) return json({ project: null });
    return json({ project: safeJson(raw, null) });
  }

  if (path.startsWith("/api/products/") && method === "GET") {
    const slug = decodeURIComponent(path.slice("/api/products/".length));
    const product = await env.DB.prepare(
      `SELECT p.*, c.title AS category_title
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       WHERE p.slug = ? AND p.is_active = 1`
    ).bind(slug).first();
    if (!product) return json({ error: "محصول پیدا نشد." }, 404);

    const images = await env.DB.prepare(
      "SELECT id, image_url, alt_text, sort_order FROM product_images WHERE product_id = ? ORDER BY sort_order, id"
    ).bind(product.id).all();

    return json({
      ...product,
      specifications: safeJson(product.specifications_json),
      images: images.results || [],
    });
  }

  if (path === "/api/setup" && method === "POST") {
    const limited = await rateLimit(request, env, "setup", 5);
    if (limited) return limited;
    const existing = await env.DB.prepare("SELECT id FROM admins LIMIT 1").first();
    if (existing) return json({ error: "مدیر قبلاً ساخته شده است." }, 409);

    const body = await readBody(request);
    if (!env.SETUP_SECRET || body.secret !== env.SETUP_SECRET) {
      return json({ error: "کد راه‌اندازی نادرست است." }, 403);
    }
    const username = text(body.username, 30);
    const password = String(body.password || "");
    if (!/^[a-zA-Z0-9_]{3,30}$/.test(username) || password.length < 12) {
      return json({ error: "نام کاربری نامعتبر یا رمز کمتر از ۱۲ نویسه است." }, 400);
    }

    const salt = hex(random(16));
    const hash = await passwordHash(password, salt);
    const result = await env.DB.prepare(
      `INSERT INTO admins(username, password_hash, salt)
       SELECT ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM admins)`
    ).bind(username, hash, salt).run();
    if (!result.meta?.changes) return json({ error: "مدیر قبلاً ساخته شده است." }, 409);
    return json({ ok: true });
  }

  if (path === "/api/login" && method === "POST") {
    const limited = await rateLimit(request, env, "login", 10);
    if (limited) return limited;
    const body = await readBody(request);
    const username = text(body.username, 30);
    const password = String(body.password || "");
    const admin = await env.DB.prepare(
      "SELECT id, password_hash, salt FROM admins WHERE username = ?"
    ).bind(username).first();

    const candidateHash = await passwordHash(password, admin?.salt || "unknown-admin");
    if (!admin || candidateHash !== admin.password_hash) {
      return json({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
    }

    const bucket = await digest(`login:${request.headers.get("CF-Connecting-IP") || "unknown"}`);
    await env.DB.prepare("DELETE FROM admin_rate_limits WHERE bucket_key = ?").bind(bucket).run();
    const token = hex(random(32));
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
    await env.DB.prepare(
      "INSERT INTO admin_sessions(token_hash, expires_at) VALUES(?, ?)"
    ).bind(await digest(token), expiresAt).run();

    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token, 28800, secureCookie) });
  }

  if (path === "/api/logout" && method === "POST") {
    const token = getCookie(request, "arvin_session");
    if (token) {
      await env.DB.prepare(
        "DELETE FROM admin_sessions WHERE token_hash = ?"
      ).bind(await digest(token)).run();
    }
    return json({ ok: true }, 200, {
      "set-cookie": sessionCookie("", 0, secureCookie),
    });
  }

  if (!(await isAdmin(request, env))) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (path === "/api/builder/draft" && method === "GET") {
    const raw = await readBuilderSetting(env, BUILDER_DRAFT_KEY);
    return json({ project: raw ? safeJson(raw, null) : null });
  }

  if (path === "/api/builder/draft" && method === "PUT") {
    const body = await readBody(request);
    const project = normalizeBuilderProject(body.project);
    if (!project) return json({ error: "ساختار پروژه معتبر نیست یا تعداد اجزا بیش از حد مجاز است." }, 400);
    const serialized = JSON.stringify(project);
    if (enc.encode(serialized).byteLength > 1800000) {
      return json({ error: "حجم پروژه بیش از ۱٫۸ مگابایت است؛ تصاویر را کوچک‌تر کنید." }, 413);
    }
    await writeBuilderSetting(env, BUILDER_DRAFT_KEY, serialized);
    return json({ ok: true, elements: project.elements.length });
  }

  if (path === "/api/builder/publish" && method === "POST") {
    const draft = await readBuilderSetting(env, BUILDER_DRAFT_KEY);
    if (!draft) return json({ error: "ابتدا پیش‌نویس را ذخیره کنید." }, 409);
    const project = normalizeBuilderProject(safeJson(draft, null));
    if (!project) return json({ error: "پیش‌نویس ذخیره‌شده معتبر نیست." }, 409);
    const publishedAt = now();
    await writeBuilderSetting(env, BUILDER_PUBLISHED_KEY, JSON.stringify(project));
    await writeBuilderSetting(env, BUILDER_PUBLISHED_AT_KEY, publishedAt);
    return json({ ok: true, published_at: publishedAt });
  }

  if (path === "/api/builder/unpublish" && method === "POST") {
    await env.DB.prepare("DELETE FROM settings WHERE setting_key = ?")
      .bind(BUILDER_PUBLISHED_KEY).run();
    await env.DB.prepare("DELETE FROM settings WHERE setting_key = ?")
      .bind(BUILDER_PUBLISHED_AT_KEY).run();
    return json({ ok: true });
  }

  if (path === "/api/admin" && method === "GET") {
    return json(await adminData(env));
  }

  if (path === "/api/settings" && method === "POST") {
    const body = await readBody(request);
    const allowed = ["phone", "address", "description", "logo", "site_title", "working_hours"];
    for (const key of allowed) {
      if (typeof body[key] === "string") {
        await env.DB.prepare(
          `INSERT INTO settings(setting_key, setting_value) VALUES(?, ?)
           ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value`
        ).bind(key, text(body[key], 2000)).run();
      }
    }
    return json({ ok: true });
  }

  if (path === "/api/services" && method === "POST") {
    const body = await readBody(request);
    const title = text(body.title, 120);
    if (!title) return json({ error: "عنوان خدمت الزامی است." }, 400);

    const values = [
      title,
      text(body.description, 2000),
      text(body.image_url ?? body.image, 500),
      integer(body.sort_order),
      body.is_active === false || body.is_active === 0 ? 0 : 1,
    ];

    if (integer(body.id) > 0) {
      await env.DB.prepare(
        "UPDATE services SET title=?, description=?, image_url=?, sort_order=?, is_active=? WHERE id=?"
      ).bind(...values, integer(body.id)).run();
    } else {
      await env.DB.prepare(
        "INSERT INTO services(title, description, image_url, sort_order, is_active) VALUES(?, ?, ?, ?, ?)"
      ).bind(...values).run();
    }
    return json({ ok: true });
  }

  if (path.startsWith("/api/services/") && method === "DELETE") {
    await env.DB.prepare("DELETE FROM services WHERE id = ?")
      .bind(integer(path.split("/").pop(), -1)).run();
    return json({ ok: true });
  }

  if (path === "/api/gallery" && method === "POST") {
    const body = await readBody(request);
    const image = text(body.image, 500);
    if (!image) return json({ error: "آدرس تصویر الزامی است." }, 400);
    await env.DB.prepare(
      "INSERT INTO gallery(image, caption) VALUES(?, ?)"
    ).bind(image, text(body.caption, 200)).run();
    return json({ ok: true });
  }

  if (path.startsWith("/api/gallery/") && method === "DELETE") {
    await env.DB.prepare("DELETE FROM gallery WHERE id = ?")
      .bind(integer(path.split("/").pop(), -1)).run();
    return json({ ok: true });
  }

  if (path === "/api/categories" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT * FROM categories ORDER BY sort_order, id"
    ).all();
    return json({ categories: rows.results || [] });
  }

  if (path === "/api/categories" && method === "POST") {
    const body = await readBody(request);
    const title = text(body.title, 120);
    const slug = text(body.slug, 140).toLowerCase();
    if (!title || !/^[a-z0-9-]{2,140}$/.test(slug)) {
      return json({ error: "عنوان و شناسه انگلیسی معتبر دسته‌بندی الزامی است." }, 400);
    }

    const values = [
      title,
      slug,
      text(body.description, 1000),
      text(body.image_url, 500),
      integer(body.sort_order),
      body.is_active === false || body.is_active === 0 ? 0 : 1,
    ];

    try {
      if (integer(body.id) > 0) {
        await env.DB.prepare(
          `UPDATE categories SET title=?, slug=?, description=?, image_url=?,
           sort_order=?, is_active=? WHERE id=?`
        ).bind(...values, integer(body.id)).run();
      } else {
        await env.DB.prepare(
          `INSERT INTO categories(title, slug, description, image_url, sort_order, is_active, created_at)
           VALUES(?, ?, ?, ?, ?, ?, ?)`
        ).bind(...values, now()).run();
      }
    } catch {
      return json({ error: "این شناسه دسته‌بندی قبلاً استفاده شده است." }, 409);
    }
    return json({ ok: true });
  }

  if (path.startsWith("/api/categories/") && method === "DELETE") {
    const id = integer(path.split("/").pop(), -1);
    const used = await env.DB.prepare(
      "SELECT id FROM products WHERE category_id = ? LIMIT 1"
    ).bind(id).first();
    if (used) return json({ error: "ابتدا محصولات این دسته‌بندی را به دسته دیگری منتقل کنید." }, 409);
    await env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }

  if (path === "/api/products" && method === "GET") {
    const rows = await env.DB.prepare(
      `SELECT p.*, c.title AS category_title
       FROM products p LEFT JOIN categories c ON c.id = p.category_id
       ORDER BY p.id DESC`
    ).all();
    return json({
      products: (rows.results || []).map((row) => ({
        ...row,
        specifications: safeJson(row.specifications_json),
      })),
    });
  }

  if (path === "/api/products" && method === "POST") {
    const body = await readBody(request);
    const title = text(body.title, 180);
    const slug = text(body.slug, 160).toLowerCase();
    if (!title || !/^[a-z0-9-]{2,160}$/.test(slug)) {
      return json({ error: "عنوان و شناسه انگلیسی معتبر محصول الزامی است." }, 400);
    }

    const price = integer(body.price_toman, -1);
    const stock = integer(body.stock_quantity, -1);
    const categoryId = body.category_id ? integer(body.category_id, -1) : null;
    if (price < 0 || stock < 0 || (categoryId !== null && categoryId < 1)) {
      return json({ error: "قیمت، موجودی یا دسته‌بندی معتبر نیست." }, 400);
    }

    const specifications = JSON.stringify(safeJson(body.specifications, {}));
    const values = [
      title,
      text(body.description, 5000),
      text(body.price ?? String(price), 80),
      text(body.image_url, 500),
      body.is_active === false || body.is_active === 0 ? 0 : 1,
      categoryId,
      slug,
      text(body.sku, 80),
      specifications,
      price,
      Math.max(0, integer(body.compare_at_price_toman)),
      stock,
      body.is_featured ? 1 : 0,
    ];

    try {
      let productId = integer(body.id);
      if (productId > 0) {
        await env.DB.prepare(
          `UPDATE products SET title=?, description=?, price=?, image_url=?, is_active=?,
           category_id=?, slug=?, sku=?, specifications_json=?, price_toman=?,
           compare_at_price_toman=?, stock_quantity=?, is_featured=?, updated_at=?
           WHERE id=?`
        ).bind(...values, now(), productId).run();
      } else {
        const result = await env.DB.prepare(
          `INSERT INTO products(title, description, price, image_url, is_active,
           category_id, slug, sku, specifications_json, price_toman,
           compare_at_price_toman, stock_quantity, is_featured, created_at, updated_at)
           VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(...values, now(), now()).run();
        productId = result.meta?.last_row_id;
      }

      if (Array.isArray(body.images) && productId) {
        await env.DB.prepare("DELETE FROM product_images WHERE product_id = ?")
          .bind(productId).run();
        for (let index = 0; index < Math.min(body.images.length, 12); index++) {
          const image = body.images[index];
          const imageUrl = text(typeof image === "string" ? image : image.image_url, 500);
          if (!imageUrl) continue;
          await env.DB.prepare(
            "INSERT INTO product_images(product_id, image_url, alt_text, sort_order) VALUES(?, ?, ?, ?)"
          ).bind(productId, imageUrl, text(typeof image === "string" ? "" : image.alt_text, 200), index).run();
        }
      }
    } catch {
      return json({ error: "ذخیره محصول انجام نشد؛ شناسه یا کد کالا احتمالاً تکراری است." }, 409);
    }
    return json({ ok: true });
  }

  if (path.startsWith("/api/products/") && method === "DELETE") {
    const id = integer(path.split("/").pop(), -1);
    await env.DB.prepare("DELETE FROM products WHERE id = ?").bind(id).run();
    return json({ ok: true });
  }

  if (path === "/api/customers" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT id, full_name, phone, email, created_at, updated_at FROM customers ORDER BY id DESC LIMIT 500"
    ).all();
    return json({ customers: rows.results || [] });
  }

  if (path === "/api/orders" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT * FROM orders ORDER BY id DESC LIMIT 500"
    ).all();
    return json({ orders: rows.results || [] });
  }

  if (path.startsWith("/api/orders/") && method === "GET") {
    const id = integer(path.split("/").pop(), -1);
    const order = await env.DB.prepare(
      "SELECT * FROM orders WHERE id = ?"
    ).bind(id).first();
    if (!order) return json({ error: "سفارش پیدا نشد." }, 404);
    const items = await env.DB.prepare(
      "SELECT * FROM order_items WHERE order_id = ? ORDER BY id"
    ).bind(id).all();
    const payments = await env.DB.prepare(
      "SELECT id, provider, reference_id, amount_toman, status, created_at FROM payments WHERE order_id = ? ORDER BY id DESC"
    ).bind(id).all();
    return json({ order, items: items.results || [], payments: payments.results || [] });
  }

  if (path.startsWith("/api/orders/") && method === "POST") {
    const id = integer(path.split("/").pop(), -1);
    const body = await readBody(request);
    const allowedStatuses = ["pending", "processing", "shipped", "completed", "cancelled"];
    const allowedPayments = ["unpaid", "pending", "paid", "failed", "refunded"];
    if (!allowedStatuses.includes(body.status) || !allowedPayments.includes(body.payment_status)) {
      return json({ error: "وضعیت سفارش یا پرداخت معتبر نیست." }, 400);
    }
    await env.DB.prepare(
      "UPDATE orders SET status=?, payment_status=?, updated_at=? WHERE id=?"
    ).bind(body.status, body.payment_status, now(), id).run();
    return json({ ok: true });
  }

  if (path === "/api/payments/create" && method === "POST") {
    return json({
      error: "درگاه پرداخت هنوز انتخاب و پیکربندی نشده است.",
      payment_ready: false,
    }, 501);
  }

  if (path === "/api/password" && method === "POST") {
    const body = await readBody(request);
    const password = String(body.password || "");
    const currentPassword = String(body.current_password || "");
    if (password.length < 12) {
      return json({ error: "رمز جدید باید حداقل ۱۲ نویسه باشد." }, 400);
    }
    const admin = await env.DB.prepare(
      "SELECT id, password_hash, salt FROM admins LIMIT 1"
    ).first();
    if (!admin) return json({ error: "حساب مدیر پیدا نشد." }, 404);
    if ((await passwordHash(currentPassword, admin.salt)) !== admin.password_hash) {
      return json({ error: "رمز فعلی نادرست است." }, 403);
    }

    const salt = hex(random(16));
    const hash = await passwordHash(password, salt);
    await env.DB.prepare(
      "UPDATE admins SET password_hash=?, salt=? WHERE id=?"
    ).bind(hash, salt, admin.id).run();
    await env.DB.prepare("DELETE FROM admin_sessions").run();

    return json({ ok: true }, 200, {
      "set-cookie": sessionCookie("", 0, secureCookie),
    });
  }

  if (path === "/api/pages" && method === "GET") {
    const rows = await env.DB.prepare(
      "SELECT id, slug, title, content FROM pages ORDER BY id"
    ).all();
    return json({ pages: rows.results || [] });
  }

  if (path === "/api/pages" && method === "POST") {
    const body = await readBody(request);
    const slug = text(body.slug, 120).toLowerCase();
    const title = text(body.title, 180);
    if (!/^[a-z0-9-]{2,120}$/.test(slug) || !title) {
      return json({ error: "عنوان و شناسه صفحه معتبر الزامی است." }, 400);
    }
    try {
      await env.DB.prepare(
        `INSERT INTO pages(slug, title, content) VALUES(?, ?, ?)
         ON CONFLICT(slug) DO UPDATE SET title=excluded.title, content=excluded.content`
      ).bind(slug, title, text(body.content, 20000)).run();
    } catch {
      return json({ error: "ذخیره صفحه انجام نشد." }, 400);
    }
    return json({ ok: true });
  }

  if (path === "/api/upload" && method === "POST") {
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File) || file.size < 1 || file.size > 600 * 1024) {
      return json({ error: "برای استفاده از فضای رایگان، تصویر باید حداکثر ۶۰۰ کیلوبایت باشد." }, 400);
    }
    const allowedTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
    if (!allowedTypes.has(file.type)) return json({ error: "فرمت تصویر پشتیبانی نمی‌شود." }, 400);
    const key = `${Date.now()}-${hex(random(12))}`;
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!hasValidImageSignature(file.type, bytes)) {
      return json({ error: "محتوای فایل با فرمت تصویر اعلام‌شده مطابقت ندارد." }, 400);
    }
    const dataUrl = `data:${file.type};base64,${toBase64(bytes)}`;
    await env.DB.prepare(
      "INSERT INTO settings(setting_key, setting_value) VALUES(?, ?)"
    ).bind(`media:${key}`, dataUrl).run();
    return json({ key, url: `/media/${key}` });
  }

  return json({ error: "مسیر API پیدا نشد." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (
      url.protocol === "http:"
      && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    ) {
      return Response.redirect(`https://${url.host}${url.pathname}${url.search}`, 308);
    }
    try {
      if (url.pathname.startsWith("/api/")) {
        return await api(request, env, url);
      }

      if (url.pathname.startsWith("/media/")) {
        const key = decodeURIComponent(url.pathname.slice("/media/".length));
        if (!/^[a-zA-Z0-9-]{8,100}$/.test(key)) return new Response("Not found", { status: 404 });
        const row = await env.DB.prepare(
          "SELECT setting_value FROM settings WHERE setting_key = ?"
        ).bind(`media:${key}`).first();
        const match = row?.setting_value?.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
        if (!match) return new Response("Not found", { status: 404 });
        const binary = atob(match[2]);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return new Response(bytes, {
          headers: {
            "content-type": match[1],
            // Media keys are random and immutable; long caching reduces repeat D1 reads.
            "cache-control": "public, max-age=31536000, immutable",
            "x-content-type-options": "nosniff",
          },
        });
      }

      return env.ASSETS.fetch(request);
    } catch (error) {
      return json({ error: "خطای داخلی سرور. تنظیمات دیتابیس D1 را بررسی کنید." }, 500);
    }
  },
};
