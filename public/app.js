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

const isPlaceholder = (value) => !value || /x{3,}|آدرس دفتر خود را وارد کنید/i.test(value);

function renderServices(services) {
  const list = document.getElementById("services-list");
  if (!services.length) {
    list.innerHTML = '<p class="empty-state">خدماتی برای نمایش ثبت نشده است.</p>';
    return;
  }

  list.innerHTML = services.map((service, index) => {
    const image = imageURL(service.image_url || service.image);
    return `<article class="service-card">
      ${image ? `<img src="${escapeHTML(image)}" alt="" loading="lazy" decoding="async">` : ""}
      <span class="service-number">${String(index + 1).padStart(2, "0")}</span>
      <h3>${escapeHTML(service.title)}</h3>
      <p>${escapeHTML(service.description)}</p>
    </article>`;
  }).join("");
}

function renderGallery(gallery) {
  const list = document.getElementById("gallery-list");
  const items = gallery.map((item) => ({
    ...item,
    src: imageURL(item.image),
  })).filter((item) => item.src);

  if (!items.length) {
    list.innerHTML = '<p class="empty-state">تصاویر نمونه‌کارها پس از ثبت در پنل مدیریت نمایش داده می‌شوند.</p>';
    return;
  }

  list.innerHTML = items.map((item) => `<figure class="project-card">
    <img src="${escapeHTML(item.src)}" alt="${escapeHTML(item.caption || "تصویر گالری آروین الکترونیک")}" loading="lazy" decoding="async">
    ${item.caption ? `<figcaption>${escapeHTML(item.caption)}</figcaption>` : ""}
  </figure>`).join("");
}

function renderProducts(products, phone) {
  const section = document.getElementById("products");
  const list = document.getElementById("products-list");
  if (!products.length) {
    section.hidden = true;
    return;
  }

  section.hidden = false;
  list.innerHTML = products.slice(0, 8).map((product) => {
    const image = imageURL(product.image_url);
    const price = Number(product.price_toman);
    const priceLabel = Number.isFinite(price) && price > 0
      ? `${new Intl.NumberFormat("fa-IR").format(price)} تومان`
      : "برای اطلاع از قیمت تماس بگیرید";
    const contactHref = phone ? `tel:${encodeURIComponent(phone.replace(/[^\d+]/g, ""))}` : "#contact";

    return `<article class="product-card">
      <div class="product-photo">${image
        ? `<img src="${escapeHTML(image)}" alt="${escapeHTML(product.title)}" loading="lazy" decoding="async">`
        : '<span>تصویر محصول ثبت نشده</span>'}</div>
      <div class="product-info">
        <h3>${escapeHTML(product.title)}</h3>
        <p>${escapeHTML(product.description)}</p>
        <span class="product-price">${escapeHTML(priceLabel)}</span>
        <a href="${escapeHTML(contactHref)}">استعلام و مشاوره <span aria-hidden="true">←</span></a>
      </div>
    </article>`;
  }).join("");
}

function setContact(settings) {
  const phone = String(settings.phone || "").trim();
  const address = String(settings.address || "").trim();
  const hours = String(settings.working_hours || "").trim();
  const hasPhone = !isPlaceholder(phone);
  const hasAddress = !isPlaceholder(address);

  if (hasPhone) {
    const phoneLink = document.getElementById("phone");
    phoneLink.textContent = phone;
    phoneLink.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
    document.getElementById("phone-row").hidden = false;
    document.getElementById("quick-call").href = phoneLink.href;
    document.getElementById("quick-call").hidden = false;
  }
  if (hasAddress) {
    document.getElementById("address").textContent = address;
    document.getElementById("address-row").hidden = false;
  }
  if (hours) {
    document.getElementById("working-hours").textContent = hours;
    document.getElementById("hours-row").hidden = false;
  }
  document.getElementById("contact-empty").hidden = hasPhone || hasAddress || Boolean(hours);
}

function setBrand(settings) {
  const title = String(settings.site_title || "").trim();
  if (title) {
    document.title = `${title} | راهکارهای امنیت و زیرساخت`;
    document.querySelectorAll(".brand strong").forEach((brandTitle) => {
      brandTitle.textContent = title;
    });
  }

  const logo = imageURL(settings.logo);
  if (!logo) return;
  document.querySelectorAll(".brand").forEach((brand) => {
    const image = document.createElement("img");
    image.src = logo;
    image.alt = "لوگوی آروین الکترونیک";
    image.width = 42;
    image.height = 42;
    image.className = "brand-logo";
    const mark = brand.querySelector(".brand-mark");
    if (mark) mark.replaceWith(image);
  });
}

async function loadPublicContent() {
  if (typeof window.renderPublishedArvinBuilder === "function") {
    const rendered = await window.renderPublishedArvinBuilder();
    if (rendered) return;
  }
  const response = await fetch("/api/public", { headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("بارگذاری اطلاعات سایت انجام نشد.");
  const data = await response.json();
  const settings = data.settings || {};
  const description = String(settings.description || "").trim();

  if (description) {
    document.getElementById("intro").textContent = description;
    document.getElementById("about-description").textContent = description;
  }
  setBrand(settings);
  setContact(settings);
  renderServices(Array.isArray(data.services) ? data.services : []);
  renderGallery(Array.isArray(data.gallery) ? data.gallery : []);
  renderProducts(Array.isArray(data.products) ? data.products : [], settings.phone || "");
}

const menuToggle = document.getElementById("menu-toggle");
const primaryNav = document.getElementById("primary-nav");
menuToggle.addEventListener("click", () => {
  const expanded = menuToggle.getAttribute("aria-expanded") === "true";
  menuToggle.setAttribute("aria-expanded", String(!expanded));
  menuToggle.setAttribute("aria-label", expanded ? "باز کردن منو" : "بستن منو");
  primaryNav.classList.toggle("is-open", !expanded);
});
primaryNav.addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    menuToggle.setAttribute("aria-expanded", "false");
    menuToggle.setAttribute("aria-label", "باز کردن منو");
    primaryNav.classList.remove("is-open");
  }
});

loadPublicContent().catch((error) => {
  console.error(error);
});
