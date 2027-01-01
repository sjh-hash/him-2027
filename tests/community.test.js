import test from "node:test";
import assert from "node:assert/strict";
import community from "../netlify/functions/community.js";
import { sessionCookie } from "../netlify/functions/_lib.js";

test("reflection audiences and author controls", async () => {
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
    }), {}, {groups});
    assert.equal(response.status, status);
    return response.json();
  }
  const posts = async id => (await request(id)).posts;
  await request(null, undefined, 401);
  const create = {action:"create", text:"my reflection", visibility:"private"};
  await request("a", {...create, text:" "}, 400);
  await request("a", {...create, visibility:"group", code:"A"}, 409);
  await request("a", {...create, visibility:"bad"}, 400);
  await request("a", {...create, reference:{book:0, chapter:51}}, 400);
  await request("a", {...create, reference:{book:0, chapter:2}});
  const [{id}] = await posts("a");
  assert.deepEqual(await posts("b"), []);
  const change = {action:"visibility", id, visibility:"all"};
  await request("b", change, 404);
  await request("a", change);
  assert.equal((await posts("b"))[0].text, create.text);
  const published = (await posts("b"))[0];
  assert.equal(published.photo, "https://k.kakaocdn.net/photo.jpg");
  assert.deepEqual(published.reference, {book:0, chapter:2});
  const edit = {action:"edit", id, visibility:"private", text:"revised", reference:{book:18, chapter:150}};
  await request("b", edit, 404);
  await request("a", {...edit, text:" "}, 400);
  await request("a", {...edit, reference:{book:18, chapter:151}}, 400);
  assert.equal((await posts("b"))[0].text, create.text);
  await request("a", edit);
  assert.deepEqual(await posts("b"), []);
  const revised = (await posts("a"))[0];
  assert.equal(revised.text, edit.text);
  assert.equal(revised.at, published.at);
  assert.deepEqual(revised.reference, edit.reference);
  for (const user of ["a","b"]) data.set("membership/" + user, {code:"A"});
  data.set("membership/c", {code:"B"});
  await request("a", {...change, visibility:"group", code:"B"}, 409);
  await request("a", {...change, visibility:"group", code:"A"});
  assert.equal((await posts("b")).length, 1);
  assert.deepEqual(await posts("c"), []);
  data.set("membership/a", {code:"B"});
  assert.deepEqual(await posts("c"), []);
  assert.ok((await posts("a"))[0].previousGroup);
  data.delete("membership/b");
  assert.deepEqual(await posts("b"), []);
  await request("a", {...change, visibility:"private"});
  await request("b", {action:"delete",id}, 404);
  await request("a", {action:"delete",id});
  assert.deepEqual(await posts("a"), []);
  for (let i=0; i<31; i++) await request("a", create);
  const first = await request("a");
  assert.equal(first.posts.length, 30);
  const last = await request("a", undefined, 200, "?before=" + first.next);
  assert.equal(last.posts.length, 1);
  assert.equal(last.next, null);
});
