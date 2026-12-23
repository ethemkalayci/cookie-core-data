import {test} from "node:test";
import assert from "node:assert/strict";
import {github,validate,article} from "../studio/github.js";
const row={id:1,titre:"Annonce",categorie:"Annonce",publicationDate:"2026-12-23",url:article+"1",description:"Bonjour",imageUrl:""};
test("Refus des liens non HTTPS et des modpacks sans archive",()=>{
  assert.throws(()=>validate("news",{...row,url:"http://example.org"},null,true));
  assert.throws(()=>validate("instances",{id:1,name:"Exemple",modpackVersion:"1",minecraftVersion:"1.20",modLoader:"VANILLA"},null,true));
});
test("Publication atomique et conflit avec le PC", async t=>{
  const head="a".repeat(40);
  const routes=[];
  let modified=true;
  t.mock.method(globalThis,"fetch",async (address,options)=>{
    const u=new URL(address);
    assert.equal(u.origin,"https://api.github.com");
    const path=u.pathname.split("/cookie-core-data")[1];
    routes.push([path,options.method,options.body && JSON.parse(options.body)]);
    let data={sha:"commit"};
    if(path==="/git/ref/heads/main") data={object:{sha:head}};
    if(path.startsWith("/contents/")){
      const file=path.endsWith("counter.json") ? {lastId:1} : path.includes("/news/") ? [{...row,titre:modified?"PC":row.titre}] : [];
      data={encoding:"base64",content:Buffer.from(JSON.stringify(file)).toString("base64")};
    }
    if(path==="/git/commits/"+head)data={tree:{sha:"base"}};
    return Response.json(data);
  });
  const api=github("unused-test-value");
  const change={kind:"news",original:row,row:{...row,titre:"Mobile"}};
  await assert.rejects(api.publish(change),/a changé/);
  assert.ok(routes.every(r=>r[1]==="GET"));
  modified=false;
  await api.publish(change);
  assert.equal(routes.find(r=>r[0]==="/git/trees")[2].base_tree,"base");
  assert.deepEqual(routes.at(-1),["/git/refs/heads/main","PATCH",{sha:"commit",force:false}]);
});
