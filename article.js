
/* The JSON is untrusted content: render all editorial fields as plain text. */
"use strict";
(() => {
  const el = id => document.getElementById(id);
  function status(title, detail, retry = false) {
    el("article").hidden = true;
    el("status").hidden = false;
    el("status-title").textContent = title;
    el("status-detail").textContent = detail;
    el("retry").hidden = !retry;
  }
  function displayDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("date");
    const date = new Date(value + "T12:00:00Z");
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error("date");
    return new Intl.DateTimeFormat("fr-BE", {dateStyle: "long", timeZone: "Europe/Brussels"}).format(date);
  }
  function imageURL(value) {
    if (typeof value !== "string" || !value || /[\s\u0000-\u001f]/.test(value)) return null;
    try {
      const url = new URL(value);
      return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
    } catch { return null; }
  }
  async function load() {
    const ids = new URLSearchParams(window.location.search).getAll("id");
    if (ids.length !== 1 || !/^[1-9]\d*$/.test(ids[0]) || !Number.isSafeInteger(Number(ids[0]))) {
      status("Lien d’annonce invalide", "Le lien doit contenir un identifiant d’annonce valide.");
      return;
    }
    status("Chargement de l’annonce…", "Nous préparons votre lecture.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let items;
    try {
      const response = await fetch("./news.json", {signal: controller.signal, cache: "no-cache", credentials: "omit"});
      if (!response.ok) throw new Error("http");
      items = await response.json();
    } catch {
      status("Actualités indisponibles", "Impossible de charger les annonces. Vérifiez votre connexion et réessayez.", true);
      return;
    } finally { clearTimeout(timeout); }
    if (!Array.isArray(items)) {
      status("Données indisponibles", "Le fichier des annonces est illisible. Réessayez plus tard.", true);
      return;
    }
    const matches = items.filter(item => item && Number.isSafeInteger(item.id) && item.id === Number(ids[0]));
    if (!matches.length) {
      status("Annonce introuvable", "Cette annonce n’existe pas ou n’est plus disponible.");
      return;
    }
    const item = matches[0];
    try {
      if (matches.length !== 1 || ["titre", "description", "categorie"].some(key => typeof item[key] !== "string" || !item[key].trim())) throw new Error("fields");
      const date = displayDate(item.publicationDate);
      el("title").textContent = item.titre;
      el("description").textContent = item.description;
      el("category").textContent = item.categorie;
      el("date").textContent = date;
      el("date").dateTime = item.publicationDate;
      document.title = item.titre + " · Cookies Studio";
      const cover = el("cover");
      cover.hidden = true;
      cover.removeAttribute("src");
      cover.onload = () => { cover.hidden = false; };
      cover.onerror = () => { cover.hidden = true; cover.removeAttribute("src"); };
      const src = imageURL(item.imageUrl);
      if (src) cover.src = src;
      el("status").hidden = true;
      el("article").hidden = false;
    } catch {
      status("Annonce indisponible", "Le contenu de cette annonce est incomplet ou invalide.");
    }
  }
  el("retry").addEventListener("click", load);
  load();
})();
