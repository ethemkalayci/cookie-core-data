const prefix = "/repos/ethemkalayci/cookie-core-data";
export const root = "https://ethemkalayci.github.io/cookie-core-data/";
export const article = root + "news/article.html?id=";
const path = k => k + "/" + k + ".json";
const counter = k => k + "/counter.json";
const json = x => JSON.stringify(x, null, 2) + "\n";
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
export function check(ok, msg) { if (!ok) throw Error(msg); }
function https(s) {
  const u = new URL(s);
  check(u.protocol === "https:" && !u.username && !u.password && !/[\s\\<>"]|%(?![\da-f]{2})/i.test(s), "Adresse HTTPS invalide.");
}
export function validate(kind, r, original, publishing) {
  check(["news","instances"].includes(kind) && Number.isInteger(r.id) && r.id > 0 && r.id <= 2147483647,"Identifiant invalide.");
  const news = kind === "news";
  const required = news ? ["titre","categorie","description","publicationDate","url"] : ["name","modpackVersion","minecraftVersion","modLoader"];
  check(required.every(k => typeof r[k] === "string" && r[k].trim()), "Complète les champs obligatoires.");
  const image = news ? r.imageUrl : r.imagePath;
  if (image) {
    https(image);
    check([root+"news/images/",root+"instances/images/"].some(p=>image.startsWith(p)) && !image.includes(".."), "Illustration hors catalogue.");
  }
  if(news) {
    https(r.url);
    check(/^\d{4}-\d{2}-\d{2}$/.test(r.publicationDate) && new Date(r.publicationDate).toISOString().slice(0,10) === r.publicationDate, "Date incorrecte.");
  } else {
    check(["VANILLA","FORGE","NEOFORGE","FABRIC"].includes(r.modLoader) && (r.modLoader==="VANILLA" || r.loaderVersion), "Vérifie le loader et sa version.");
    if(publishing || r.downloadUrl || r.sha256) {
      check(r.downloadUrl && /^[a-f0-9]{64}$/i.test(r.sha256), "Indique le lien du ZIP et son SHA-256 avant publication.");
      https(r.downloadUrl);
    }
    if(original?.downloadUrl && (original.downloadUrl!==r.downloadUrl || original.sha256!==r.sha256))
      check(original.modpackVersion!==r.modpackVersion, "Change la version du modpack pour cette nouvelle archive.");
  }
}
export function github(token) {
  async function api(route, method="GET", body) {
    const res = await fetch("https://api.github.com"+route, {
      method, credentials:"omit", cache:"no-store", redirect:"error", referrerPolicy:"no-referrer",
      headers:{Authorization:"Bearer "+token, Accept:"application/vnd.github+json", ...(body ? {"Content-Type":"application/json"} : {})},
      body: body && JSON.stringify(body), signal:AbortSignal.timeout(60000)
    });
    check(res.ok, ({
      401:"Jeton refusé ou expiré. Reconnecte-toi.",
      403:"GitHub refuse l’accès. Vérifie les droits Contents et le quota de requêtes.",
      404:"Ressource introuvable. Vérifie le dépôt sélectionné dans les permissions.",
      409:"Conflit de publication. Actualise le catalogue.",
      422:"GitHub a refusé la modification. Actualise le catalogue et vérifie ta fiche."
    })[res.status] || "GitHub indisponible ("+res.status+").");
    return res.json();
  }
  const repo=(route,...args)=>api(prefix+route,...args);
  async function authenticate() {
    const account=await api("/user");
    check(account.login==="ethemkalayci", "Ce compte ne gère pas Cookie Core.");
    const project=await repo("");
    check(project.permissions?.push, "Accès au dépôt refusé.");
  }
  async function snapshot() {
    const ref=await repo("/git/ref/heads/main");
    const sha=ref.object.sha;
    check(/^[0-9a-f]{40}$/.test(sha),"Révision GitHub invalide.");
    const read=async file=>{
      const data=await repo("/contents/"+file+"?ref="+sha);
      check(data.encoding==="base64","Catalogue trop volumineux.");
      return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(data.content),c=>c.charCodeAt(0))));
    };
    const load=async kind=>{
      const [rows, count]=await Promise.all([read(path(kind)),read(counter(kind))]);
      check(Array.isArray(rows) && Number.isInteger(count.lastId) && rows.every(r=>Number.isInteger(r.id)) && new Set(rows.map(r=>r.id)).size===rows.length,"Catalogue incohérent.");
      return {rows,last:Math.max(count.lastId,...rows.map(r=>r.id))};
    };
    const [news,instances]=await Promise.all([load("news"),load("instances")]);
    return {sha,news,instances};
  }
  async function publish(draft) {
    const {kind,row,original,hide,picture}=draft;
    check(["news","instances"].includes(kind),"Type incorrect.");
    check(!JSON.stringify(row).includes(token),"Ne publie jamais ton jeton dans le catalogue.");
    if(!hide) validate(kind,row,original,true);
    const current=await snapshot(), group=current[kind];
    const previous=group.rows.find(r=>r.id===row.id) || null;
    check(same(original,previous) && (previous || (!hide && row.id>group.last)), "La fiche ou son numéro a changé. Actualise puis recrée le brouillon.");
    const rows=group.rows.slice();
    if(hide) rows.splice(rows.indexOf(previous),1);
    else if(previous) rows[rows.indexOf(previous)]=row;
    else rows.push(row);
    const file=(path,content)=>({path,mode:"100644",type:"blob",content});
    const tree=[file(path(kind),json(rows)),file(counter(kind),json({lastId:Math.max(group.last,row.id)}))];
    if(picture && !hide) {
      const {name,content}=await encodeImage(new Blob([picture]));
      const imagePath=kind+"/images/"+name;
      check(row[kind==="news"?"imageUrl":"imagePath"]===root+imagePath,"Image modifiée.");
      const blob=await repo("/git/blobs","POST",{content,encoding:"base64"});
      tree.push({path:imagePath,mode:"100644",type:"blob",sha:blob.sha});
    }
    const parent=await repo("/git/commits/"+current.sha);
    const next=await repo("/git/trees","POST",{base_tree:parent.tree.sha,tree});
    const commit=await repo("/git/commits","POST",{message:"Cookie Core • "+kind+" #"+row.id,tree:next.sha,parents:[current.sha]});
    await repo("/git/refs/heads/main","PATCH",{sha:commit.sha,force:false});
    return {...current,sha:commit.sha,[kind]:{rows,last:Math.max(group.last,row.id)}};
  }
  async function archives() {
    const releases=await repo("/releases?per_page=100");
    return releases.filter(r=>!r.draft).flatMap(r=>r.assets).filter(a=>a.state==="uploaded" && /\.zip$/i.test(a.name) && /^sha256:[a-f0-9]{64}$/i.test(a.digest) && a.browser_download_url.startsWith("https://github.com/ethemkalayci/cookie-core-data/releases/download/"));
  }
  return {authenticate,snapshot,publish,archives};
}
export async function encodeImage(file) {
  check(file.size>0 && file.size<5*1024*1024,"Sélectionne un PNG ou JPEG de moins de 5 Mio.");
  const bytes=new Uint8Array(await file.arrayBuffer());
  const jpg=bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  check(jpg || [137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v),"Format attendu PNG ou JPEG.");
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",bytes));
  const name=Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")+(jpg?".jpg":".png");
  let raw="";
  for(let i=0;i<bytes.length;i+=16384) raw+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return {name,content:btoa(raw)};
}
