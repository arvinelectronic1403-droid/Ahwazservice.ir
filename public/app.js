(async () => {
  try {
    const response = await fetch("/api/public");
    const data = await response.json();
    const settings = data.settings || {};

    const setText = (id, value, fallback = "") =>
      { const element = document.getElementById(id); if (element) element.textContent = value || fallback; };

    setText("page-title", settings.site_title, "آروین الکترونیک");
    setText("intro", settings.description);
    setText("about-text", settings.about_text);
    setText("contact-text", settings.contact_text);
    setText("address", settings.address);
    setText("working-hours", settings.working_hours);
    setText("location", settings.location);
    setText("email", settings.email);
    setText("phone", settings.phone);
    setText("contact-phone", settings.phone);
    setText("hero-title", settings.hero_title);
    if (settings.hero_title) {
      const heroTitle = document.getElementById("hero-title");
      heroTitle.innerHTML = esc(settings.hero_title).replace(/\n/g, "<br>");
    }

    document.title = settings.site_title || "آروین الکترونیک";
    document.querySelector(".brand-copy small").textContent = settings.brand_subtitle || "گروه فنی مهندسی";
    document.querySelector(".brand-copy strong").textContent = settings.brand_name || "آروین الکترونیک";

    if (settings.logo) {
      document.getElementById("brand").innerHTML =
        `<img src="${settings.logo}" alt="لوگو" style="height:58px;max-width:180px;object-fit:contain">`;
    }

    const phone = String(settings.phone || "").replace(/[^+\d]/g, "");
    for (const id of ["phone-link", "contact-phone", "floating-phone"]) {
      const element = document.getElementById(id);
      if (element) element.href = "tel:" + phone;
    }
    if (settings.email) document.getElementById("email-link").href = "mailto:" + settings.email;

    const icons = ["▦", "⌁", "◉", "⚠"];
    const services = data.services || [];
    document.getElementById("services-list").innerHTML = services.length
      ? services.slice(0, 4).map((item, index) =>
          `<a class="service-card" href="#contact">
            ${item.image ? `<img src="${item.image}" alt="${esc(item.title)}">` : `<div class="card-icon">${icons[index % icons.length]}</div>`}
            <h3>${esc(item.title)}</h3>
          </a>`).join("")
      : icons.map(icon => `<a class="service-card" href="#contact"><div class="card-icon">${icon}</div><h3>خدمات تخصصی</h3></a>`).join("");

    const gallery = data.gallery || [];
    document.getElementById("gallery-list").innerHTML = gallery.length
      ? gallery.map(item => `<img src="${item.image}" alt="${esc(item.caption)}" loading="lazy">`).join("")
      : "<p>تصاویر نمونه‌کارها پس از ثبت در پنل مدیریت نمایش داده می‌شوند.</p>";

    document.querySelector(".menu-toggle").addEventListener("click", () =>
      document.querySelector(".main-nav").classList.toggle("open"));
  } catch (error) {
    console.warn(error);
  }
})();

function esc(value) {
  return String(value || "").replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[character]));
}
