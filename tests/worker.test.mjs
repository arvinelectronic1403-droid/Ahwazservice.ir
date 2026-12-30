
import assert from "node:assert/strict";
import test from "node:test";
import worker, { hasValidImageSignature } from "../src/worker.js";

class TestD1 {
  constructor() {
    this.limits = new Map();
    this.sessions = new Map();
    this.settings = new Map();
  }

  prepare(query) {
    return {
      bind: (...values) => ({
        first: async () => this.first(query, values),
        run: async () => this.run(query, values),
        all: async () => this.all(query, values),
      }),
      all: async () => this.all(query, []),
      first: async () => this.first(query, []),
      run: async () => this.run(query, []),
    };
  }

  async run(query, values) {
    if (query.includes("INSERT INTO settings(setting_key, setting_value)")) {
      this.settings.set(values[0], values[1]);
      return { meta: { changes: 1 } };
    }
    if (query.includes("DELETE FROM settings WHERE setting_key = ?")) {
      const existed = this.settings.delete(values[0]);
      return { meta: { changes: existed ? 1 : 0 } };
    }
    return { meta: { changes: 0 } };
  }

  async all(query, values) {
    if (query.includes("FROM settings")) {
      const allowed = new Set(values);
      return {
        results: [...this.settings.entries()]
          .filter(([key]) => !values.length || allowed.has(key))
          .map(([setting_key, setting_value]) => ({
            setting_key,
            setting_value,
          })),
      };
    }
    return { results: [] };
  }

  async first(query, values) {
    if (query.includes("INSERT INTO admin_rate_limits")) {
      const [key, timestamp, cutoff] = values;
      const current = this.limits.get(key);
      const attempt = !current || current.windowStartedAt <= cutoff
        ? { windowStartedAt: timestamp, attemptCount: 1 }
        : { ...current, attemptCount: current.attemptCount + 1 };

      this.limits.set(key, attempt);

      return {
        window_started_at: attempt.windowStartedAt,
        attempt_count: attempt.attemptCount,
      };
    }

    if (query.includes("SELECT expires_at FROM admin_sessions")) {
      return this.sessions.get(values[0]) || null;
    }

    if (query.includes("SELECT id, password_hash, salt FROM admins")) {
      return null;
    }

    if (query.includes("SELECT setting_value FROM settings")) {
      const value = this.settings.get(values[0]);
      return value ? { setting_value: value } : null;
    }

    return null;
  }
}

function request(path, { method = "GET", body, headers = {} } = {}) {
  const url = `https://example.test${path}`;

  return new Request(url, {
    method,
    headers: {
      Origin: "https://example.test",
      ...headers,
    },
    body,
  });
}

test("image signatures must match their declared MIME type", () => {
  assert.equal(
    hasValidImageSignature("image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff, 0x00])),
    true
  );

  assert.equal(
    hasValidImageSignature(
      "image/png",
      Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    ),
    true
  );

  assert.equal(
    hasValidImageSignature("image/gif", Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])),
    true
  );

  assert.equal(
    hasValidImageSignature("image/webp", Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])),
    true
  );

  assert.equal(
    hasValidImageSignature("image/png", Uint8Array.from([0xff, 0xd8, 0xff])),
    false
  );

  assert.equal(
    hasValidImageSignature("image/gif", Uint8Array.from([0x47, 0x49, 0x46, 0x38, 0x38, 0x61])),
    false
  );
});

test("login attempts are limited per source IP", async () => {
  const env = { DB: new TestD1() };
  const body = JSON.stringify({
    username: "admin",
    password: "guess",
  });

  for (let attempt = 1; attempt <= 10; attempt++) {
    const response = await worker.fetch(
      request("/api/login", {
        method: "POST",
        body,
        headers: {
          "Content-Type": "application/json",
          "CF-Connecting-IP": "192.0.2.1",
        },
      }),
      env
    );

    assert.equal(response.status, 401);
  }

  const limited = await worker.fetch(
    request("/api/login", {
      method: "POST",
      body,
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "192.0.2.1",
      },
    }),
    env
  );

  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
});

test("admin APIs require a session and mutating routes reject foreign origins", async () => {
  const env = { DB: new TestD1() };

  const unauthorized = await worker.fetch(
    request("/api/orders"),
    env
  );

  assert.equal(unauthorized.status, 401);

  const csrf = await worker.fetch(
    new Request("https://example.test/api/logout", {
      method: "POST",
      headers: {
        Origin: "https://attacker.test",
      },
    }),
    env
  );

  assert.equal(csrf.status, 403);
});

test("uploads reject a MIME type that does not match the file signature", async () => {
  const token = "known-session-token";

  const hash = [...new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token)
    )
  )]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  const env = { DB: new TestD1() };

  env.DB.sessions.set(hash, {
    expires_at: Date.now() + 60000,
  });

  const form = new FormData();

  form.append(
    "file",
    new File(
      [Uint8Array.from([0xff, 0xd8, 0xff])],
      "fake.png",
      { type: "image/png" }
    )
  );

  const response = await worker.fetch(
    new Request("https://example.test/api/upload", {
      method: "POST",
      headers: {
        Origin: "https://example.test",
        Cookie: `arvin_session=${token}`,
        "CF-Connecting-IP": "192.0.2.2",
      },
      body: form,
    }),
    env
  );

  assert.equal(response.status, 400);
});

