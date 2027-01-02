import test from "node:test";
import assert from "node:assert/strict";
import leaderboard from "../netlify/functions/leaderboard.js";
import { sessionCookie } from "../netlify/functions/_lib.js";

test("global streaks require login and omit private progress and account identifiers", async () => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  const url = "https://example.org/api/leaderboard";
  assert.equal((await leaderboard(new Request(url))).status, 401);
  const cookie = sessionCookie({ id: "a", name: "Alice" }).split(";")[0];
  const progress = {
    list({prefix}) {
      assert.equal(prefix, "user:");
      return { blobs: [{key:"user:a"}, {key:"user:b"}] };
    },
    get(key) {
      return { settings: {name:key === "user:a" ? "Alice" : "Bob"}, meta:{notes:"secret"}, marks:{}, streak:4 };
    }
  };
  const res = await leaderboard(new Request(url, {headers:{cookie}}), {}, {progress});
  const {people} = await res.json();
  assert.deepEqual(people.sort((a,b) => a.name.localeCompare(b.name)), [
    {name:"Alice", photo:"", me:true, streak:4},
    {name:"Bob", photo:"", me:false, streak:4}
  ]);
});
