import test from "node:test";
import assert from "node:assert/strict";
import { sessionCookie } from "../netlify/functions/_lib.js";

function memoryStore() {
  const map = new Map();
  return {
    get: key => map.get(key),
    setJSON: (key, value) => map.set(key, value),
    delete: key => map.delete(key),
    list: ({ prefix }) => ({ blobs: [...map.keys()].filter(key => key.startsWith(prefix)).map(key => ({ key })) })
  };
}

import forum from "../netlify/functions/forum.js";

test("questions and replies hide authors and allow only owner deletion", async () => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const stores = {groups:memoryStore()};
  async function call(id, body, thread="", status=200) {
    const cookie = id ? sessionCookie({id,name:"Real Name"}).split(";")[0] : "";
    const res = await forum(new Request("https://example.org/api/forum" + (thread ? "?thread="+thread : ""), {
      method:body ? "POST":"GET", headers:{cookie,"Content-Type":"application/json"}, body:body ? JSON.stringify(body) : undefined
    }), {}, stores);
    assert.equal(res.status,status);
    return res.json();
  }
  await call(null,null,"",401);
  await call("a",{action:"create",text:"   "},"",400);
  await call("a",{action:"create",text:"Question"});
  const [q] = (await call("b")).items;
  assert.deepEqual(q,{id:q.id,text:"Question",mine:false});
  delete process.env.PASTOR_KAKAO_ID;
  await call("b",{action:"create",text:"Reply"},q.id,403);
  process.env.PASTOR_KAKAO_ID = "b";
  await call("a",{action:"create",text:"Fake",canReply:true},q.id,403);
  stores.groups.setJSON("forum/replies/"+q.id+"/legacy",{owner:"a",text:"Old"});
  assert.deepEqual((await call("a",null,q.id)).items,[]);
  assert.equal((await call("a",null,q.id)).canReply,false);
  assert.equal((await call("b",null,q.id)).canReply,true);
  await call("b",{action:"create",text:"Reply"},q.id);
  const [r] = (await call("a",null,q.id)).items;
  assert.deepEqual(r,{id:r.id,text:"Reply",mine:false});
  await call("b",{action:"delete",id:q.id},"",404);
  await call("a",{action:"delete",id:q.id});
  await call("b",null,q.id,404);
  assert.deepEqual((await call("a")).items,[]);
});
