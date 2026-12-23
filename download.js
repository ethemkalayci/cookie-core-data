"use strict";
(async () => {
  const repo = "ethemkalayci/cookie-core";
  const info = document.querySelector("#version");
  try {
    const response = await fetch("https://api.github.com/repos/" + repo + "/releases/latest", {
      credentials: "omit", cache: "no-cache", signal: AbortSignal.timeout(9000)
    });
    if (!response.ok) throw Error();
    const release = await response.json();
    const version = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1];
    if (!version || release.draft || release.prerelease) throw Error();
    const name = "CookieCore-Setup-" + version + "-x64.exe";
    const url = "https://github.com/" + repo + "/releases/download/v" + version + "/" + name;
    const asset = release.assets.find(a => a.name === name && a.browser_download_url === url && a.state === "uploaded");
    if (!asset) throw Error();
    const link = document.querySelector("#setup");
    link.href = url;
    link.textContent = "Télécharger pour Windows ↓";
    info.textContent = "Version " + version + "  ·  " + Math.ceil(asset.size / 1000000) + " Mo  ·  .exe";
  } catch {
    info.textContent = "Sur GitHub, choisis le fichier CookieCore-Setup qui se termine par .exe.";
  }
})();
