(() => {
  const allowedColor = (value, fallback) => /^(transparent|#[0-9a-f]{3,8}|rgba?\([0-9.,%\s]+\)|hsla?\([0-9.,%\s]+\)|white|black)$/i.test(String(value || "")) ? value : fallback;
  const imageSource = (value) => {
    const source = String(value || "");
    if (/^\/media\/[a-zA-Z0-9-]{8,100}$/.test(source)) return source;
    try { const url = new URL(source, location.origin); return url.protocol === "https:" ? url.href : ""; } catch { return ""; }
  };
  const links = {
    "nav-home": "/", "nav-services": "#services", "nav-shop": "#products",
    "nav-about": "#about", "nav-contact": "#contact", "nav-cta": "#contact",
    "hero-btn-consult": "#contact", "hero-btn-services": "#services"
  };
  function makeElement(item) {
    const href = links[item.id];
    const node = (item.type === "button" || href) ? document.createElement("a") : document.createElement("div");
    if (href) node.href = href;
    if (item.type === "button" && !href) node.href = "#contact";
    node.setAttribute("aria-label", item.name || item.text || item.type || "جزء صفحه");
    Object.assign(node.style, {
      position: "absolute", left: `${item.x}px`, top: `${item.y}px`,
      width: `${item.w}px`, height: `${item.h}px`, boxSizing: "border-box",
      color: allowedColor(item.color, "#fff"), background: allowedColor(item.bg, "transparent"),
      fontFamily: /^[A-Za-z0-9 ,"'_-]+$/.test(item.fontFamily || "") ? item.fontFamily : "Tahoma, sans-serif",
      fontSize: `${Math.max(6, Math.min(240, Number(item.fontSize) || 20))}px`,
      fontWeight: ["400","500","600","700","800","900"].includes(String(item.weight)) ? String(item.weight) : "700",
      textAlign: ["left","center","right"].includes(item.align) ? item.align : "right",
      borderRadius: item.shape === "circle" ? "50%" : `${Math.max(0, Number(item.radius) || 0)}px`,
      border: `${Math.max(0, Number(item.borderWidth) || 0)}px solid ${allowedColor(item.border, "transparent")}`,
      opacity: String(Math.max(0, Math.min(1, Number(item.opacity ?? 1)))),
      zIndex: String(Math.max(-1000, Math.min(10000, Number(item.z) || 0))),
      display: item.type === "shape" ? "block" : "flex",
      alignItems: "center",
      justifyContent: item.align === "center" ? "center" : item.align === "left" ? "flex-start" : "flex-end",
      padding: item.type === "text" || item.type === "heading" || item.type === "button" ? "2px 4px" : "0",
      lineHeight: "1.3", whiteSpace: "pre-wrap", wordBreak: "break-word",
      textDecoration: "none", overflow: "hidden", cursor: href || item.type === "button" ? "pointer" : "default",
      boxShadow: item.shadow ? "0 8px 22px #0008" : "none"
    });
    if (item.type === "image") {
      const image = document.createElement("img");
      image.src = imageSource(item.src);
      image.alt = item.text || item.name || "تصویر آروین الکترونیک";
      image.loading = "lazy";
      image.decoding = "async";
      image.style.width = "100%"; image.style.height = "100%";
      image.style.objectFit = item.fit === "contain" ? "contain" : "cover";
      node.append(image);
    } else if (item.type === "shape") {
      if (item.shape === "line") node.style.borderRadius = "5px";
    } else {
      node.textContent = item.text || "";
    }
    return node;
  }
  window.renderPublishedArvinBuilder = async function () {
    let response;
    try { response = await fetch("/api/builder/published", { headers: { Accept: "application/json" }, cache: "no-store" }); }
    catch { return false; }
    if (!response.ok) return false;
    const data = await response.json();
    const project = data.project;
    if (!project || !Array.isArray(project.elements) || !project.width || !project.height) return false;

    const width = Math.max(320, Math.min(3840, Number(project.width) || 1440));
    const height = Math.max(400, Math.min(10000, Number(project.height) || 1000));
    const root = document.createElement("div");
    root.id = "published-arvin-builder";
    root.style.cssText = `width:100%;overflow:hidden;background:${allowedColor(project.background, "#04112a")};`;
    const stage = document.createElement("div");
    stage.style.cssText = `position:absolute;top:0;width:${width}px;height:${height}px;background:${allowedColor(project.background, "#04112a")};transform-origin:top left;`;
    const anchors = ["services", "products", "about", "contact"];
    for (const anchor of anchors) {
      const marker = document.createElement("span"); marker.id = anchor;
      marker.style.cssText = "position:absolute;left:0;width:1px;height:1px;";
      marker.style.top = anchor === "services" ? `${Math.round(height*.74)}px` : anchor === "products" ? `${Math.round(height*.82)}px` : anchor === "about" ? `${Math.round(height*.9)}px` : `${height-2}px`;
      stage.append(marker);
    }
    for (const item of [...project.elements].filter(item => !item.hidden).sort((a,b) => (Number(a.z)||0)-(Number(b.z)||0))) {
      if (!item || !["text","heading","button","image","shape"].includes(item.type)) continue;
      stage.append(makeElement(item));
    }
    const outer = document.createElement("div");
    outer.style.cssText = `position:relative;width:100%;height:${height}px;overflow:hidden;`;
    outer.append(stage); root.append(outer);
    document.body.replaceChildren(root);
    document.body.style.margin = "0";
    document.body.style.background = allowedColor(project.background, "#04112a");
    const fit = () => {
      const scale = Math.min(1, window.innerWidth / width);
      const scaledWidth = width * scale;
      stage.style.left = `${Math.max(0, (window.innerWidth - scaledWidth)/2)}px`;
      stage.style.transform = `scale(${scale})`;
      outer.style.height = `${height * scale}px`;
    };
    fit(); window.addEventListener("resize", fit, { passive:true });
    return true;
  };
})();
