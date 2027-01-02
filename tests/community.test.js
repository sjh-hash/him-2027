import test from "node:test";
import assert from "node:assert/strict";
import profile from "../netlify/functions/profile.js";
import community from "../netlify/functions/community.js";
import { sessionCookie } from "../netlify/functions/_lib.js";

test("reflection audiences and author controls", async t => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const data = new Map();
  const groups = {
    get: key => data.get(key),
    setJSON: (key, value) => data.set(key, value),
    delete: key => data.delete(key),
    list: ({prefix}) => ({blobs: [...data.keys()].filter(k => k.startsWith(prefix)).map(key => ({key}))})
  };
  async function request(id, body, status = 200, query = "") {
    const cookie = id ? sessionCookie({id, name:id, photo:"https://k.kakaocdn.net/photo.jpg"}).split(";")[0] : "";
    const response = await community(new Request("https://example.org/api/community" + query, {
      method: body ? "POST" : "GET", body: JSON.stringify(body),
      headers: {cookie, "content-type":"application/json"}
    }), {}, {groups, progress:groups});
    assert.equal(response.status, status);
    return response.json();
  }
  const posts = async id => (await request(id)).posts;
  const groupPosts = async id => (await request(id, undefined, 200, "?scope=group")).posts;
  const archive = async id => {
    const cookie = sessionCookie({id,name:id}).split(";")[0];
    const res = await profile(new Request("https://example.org/api/profile?archive=1", {headers:{cookie}}), {}, {groups,progress:groups});
    return (await res.json()).posts;
  };
  const others = async id => (await posts(id)).filter(post => !post.mine);
  await request(null, undefined, 401);
  const create = {action:"create", text:"my reflection", visibility:"private"};
  await request("a", {...create, text:" "}, 400);
  await request("a", {...create, visibility:"group", code:"A"}, 409);
  await request("a", {...create, visibility:"bad"}, 400);
  await request("a", {...create, reference:{book:0, chapter:51}}, 400);
  await request("a", {...create, reference:{book:0, chapter:2}});
  const [{id}] = await archive("a");
  assert.deepEqual(await posts("a"), []);
  assert.deepEqual(await groupPosts("a"), []);
  assert.deepEqual(await archive("b"), []);
  assert.deepEqual(await others("b"), []);
  const change = {action:"visibility", id, visibility:"all"};
  await request("b", change, 404);
  await request("a", change);
  const locked = await request("b");
  assert.equal(locked.unlocked, false);
  assert.deepEqual(locked.posts, []);
  await request("b", create);
  assert.equal((await request("b")).unlocked, true);
  assert.equal((await others("b"))[0].text, create.text);
  const published = (await others("b"))[0];
  assert.equal(published.photo, "https://k.kakaocdn.net/photo.jpg");
  const latest = "https://k.kakaocdn.net/latest.jpg";
  data.set("kakao-photo:a", {photo:latest});
  assert.equal((await others("b"))[0].photo, latest);
  data.set("kakao-photo:a", {photo:""});
  assert.equal((await others("b"))[0].photo, "");
  assert.deepEqual(published.reference, {book:0, chapter:2});
  const edit = {action:"edit", id, visibility:"private", text:"revised", reference:{book:18, chapter:150}};
  await request("b", edit, 404);
  await request("a", {...edit, text:" "}, 400);
  await request("a", {...edit, reference:{book:18, chapter:151}}, 400);
  assert.equal((await others("b"))[0].text, create.text);
  await request("a", edit);
  assert.deepEqual(await others("b"), []);
  const revised = (await archive("a"))[0];
  assert.equal(revised.text, edit.text);
  assert.equal(revised.at, published.at);
  assert.deepEqual(revised.reference, edit.reference);
  for (const user of ["a","b"]) data.set("membership/" + user, {code:"A"});
  data.set("membership/c", {code:"B"});
  await request("a", {...change, visibility:"group", code:"B"}, 409);
  await request("a", {...change, visibility:"group", code:"A"});
  assert.deepEqual(await posts("a"), []);
  assert.deepEqual(await posts("b"), []);
  assert.deepEqual((await groupPosts("a")).map(p=>p.id), [id]);
  assert.deepEqual((await groupPosts("b")).map(p=>p.id), [id]);
  assert.deepEqual(await groupPosts("c"), []);
  const own = (await archive("b"))[0];
  await request("b", {action:"delete", id:own.id});
  assert.deepEqual((await request("b")).posts, []);
  assert.equal((await request("b")).unlocked, false);
  await request("c", create);
  assert.deepEqual(await others("c"), []);
  data.set("membership/a", {code:"B"});
  assert.deepEqual(await others("c"), []);
  assert.deepEqual(await groupPosts("c"), []);
  assert.deepEqual(await groupPosts("a"), []);
  assert.ok((await archive("a"))[0].previousGroup);
  data.delete("membership/b");
  await request("b", create);
  assert.deepEqual(await others("b"), []);
  await request("a", {...change, visibility:"private"});
  assert.deepEqual(await groupPosts("a"), []);
  assert.deepEqual(await posts("a"), []);
  await request("b", {action:"delete",id}, 404);
  await request("a", {action:"delete",id});
  assert.deepEqual(await posts("a"), []);
  await request("b", {action:"delete", id:(await archive("b"))[0].id});
  await request("c", {action:"delete", id:(await archive("c"))[0].id});
  for (let i=0; i<31; i++) await request("a", {...create,visibility:"all"});
  const first = await request("a");
  assert.equal(first.posts.length, 30);
  const last = await request("a", undefined, 200, "?before=" + first.next);
  assert.equal(last.posts.length, 1);
  assert.equal(last.next, null);
  data.clear();
  let now = Date.parse("2027-07-01T06:59:59Z");
  t.mock.method(Date, "now", () => now);
  await request("a", {...create, visibility:"all", text:"yesterday"});
  await request("b", create);
  assert.equal((await request("b")).unlocked, true);
  const old = (await archive("b"))[0];
  assert.equal((await request("b")).resetsAt, now + 1000);
  now += 1000;
  assert.deepEqual(await posts("a"), []);
  assert.deepEqual(await posts("b"), []);
  await request("a", {...create, visibility:"all", text:"today"});
  const reset = await request("b");
  assert.equal(reset.unlocked, false);
  assert.deepEqual(reset.posts, []);
  await request("b", {...edit, id:old.id});
  assert.equal((await request("b")).unlocked, false);
  await request("b", create);
  assert.deepEqual((await others("b")).map(p => p.text), ["today"]);
  assert.deepEqual((await request("b", undefined, 200, "?before=" + old.id)).posts, []);
  now = Date.parse("2027-03-14T08:00:00Z");
  assert.equal((await request("b")).resetsAt, now + 23 * 3600000);
  now = Date.parse("2027-11-07T07:00:00Z");
  assert.equal((await request("b")).resetsAt, now + 25 * 3600000);
});
