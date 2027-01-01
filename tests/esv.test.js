import test from "node:test";
import assert from "node:assert/strict";
import esv from "../netlify/functions/esv.js";
import { sessionCookie } from "../netlify/functions/_lib.js";

test("ESV requests require a session and support verse text and chapter audio ranges", async (t) => {
  process.env.SESSION_SECRET = crypto.randomUUID();
  process.env.ESV_API_KEY = crypto.randomUUID();
  const cookie = sessionCookie({ id: "reader" }).split(";")[0];
  const base = "https://example.org/api/esv?";
  const audio = base + "audio=1&q=Genesis%201";
  assert.equal((await esv(new Request(audio))).status, 401);
  t.mock.method(globalThis, "fetch", async (url, { headers }) => {
    assert.equal(url.origin, "https://api.esv.org");
    assert.equal(headers.get("Authorization"), "Token " + process.env.ESV_API_KEY);
    if (url.pathname === "/v3/passage/text/") {
      assert.equal(url.searchParams.get("q"), "John 14:6");
      return Response.json({ passages: ["[6] Example"] });
    }
    assert.equal(url.pathname, "/v3/passage/audio/");
    assert.equal(url.searchParams.get("q"), "Genesis 1");
    assert.equal(headers.get("range"), "bytes=0-2");
    return new Response(new Uint8Array([1, 2, 3]), {
      status: 206,
      headers: { "Content-Type": "audio/mpeg", "Content-Range": "bytes 0-2/10" }
    });
  });
  const text = await esv(new Request(base + "q=John%2014%3A6", { headers: { cookie } }));
  assert.deepEqual(await text.json(), { text: "[6] Example" });
  const result = await esv(new Request(audio, { headers: { cookie, Range: "bytes=0-2" } }));
  assert.equal(result.status, 206);
  assert.equal(result.headers.get("content-range"), "bytes 0-2/10");
  assert.equal(result.headers.get("content-type"), "audio/mpeg");
  assert.deepEqual([...new Uint8Array(await result.arrayBuffer())], [1, 2, 3]);
});
