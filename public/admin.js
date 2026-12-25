const $ = (selector) => document.querySelector(selector);

async function api(url, options = {}) {
  const response = await fetch(url, options);
  let data = {};
  try {
    data = await response.json();
  } catch {
    if (!response.ok) throw new Error("پاسخ سرور قابل خواندن نیست.");
  }
  if (!response.ok) {
    const error = new Error(data.error || "خطا در انجام عملیات.");
    error.status = response.status;
    throw error;
  }
  return data;
}

const formData = (form) => Object.fromEntries(new FormData(form));
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}[character]));
const imageURL = (value) => {
  const url = String(value ?? "").trim();
  return url.startsWith("/media/") || /^https:\/\//i.test(url) ? url : "";
};

function message(selector, text) {
  $(selector).textContent = text;
}

async function upload(file) {
  if (!file) return "";
  const allowedTypes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
  if (!allowedTypes.includes(file.type)) {
    throw new Error("فرمت تصویر باید JPEG، PNG، WebP یا GIF باشد.");
  }
  if (file.size < 1 || file.size > 600 * 1024) {
    throw new Error("حجم تصویر باید کمتر از ۶۰۰ کیلوبایت باشد.");
  }
  const data = new FormData();
  data.append("file", file);
  return (await api("/api/upload", { method: "POST", body: data })).url;
}

async function load() {
  const data = await api("/api/admin");
  $("#login").hidden = true;
  $("#dashboard").hidden = false;
  message("#dashboard-msg", "");

  const settings = data.settings || {};
  const settingsForm = $("#settings-form");
  for (const field of ["phone", "address", "description", "logo"]) {
    settingsForm.elements[field].value = settings[field] || "";
  }

  const services = Array.isArray(data.services) ? data.services : [];
  const serviceList = $("#services-admin");
  serviceList.innerHTML = services.length
    ? services.map((service) => `<article class="managed-item">
        <div class="managed-copy">
          <b>${escapeHTML(service.title)}</b>
          <small>${escapeHTML(service.description)}</small>
        </div>
        <div class="managed-actions">
          <button type="button" class="secondary-button edit-service" data-id="${Number(service.id)}">ویرایش</button>
          <button type="button" class="secondary-button danger-button delete-service" data-id="${Number(service.id)}">حذف</button>
        </div>
      </article>`).join("")
    : '<p class="empty-list">هنوز خدمتی ثبت نشده است.</p>';

  serviceList.querySelectorAll(".edit-service").forEach((button) => {
    button.addEventListener("click", () => {
      const service = services.find((item) => Number(item.id) === Number(button.dataset.id));
      if (!service) return;
      const form = $("#service-form");
      form.elements.id.value = service.id;
      form.elements.title.value = service.title || "";
      form.elements.description.value = service.description || "";
      form.elements.image.value = service.image_url || service.image || "";
      form.scrollIntoView({ behavior: "smooth", block: "center" });
      form.elements.title.focus({ preventScroll: true });
    });
  });

  serviceList.querySelectorAll(".delete-service").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!window.confirm("این خدمت حذف شود؟")) return;
      try {
        await api(`/api/services/${button.dataset.id}`, { method: "DELETE" });
        await load();
      } catch (error) {
        message("#dashboard-msg", error.message);
      }
    });
  });

  const gallery = Array.isArray(data.gallery) ? data.gallery : [];
  const galleryList = $("#gallery-admin");
  galleryList.innerHTML = gallery.length
    ? gallery.map((item) => {
      const src = imageURL(item.image);
      if (!src) return "";
      return `<article class="thumb-card">
        <img src="${escapeHTML(src)}" alt="${escapeHTML(item.caption || "تصویر گالری")}" loading="lazy" decoding="async">
        <small>${escapeHTML(item.caption)}</small>
        <button type="button" class="secondary-button danger-button delete-image" data-id="${Number(item.id)}">حذف تصویر</button>
      </article>`;
    }).join("")
    : '<p class="empty-list">هنوز تصویری در گالری ثبت نشده است.</p>';

  galleryList.querySelectorAll(".delete-image").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!window.confirm("این تصویر از گالری حذف شود؟")) return;
      try {
        await api(`/api/gallery/${button.dataset.id}`, { method: "DELETE" });
        await load();
      } catch (error) {
        message("#dashboard-msg", error.message);
      }
    });
  });
}

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(formData(event.currentTarget)),
    });
    window.sessionStorage.setItem("arvin-admin-session", "active");
    await load();
  } catch (error) {
    message("#login-msg", error.message);
  }
});

$("#setup-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/setup", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(formData(event.currentTarget)),
    });
    message("#setup-msg", "حساب مدیر ساخته شد. اکنون وارد شوید.");
  } catch (error) {
    message("#setup-msg", error.message);
  }
});

$("#logout").addEventListener("click", async () => {
  try {
    await api("/api/logout", { method: "POST" });
    window.sessionStorage.removeItem("arvin-admin-session");
    window.location.reload();
  } catch (error) {
    message("#dashboard-msg", error.message);
  }
});

$("#settings-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const logo = form.elements.logoFile.files[0]
      ? await upload(form.elements.logoFile.files[0])
      : form.elements.logo.value;
    await api("/api/settings", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        phone: form.elements.phone.value,
        address: form.elements.address.value,
        description: form.elements.description.value,
        logo,
      }),
    });
    form.elements.logo.value = logo;
    form.elements.logoFile.value = "";
    message("#settings-msg", "اطلاعات سایت ذخیره شد.");
  } catch (error) {
    message("#settings-msg", error.message);
  }
});

$("#service-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const image = form.elements.imageFile.files[0]
      ? await upload(form.elements.imageFile.files[0])
      : form.elements.image.value;
    await api("/api/services", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        id: form.elements.id.value || null,
        title: form.elements.title.value,
        description: form.elements.description.value,
        image,
      }),
    });
    form.reset();
    await load();
    message("#dashboard-msg", "خدمت ذخیره شد.");
  } catch (error) {
    message("#dashboard-msg", error.message);
  }
});

$("#clear-service").addEventListener("click", () => {
  $("#service-form").reset();
});

$("#gallery-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  try {
    const image = await upload(form.elements.file.files[0]);
    await api("/api/gallery", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ image, caption: form.elements.caption.value }),
    });
    form.reset();
    await load();
    message("#dashboard-msg", "تصویر به گالری اضافه شد.");
  } catch (error) {
    message("#dashboard-msg", error.message);
  }
});

$("#password-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("/api/password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(formData(event.currentTarget)),
    });
    message("#password-msg", "رمز تغییر کرد؛ دوباره وارد شوید.");
    window.sessionStorage.removeItem("arvin-admin-session");
    window.setTimeout(() => window.location.reload(), 1200);
  } catch (error) {
    message("#password-msg", error.message);
  }
});

if (window.sessionStorage.getItem("arvin-admin-session") === "active") {
  load().catch((error) => {
    window.sessionStorage.removeItem("arvin-admin-session");
    if (error.status !== 401) message("#login-msg", error.message);
  });
}
