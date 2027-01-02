import test from "node:test";
import assert from "node:assert/strict";
import group from "../netlify/functions/group.js";
import community from "../netlify/functions/community.js";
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

test("signed-in accounts only see their current group's streaks", async () => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const stores = { groups: memoryStore(), progress: memoryStore() };
  async function request(id, change, status = 200) {
    const cookie = id ? sessionCookie({ id, name: id }).split(";")[0] : "";
    const req = new Request("https://example.org/api/group", {
      method: change ? "POST" : "GET",
      headers: { cookie, "Content-Type": "application/json" },
      body: JSON.stringify(change)
    });
    const res = await group(req, {}, stores);
    assert.equal(res.status, status);
    return res.json();
  }
  await request(null, undefined, 401);
  stores.groups.setJSON("board", { old: { name: "legacy" } });
  assert.deepEqual(await request("a"), { group: null, people: [] });
  await request("a", { action: "create", name: "  " }, 400);
  const a = await request("a", { action: "create", name: "사랑순" });
  const b = await request("b", { action: "create", name: "은혜순" });
  assert.match(a.group.code, /^[A-HJ-NP-Z2-9]{8}$/);
  assert.notEqual(a.group.code, b.group.code);
  await request("c", { action: "join", code: "invalid" }, 404);
  const join = code => ({ action: "join", code: code.toLowerCase() });
  stores.groups.setJSON("groups/ABCDEF012345", { name: "Existing group" });
  assert.equal((await request("legacy", join("ABCD-EF01-2345"))).group.name, "Existing group");
  await request("other", join("ABCDEF012"), 404);
  await Promise.all(["c","d"].map(id => request(id, join(a.group.code.slice(0, 4) + "-" + a.group.code.slice(4)))));
  stores.progress.setJSON("user:c", { streak: 9, meta: { notes: "private" } });
  stores.progress.setJSON("kakao-photo:c", {photo:"https://k.kakaocdn.net/new.jpg"});
  const results = await request("a");
  assert.deepEqual(results.people.map(p => p.id).sort(), ["a","c","d"]);
  assert.equal(results.people.find(p => p.id === "c").streak, 9);
  assert.equal(results.people.find(p => p.id === "c").photo, "https://k.kakaocdn.net/new.jpg");
  assert.ok(!JSON.stringify(results).includes("private"));
  assert.deepEqual((await request("b")).people.map(p => p.id), ["b"]);
  const prayer = {action:"prayer", code:a.group.code, target:"c", text:"Health\nFamily", revision:""};
  await request("b", prayer, 409);
  await request("a", {...prayer, target:"b"}, 409);
  await request("a", prayer);
  const saved = (await request("c")).people.find(p => p.me).prayer;
  assert.equal(saved.text, prayer.text);
  assert.equal(saved.editor, "a");
  await request("c", prayer, 409);
  await request("c", {...prayer, revision:saved.revision, text:"Updated"});
  assert.equal((await request("a")).people.find(p => p.id === "c").prayer.text, "Updated");
  assert.ok(!JSON.stringify(await request("b")).includes("Updated"));
  const nudge = target => ({ action: "nudge", target, code: a.group.code });
  await request("a", nudge("a"), 400);
  await request("a", nudge("b"), 409);
  await request("a", { ...nudge("c"), code: b.group.code }, 409);
  assert.ok((await request("a", nudge("c"))).people.find(p => p.id === "c").nudged);
  await request("a", nudge("c"), 429);
  const inbox = async id => (await request(id)).people.filter(p => p.receivedAt).map(p => p.id);
  assert.deepEqual(await inbox("c"), ["a"]);
  assert.deepEqual(await inbox("d"), []);
  await request("c", nudge("a"));
  const realNow = Date.now;
  try {
    const midnight = Date.parse("2027-07-02T07:00:00Z");
    Date.now = () => midnight - 1000;
    assert.equal((await request("d", nudge("c"))).resetsAt, midnight);
    await request("d", nudge("c"), 429);
    Date.now = () => midnight;
    assert.equal((await request("d")).people.find(p => p.id === "c").nudged, false);
    await request("d", nudge("c"));
    await request("d", nudge("c"), 429);
  } finally {
    Date.now = realNow;
  }
  stores.groups.delete("nudges/" + a.group.code + "/d/c");
  stores.groups.setJSON("nudges/" + a.group.code + "/a/c", { at: Date.now() - 86400001 });
  assert.deepEqual(await inbox("c"), []);
  await request("a", nudge("c"));
  await request("c", join(b.group.code), 409);
  await request("c", { action: "leave", code: a.group.code });
  assert.deepEqual(await inbox("a"), []);
  await request("c", join(b.group.code));
  assert.deepEqual((await request("a")).people.map(p => p.id), ["a","d"]);
  assert.equal((await request("b")).people.find(p => p.id === "c").streak, 9);
});

test("switching groups preserves membership and separates session reflections", async () => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const stores = { groups: memoryStore(), progress: memoryStore() };
  async function call(id, action, handler = group, status = 200) {
    const req = new Request("https://example.org/api/test?scope=group", {
      method: action ? "POST" : "GET",
      headers: { cookie: sessionCookie({id, name:id}).split(";")[0], "Content-Type":"application/json" },
      body: JSON.stringify(action)
    });
    const res = await handler(req, {}, stores);
    assert.equal(res.status, status);
    return res.json();
  }
  const first = (await call("a", {action:"create", name:"First"})).group.code;
  const second = (await call("b", {action:"create", name:"Second"})).group.code;
  await call("b", {action:"switch", code:first}, group, 409);
  const both = await call("a", {action:"join", code:second, add:true});
  assert.deepEqual(both.joined.map(g => g.code), [first, second]);
  const reference = {book:0, chapter:6, dayId:"2027-01-03"};
  const post = {action:"create", visibility:"group", text:"Session", code:second, reference};
  await call("a", post, community);
  assert.deepEqual((await call("a", undefined, community)).posts[0].reference, reference);
  await call("a", {action:"switch", code:first});
  assert.deepEqual((await call("a", undefined, community)).posts, []);
  await call("a", post, community, 409);
  assert.equal((await call("b")).people.length, 2);
  assert.equal((await call("a", {action:"leave", code:first})).group.code, second);
  await call("a", {action:"switch", code:first}, group, 409);
});
