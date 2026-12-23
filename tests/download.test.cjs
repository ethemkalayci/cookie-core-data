const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const script = require("node:fs").readFileSync(require.resolve("../download.js"), "utf8");
const root = "https://github.com/ethemkalayci/cookie-core/releases/";
const name = "CookieCore-Setup-2.1.3-x64.exe";
const url = root + "download/v2.1.3/" + name;
async function render(asset, ok = true) {
  const link = { href: root + "latest" };
  const release = { tag_name: "v2.1.3", assets: [{ name, state: "uploaded", size: 1234567, browser_download_url: asset }] };
  await vm.runInNewContext(script, {
    document: { querySelector: id => id === "#setup" ? link : {} },
    AbortSignal, fetch: async () => ({ ok, json: async () => release })
  });
  return link.href;
}
test("Lien de la nouvelle version", async () => assert.equal(await render(url), url));
test("Repli GitHub en cas de quota", async () => assert.equal(await render(url, false), root + "latest"));
test("Refus d’un fichier non officiel", async () => assert.equal(await render("https://example.org/" + name), root + "latest"));
