
"use strict";
(() => {
  const grid = document.getElementById("news-grid");
  const status = document.getElementById("news-status");
  const message = document.getElementById("news-message");
  const retry = document.getElementById("news-retry");
  function node(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }
  function valid(item) {
    if (!item || !Number.isSafeInteger(item.id) || item.id <= 0) return false;
    if (["titre", "description", "categorie"].some(key => typeof item[key] !== "string" || !item[key].trim())) return false;
    if (typeof item.publicationDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.publicationDate)) return false;
    const date = new Date(item.publicationDate + "T12:00:00Z");
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === item.publicationDate;
  }
  function card(item) {
    const article = node("article", "news-card");
    try {
      const url = new URL(item.imageUrl);
      if (url.protocol === "https:" && !url.username && !url.password && !/[\s\u0000-\u001f]/.test(item.imageUrl)) {
        const image = node("img", "news-image");
        image.alt = "";
        image.loading = "lazy";
        image.referrerPolicy = "no-referrer";
        image.onerror = () => image.remove();
        image.src = url.href;
        article.append(image);
      }
    } catch { /* Images are optional. */ }
    const content = node("div", "news-content");
    content.append(node("p", "news-category", item.categorie), node("h3", "news-title", item.titre), node("p", "news-description", item.description));
    const bottom = node("div", "news-bottom");
    const date = node("time", "news-date", new Intl.DateTimeFormat("fr-BE", {timeZone:"Europe/Brussels"}).format(new Date(item.publicationDate + "T12:00:00Z")));
    date.dateTime = item.publicationDate;
    const link = node("a", "read", "Lire la suite →");
    link.href = "news/article.html?id=" + item.id;
    link.setAttribute("aria-label", "Lire : " + item.titre);
    bottom.append(date, link);
    content.append(bottom);
    article.append(content);
    return article;
  }
  async function load() {
    retry.hidden = true;
    retry.disabled = true;
    status.hidden = false;
    message.textContent = "Chargement des actualités…";
    grid.replaceChildren();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    try {
      const response = await fetch("news/news.json", {signal:controller.signal, cache:"no-cache", credentials:"omit"});
      if (!response.ok) throw new Error("http");
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error("format");
      const ids = new Set();
      const news = items.filter(item => {
        if (!valid(item) || ids.has(item.id)) return false;
        ids.add(item.id);
        return true;
      }).sort((a, b) => b.publicationDate.localeCompare(a.publicationDate) || b.id - a.id);
      if (items.length && !news.length) throw new Error("content");
      grid.replaceChildren(...news.map(card));
      message.textContent = "Aucune actualité pour le moment. Revenez bientôt !";
      status.hidden = news.length > 0;
    } catch {
      message.textContent = "Impossible de charger les actualités. Vérifiez votre connexion et réessayez.";
      retry.hidden = false;
    } finally { clearTimeout(timeout); retry.disabled = false; }
  }
  retry.addEventListener("click", load);
  load();
})();