test("valid images upload to and are served from D1 without R2", async () => {
  const token = "known-session-token";

  const hash = [...new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token)
    )
  )]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  const env = { DB: new TestD1() };

  env.DB.sessions.set(hash, {
    expires_at: Date.now() + 60000,
  });

  const png = Uint8Array.from([
    0x89, 0x50, 0x4e, 0x47,
    0x0d, 0x0a, 0x1a, 0x0a,
  ]);

  const form = new FormData();

  form.append(
    "file",
    new File([png], "image.png", {
      type: "image/png",
    })
  );

  const upload = await worker.fetch(
    new Request("https://example.test/api/upload", {
      method: "POST",
      headers: {
        Origin: "https://example.test",
        Cookie: `arvin_session=${token}`,
        "CF-Connecting-IP": "192.0.2.3",
      },
      body: form,
    }),
    env
  );

  assert.equal(upload.status, 200);

  const uploaded = await upload.json();

  assert.ok(uploaded.url.startsWith("/media/"));

  const media = await worker.fetch(
    request(uploaded.url),
    env
  );

  assert.equal(media.status, 200);
  assert.equal(media.headers.get("content-type"), "image/png");

  assert.deepEqual(
    new Uint8Array(await media.arrayBuffer()),
    png
  );
});

test("non-local HTTP requests are redirected to HTTPS", async () => {
  const response = await worker.fetch(
    new Request("http://example.test/admin.html"),
    {}
  );

  assert.equal(response.status, 308);

  assert.equal(
    response.headers.get("location"),
    "https://example.test/admin.html"
  );
});

async function sessionCookieFor(token) {
  const hash = [...new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(token)
    )
  )]
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  return {
    hash,
    cookie: `arvin_session=${token}`,
  };
}

const sampleBuilderProject = {
  name: "صفحه آزمایشی",
  width: 1440,
  height: 1000,
  background: "#04112a",

  elements: [{
    id: "sample-heading",
    name: "تیتر",
    type: "heading",
    x: 10,
    y: 20,
    w: 500,
    h: 80,
    text: "آروین الکترونیک",
    color: "#ffffff",
    bg: "transparent",
    fontSize: 42,
    fontFamily: "Tahoma, Arial, sans-serif",
    weight: "700",
    align: "right",
    radius: 0,
    border: "transparent",
    borderWidth: 0,
    opacity: 1,
    shadow: false,
    src: "",
    fit: "cover",
    locked: false,
    hidden: false,
    z: 1,
    shape: "rect",
  }],
};

test("builder draft endpoints require an authenticated admin session", async () => {
  const env = { DB: new TestD1() };

  const response = await worker.fetch(
    request("/api/builder/draft"),
    env
  );

  assert.equal(response.status, 401);
});

test("builder draft can be saved and loaded by an authenticated admin", async () => {
  const env = { DB: new TestD1() };

  const auth = await sessionCookieFor("builder-test-session");

  env.DB.sessions.set(auth.hash, {
    expires_at: Date.now() + 60000,
  });

  const save = await worker.fetch(
    request("/api/builder/draft", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookie,
      },
      body: JSON.stringify({
        project: sampleBuilderProject,
      }),
    }),
    env
  );

  assert.equal(save.status, 200);
  assert.equal((await save.json()).ok, true);

  const load = await worker.fetch(
    request("/api/builder/draft", {
      headers: {
        Cookie: auth.cookie,
      },
    }),
    env
  );

  assert.equal(load.status, 200);

  const data = await load.json();

  assert.equal(data.project.name, "صفحه آزمایشی");
  assert.equal(data.project.elements.length, 1);
});

test("builder publish is public-readable and can be unpublished by admin", async () => {
  const env = { DB: new TestD1() };

  const auth = await sessionCookieFor("builder-publish-session");

  env.DB.sessions.set(auth.hash, {
    expires_at: Date.now() + 60000,
  });

  const save = await worker.fetch(
    request("/api/builder/draft", {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookie,
      },
      body: JSON.stringify({
        project: sampleBuilderProject,
      }),
    }),
    env
  );

  assert.equal(save.status, 200);

  const publish = await worker.fetch(
    request("/api/builder/publish", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: auth.cookie,
      },
      body: "{}",
    }),
    env
  );

  assert.equal(publish.status, 200);

  const read = await worker.fetch(
    request("/api/builder/published"),
    env
  );

  assert.equal(read.status, 200);

  assert.equal(
    (await read.json()).project.name,
    "صفحه آزمایشی"
  );

  const unpublish = await worker.fetch(
    request("/api/builder/unpublish", {
      method: "POST",
      headers: {
        Cookie: auth.cookie,
      },
      body: "{}",
    }),
    env
  );

  assert.equal(unpublish.status, 200);

  const after = await worker.fetch(
    request("/api/builder/published"),
    env
  );

  assert.equal(after.status, 200);
  assert.equal((await after.json()).project, null);
});

test("public API only exposes approved public settings, never drafts or stored media", async () => {
  const env = { DB: new TestD1() };

  env.DB.settings.set("phone", "061-12345678");
  env.DB.settings.set("site_title", "آروین الکترونیک");

  env.DB.settings.set(
    "page_builder:draft:v1",
    JSON.stringify({ secretDraft: "private" })
  );

  env.DB.settings.set(
    "page_builder:published:v1",
    JSON.stringify({ elements: [] })
  );

  env.DB.settings.set(
    "media:random-image-key",
    "data:image/png;base64,PRIVATE_IMAGE_DATA"
  );

  env.DB.settings.set(
    "internal:secret",
    "must-not-leak"
  );

  const response = await worker.fetch(
    request("/api/public"),
    env
  );

  assert.equal(response.status, 200);

  const data = await response.json();

  assert.deepEqual(data.settings, {
    phone: "061-12345678",
    site_title: "آروین الکترونیک",
  });

  const serialized = JSON.stringify(data);

  assert.equal(
    serialized.includes("PRIVATE_IMAGE_DATA"),
    false
  );

  assert.equal(
    serialized.includes("secretDraft"),
    false
  );

  assert.equal(
    serialized.includes("must-not-leak"),
    false
  );
});
