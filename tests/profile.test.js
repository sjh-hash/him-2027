import test from "node:test";
import assert from "node:assert/strict";
import profile from "../netlify/functions/profile.js";
import { sessionCookie } from "../netlify/functions/_lib.js";

function setup() {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const data = new Map();
  const db = {
    get: key => data.get(key),
    set: (key,value) => data.set(key,value),
    setJSON: (key,value) => data.set(key,value),
    delete: key => data.delete(key),
    list: ({prefix}) => ({blobs:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})
  };
  async function request(id, query="", body, status=200, method=body?"POST":"GET") {
    const cookie = id ? sessionCookie({id,name:id}).split(";")[0] : "";
    const req = new Request("https://example.org/api/profile"+query, {
      method, headers:{cookie,"content-type":method==="PUT"?"image/png":"application/json"},
      body:method==="PUT"?body:JSON.stringify(body)
    });
    const res = await profile(req,{}, {groups:db,progress:db});
    assert.equal(res.status,status);
    return res.headers.get("content-type")==="image/png" ? res.arrayBuffer() : res.json();
  }
  return {data,request};
}

test("archive, saved images and lamb themes stay scoped to the signed-in account", async () => {
  const {request,data} = setup();
  await request(null,"",undefined,401);
  data.set("reflections/1700000000000-a",{author:"a",at:1700000000000,text:"older",visibility:"private"});
  for(let i=0;i<60;i++) data.set("reflections/"+(1750000000000+i)+"-b",{author:"b",text:"other"});
  const page = await request("a","?archive=1");
  assert.deepEqual(page.posts,[]);
  assert.ok(page.next);
  const older = await request("a","?archive=1&before="+page.next);
  assert.deepEqual(older.posts.map(p=>p.text),["older"]);
  await request("a","",{action:"theme",month:9});
  assert.equal((await request("a","?theme=1")).month,9);
  assert.equal((await request("b","?theme=1")).month,0);
  const path="?card=1799100000000-0-1-1-woori";
  const png=Uint8Array.from([137,80,78,71,13,10,26,10]);
  await request("a",path,png,200,"PUT");
  await request("b",path,undefined,404);
  await request("b",path,undefined,200,"DELETE");
  assert.deepEqual(new Uint8Array(await request("a",path)),png);
  await request("a",path,undefined,200,"DELETE");
  assert.deepEqual((await request("a")).cards,[]);
});

test("friend requests require a shared group and acceptance by the other member", async () => {
  const {data,request}=setup();
  const ask={action:"request",target:"b"};
  data.set("membership/a",{code:"1"});
  await request("a","",ask,409);
  data.set("membership/b",{code:"1"});
  await request("a","",ask);
  await request("a","",{action:"accept",target:"b"},409);
  assert.equal((await request("b")).friends[0].state,"received");
  await request("b","",{action:"accept",target:"a"});
  data.delete("membership/b");
  assert.equal((await request("a")).friends[0].state,"friend");
  assert.deepEqual((await request("c")).friends,[]);
  await request("b","",{action:"remove",target:"a"});
  assert.deepEqual((await request("a")).friends,[]);
});
