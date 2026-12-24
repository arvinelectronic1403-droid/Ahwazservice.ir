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

function sessionCookie(token, maxAge = 28800) {
  return `arvin_session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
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

function toBase64(bytes) {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function publicData(env) {
  const [settings, services, gallery, categories, products] = await Promise.all([
    env.DB.prepare("SELECT setting_key, setting_value FROM settings").all(),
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

  if (path === "/api/public" && method === "GET") {
    return json(await publicData(env));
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
    await env.DB.prepare(
      "INSERT INTO admins(username, password_hash, salt) VALUES(?, ?, ?)"
    ).bind(username, hash, salt).run();
    return json({ ok: true });
  }

  if (path === "/api/login" && method === "POST") {
    const body = await readBody(request);
    const username = text(body.username, 30);
    const password = String(body.password || "");
    const admin = await env.DB.prepare(
      "SELECT id, password_hash, salt FROM admins WHERE username = ?"
    ).bind(username).first();

    if (!admin || (await passwordHash(password, admin.salt)) !== admin.password_hash) {
      return json({ error: "نام کاربری یا رمز عبور اشتباه است." }, 401);
    }

    const token = hex(random(32));
    const expiresAt = Date.now() + 8 * 60 * 60 * 1000;
    await env.DB.prepare(
      "INSERT INTO admin_sessions(token_hash, expires_at) VALUES(?, ?)"
    ).bind(await digest(token), expiresAt).run();

    return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
  }

  if (path === "/api/logout" && method === "POST") {
    const token = getCookie(request, "arvin_session");
    if (token) {
      await env.DB.prepare(
        "DELETE FROM admin_sessions WHERE token_hash = ?"
      ).bind(await digest(token)).run();
    }
    return json({ ok: true }, 200, {
      "set-cookie": sessionCookie("", 0),
    });
  }

  if (!(await isAdmin(request, env))) {
    return json({ error: "ابتدا وارد پنل مدیریت شوید." }, 401);
  }

  if (path === "/api/admin" && method === "GET") {
    return json(await adminData(env));
  }

  if (path === "/api/settings" && method === "POST") {
    const body = await readBody(request);
    const allowed = [
      "phone",
      "address",
      "description",
      "logo",
      "site_title",
      "working_hours",
      "hero_title",
      "hero_intro",
    ];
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
    if (password.length < 12) {
      return json({ error: "رمز جدید باید حداقل ۱۲ نویسه باشد." }, 400);
    }
    const admin = await env.DB.prepare("SELECT id FROM admins LIMIT 1").first();
    if (!admin) return json({ error: "حساب مدیر پیدا نشد." }, 404);

    const salt = hex(random(16));
    const hash = await passwordHash(password, salt);
    await env.DB.prepare(
      "UPDATE admins SET password_hash=?, salt=? WHERE id=?"
    ).bind(hash, salt, admin.id).run();
    await env.DB.prepare("DELETE FROM admin_sessions").run();

    return json({ ok: true }, 200, {
      "set-cookie": sessionCookie("", 0),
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
    const dataUrl = `data:${file.type};base64,${toBase64(bytes)}`;
    await env.DB.prepare(
      "INSERT INTO settings(setting_key, setting_value) VALUES(?, ?)"
    ).bind(`media:${key}`, dataUrl).run();
    return json({ key, url: `/media/${key}` });
  }

  return json({ error: "مسیر API پیدا نشد." }, 404);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

async function injectHtml(response, pathname, env) {
  if (
    (pathname !== "/" && pathname !== "/index.html") ||
    !response.headers.get("content-type")?.includes("text/html")
  ) {
    return response;
  }

  const [settings, html] = await Promise.all([
    env.DB.prepare(
      "SELECT setting_key, setting_value FROM settings WHERE setting_key IN (?, ?, ?)"
    ).bind("hero_title", "hero_intro", "description").all(),
    response.text(),
  ]);
  const values = Object.fromEntries(
    (settings.results || []).map((row) => [row.setting_key, row.setting_value])
  );
  let output = html;

  const heroTitle = typeof values.hero_title === "string" ? values.hero_title.trim() : "";
  if (heroTitle) {
    const lines = heroTitle
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 6);
    if (lines.length) {
      const heading = lines.length === 1
        ? escapeHtml(lines[0])
        : `${escapeHtml(lines[0])}<br><em>${lines.slice(1).map(escapeHtml).join("<br>")}</em>`;
      output = output.replace(/<h1[^>]*>[\s\S]*?<\/h1>/i, `<h1>${heading}</h1>`);
    }
  }

  const introRaw = typeof values.hero_intro === "string" ? values.hero_intro.trim() : "";
  const intro = introRaw || (typeof values.description === "string" ? values.description : "");
  if (intro) {
    output = output.replace(
      /(<p id="intro"[^>]*>)[\s\S]*?(<\/p>)/i,
      (_match, opening, closing) => `${opening}${escapeHtml(intro)}${closing}`
    );
  }

  const headers = new Headers(response.headers);
  headers.delete("content-length");
  headers.delete("etag");
  headers.delete("content-encoding");
  headers.set("cache-control", "no-store");
  return new Response(output, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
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
          headers: { "content-type": match[1], "cache-control": "public, max-age=86400" },
        });
      }

      return injectHtml(
        await env.ASSETS.fetch(request),
        new URL(request.url).pathname,
        env
      );
    } catch (error) {
      return json({ error: "خطای داخلی سرور. تنظیمات دیتابیس D1 را بررسی کنید." }, 500);
    }
  },
};
