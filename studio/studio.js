import {github,check,validate,root,article,encodeImage} from "./github.js";
const $=id=>document.getElementById(id);
const form=$("edit"), field=name=>form.elements.namedItem(name);
const kinds=["news","instances"];
const title=row=>row.titre || row.name;
let api, db, catalog, drafts=[], tab="news", busy=false, idle, editing, picture, previewUrl, assets=[];
let expires=0;
function node(tag,text,cls="") {
  const el=document.createElement(tag);
  el.textContent=text;
  el.className=cls;
  return el;
}
function status(text="",bad=false) {
  $("status").textContent=text;
  $("status").classList.toggle("bad",bad);
}
function report(error) {
  const msg=error instanceof TypeError ? "Connexion interrompue. Vérifie le catalogue avant de réessayer." : error.message;
  if($("editor").open) $("error").textContent=msg;
  else status(msg,true);
}
async function task(operation) {
  if(busy) return;
  busy=true;
  $("dashboard").inert=form.inert=$("auth").inert=true;
  $("error").textContent="";
  status("Opération en cours…");
  try { await operation(); }
  catch(e) { status(); report(e); }
  finally { busy=false; $("dashboard").inert=form.inert=$("auth").inert=false; }
}
function logout() {
  document.body.hidden=true;
  api=catalog=editing=picture=null;
  $("key").value="";
  location.replace(location.pathname);
}
function active() {
  clearTimeout(idle);
  if(api) {
    if(expires && Date.now() >= expires) return logout();
    expires=Date.now()+30*60*1000;
    idle=setTimeout(logout,30*60*1000);
  }
}
for(const event of ["pointerdown","keydown","input"]) document.addEventListener(event,active);
document.addEventListener("visibilitychange",()=>{
  if (!document.hidden && api && Date.now()>=expires) logout();
});
window.addEventListener("pageshow",e=>{ if(e.persisted && api) logout(); });
$("logout").onclick=logout;
function database() {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open("cookie-core-studio",1);
    request.onupgradeneeded=()=>request.result.createObjectStore("drafts",{keyPath:"key"});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(Error("Active le stockage de Safari pour les brouillons."));
  });
}
function store(method,value) {
  return new Promise((resolve,reject)=>{
    const tx=db.transaction("drafts",method==="getAll"?"readonly":"readwrite");
    const result=tx.objectStore("drafts")[method](value);
    tx.oncomplete=()=>resolve(result.result);
    tx.onabort=()=>reject(Error("Impossible d’enregistrer sur cet appareil. Vérifie l’espace libre."));
  });
}
async function reload() {
  catalog=await api.snapshot();
  drafts=await store("getAll");
  render();
  status("Catalogue actualisé.");
}
$("auth").onsubmit=e=>{
  e.preventDefault();
  task(async()=>{
    const token=$("key").value.trim();
    $("key").value="";
    check(/^github_pat_[A-Za-z0-9_]+$/.test(token),"Utilise un jeton GitHub à permissions limitées.");
    const client=github(token);
    await client.authenticate();
    db=await database();
    api=client;
    active();
    try { await reload(); } catch(e) { api=null; throw e; }
    $("login").hidden=true;
    $("dashboard").hidden=$("logout").hidden=false;
    status();
  });
};
$("refresh").onclick=()=>task(reload);
function switchTab(kind) {
  tab=kind; $("search").value=""; status(); render();
}
for(const button of document.querySelectorAll("[data-tab]")) button.onclick=()=>switchTab(button.dataset.tab);
$("search").oninput=render;
function action(parent,label,fn,cls="") {
  const b=node("button",label,cls);
  b.onclick=fn;
  parent.append(b);
}
function render() {
  const list=$("list");
  list.replaceChildren();
  for(const b of document.querySelectorAll("[data-tab]")) {
    if(b.dataset.tab===tab) b.setAttribute("aria-current","page");
    else b.removeAttribute("aria-current");
    if(b.dataset.tab==="draft") b.textContent="Brouillons ("+drafts.length+")";
  }
  $("add").hidden=tab==="draft";
  $("add").textContent=tab==="news"?"Nouvelle annonce":"Nouveau modpack";
  const entries=tab==="draft"?drafts:catalog[tab].rows.slice().reverse().map(row=>({row,kind:tab,original:row}));
  const query=$("search").value.trim().toLowerCase();
  for(const entry of entries) {
    const {row,kind,hide}=entry;
    const item=kind==="news"?row.categorie+" · "+row.publicationDate.split("-").reverse().join("/"):"Minecraft "+row.minecraftVersion+" · "+row.modLoader+" · v"+row.modpackVersion;
    if(!(title(row)+" "+item).toLowerCase().includes(query)) continue;
    const card=node("article","","box");
    card.append(node("small",hide?"Retrait à publier":item),node("h2",title(row)));
    if(row.description) card.append(node("p",row.description,"excerpt"));
    const buttons=node("div","","actions");
    if(tab==="draft") {
      action(buttons,hide?"Confirmer le retrait":"Publier",()=>publish(entry),"primary");
      if(!hide) action(buttons,"Modifier",()=>edit(entry));
      action(buttons,"Abandonner",()=>discard(entry),"danger");
    } else {
      const draft=drafts.find(d=>d.kind===kind && d.row.id===row.id && d.original);
      if(draft) action(buttons,"Voir le brouillon",()=>switchTab("draft"));
      else {
        action(buttons,"Modifier",()=>edit(entry));
        action(buttons,"Retirer",()=>withdraw(entry),"danger");
      }
    }
    card.append(buttons); list.append(card);
  }
  if(!list.children.length) list.append(node("p",query?"Aucun résultat.":"Aucune fiche pour le moment.","box"));
}
function withdraw(entry) {
  if(!confirm("Préparer le retrait de « "+title(entry.row)+" » ? Il restera à le publier depuis les brouillons.")) return;
  task(()=>save({...entry,key:crypto.randomUUID(),hide:true}));
}
async function save(draft) {
  await store("put",draft);
  drafts=await store("getAll");
  if($("editor").open) $("editor").close();
  switchTab("draft");
  status("Brouillon enregistré sur cet appareil.");
}
function discard(draft) {
  if(!confirm("Supprimer ce brouillon local ?")) return;
  task(async()=>{ await store("delete",draft.key); drafts=await store("getAll"); render(); status(); });
}
function publish(draft) {
  const {kind,row,hide}=draft;
  const address=kind==="news"?row.url:row.downloadUrl;
  if(!hide && kind==="instances" && !(row.downloadUrl && row.sha256)) {
    status("Modifie la fiche pour ajouter une archive et son SHA-256 avant publication.",true);
    return;
  }
  if(!confirm((hide?"Retirer du catalogue public":"Publier pour tous les joueurs")+" ?\n\n"+title(row)+(hide?"\nLes fichiers déjà distribués restent disponibles.":"\n"+(address||"")+(draft.picture?"\nL’image sera publique.":"")))) return;
  task(async()=>{
    catalog=await api.publish(draft);
    await store("delete",draft.key);
    drafts=await store("getAll");
    switchTab(kind);
    status("Modification publiée sur GitHub. Le déploiement du site peut prendre quelques minutes.");
  });
}
$("add").onclick=()=>edit({kind:tab,original:null,row:{}});
$("close").onclick=()=>$("editor").close();
$("editor").oncancel=e=>{ if(busy)e.preventDefault(); };
$("editor").onclose=()=>{
  if(previewUrl) URL.revokeObjectURL(previewUrl);
  editing=picture=previewUrl=null;
};
function preview() {
  if(previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl=picture?URL.createObjectURL(picture):null;
  const src=previewUrl || editing.url;
  $("preview").hidden=$("remove").hidden=!src;
  if(src) $("preview").src=src; else $("preview").removeAttribute("src");
}
$("image").onchange=()=>{
  const selected=$("image").files[0];
  if(selected){ picture=selected; preview(); }
};
$("remove").onclick=()=>{ $("image").value=""; picture=null; editing.url=""; preview(); };
function loader() {
  field("loaderVersion").disabled=field("modLoader").value==="VANILLA";
  field("loaderVersion").required=!field("loaderVersion").disabled;
}
field("modLoader").onchange=loader;
function edit(entry) {
  const {kind,row}=entry;
  const news=kind==="news";
  form.reset(); $("error").textContent="";
  for(const key of kinds) $(key).hidden=$(key).disabled=key!==kind;
  $("heading").textContent=(row.id?"Modifier":"Créer")+(news?" une annonce":" un modpack");
  editing={...entry,url:row[news?"imageUrl":"imagePath"] || ""};
  picture=entry.picture ? new Blob([entry.picture],{type:editing.url.endsWith(".png") ? "image/png" : "image/jpeg"}) : null;
  const values={categorie:"Annonce",publicationDate:new Date().toLocaleDateString("sv-SE"),modpackVersion:"1.0.0",...row};
  for(const f of $(kind).querySelectorAll("[name]")) {
    if(values[f.name]!=null) f.value=values[f.name];
  }
  if(news && row.url===article+row.id) field("url").value="";
  loader(); preview();
  $("editor").showModal(); $("editor").scrollTop=0;
  if(!news) loadArchives();
}
async function loadArchives() {
  const current=editing;
  $("error").textContent="";
  $("archives").replaceChildren(new Option("Lien manuel ou actuel",""));
  try {
    const options=await api.archives();
    if(editing!==current)return;
    assets=options;
    assets.forEach((a,i)=>$("archives").add(new Option(a.name+" · "+Math.ceil(a.size/1e6)+" Mo",String(i))));
  } catch { if(editing===current) $("error").textContent="Archives indisponibles. Le lien manuel reste possible."; }
}
$("reload").onclick=loadArchives;
$("archives").onchange=()=>{
  const asset=assets[$("archives").value];
  if(asset) { field("downloadUrl").value=asset.browser_download_url; field("sha256").value=asset.digest.slice(7); }
};
for(const name of ["downloadUrl","sha256"]) field(name).oninput=()=>{ $("archives").value=""; };
form.onsubmit=e=>{
  e.preventDefault();
  task(async()=>{
    const {original,kind,key}=editing;
    const news=kind==="news";
    const id=editing.row.id || Math.max(catalog[kind].last,...drafts.filter(d=>d.kind===kind).map(d=>d.row.id))+1;
    const row={...original,id};
    for(const f of $(kind).querySelectorAll("[name]")) row[f.name]=f.value.trim();
    if(news && !row.url) row.url=article+id;
    if(!news && row.modLoader==="VANILLA")row.loaderVersion=null;
    row[news?"imageUrl":"imagePath"]=picture?root+kind+"/images/"+(await encodeImage(picture)).name:editing.url;
    validate(kind,row,original,false);
    await save({kind,original,row,picture:picture ? await picture.arrayBuffer() : null,key:key||crypto.randomUUID(),hide:false});
  });
};
if(self!==top) document.body.replaceChildren();
