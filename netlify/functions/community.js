import { groupStore, json, readSession } from "./_lib.js";

const prefix = "reflections/";
const read = (store, key) => store.get(key, { type: "json" });

export default async function community(req, context, stores) {
  const user = readSession(req);
  if (!user) return json({ error: "login" }, 401);
  const store = stores?.groups ?? groupStore();
  const member = await read(store, "membership/" + user.id);
  const code = member?.code;
  if (req.method === "POST") {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "json" }, 415);
    const body = await req.json().catch(() => null);
    const visibility = body?.visibility;
    let key, post;
    if (body?.action === "create") {
      const text = typeof body.text === "string" && body.text.trim();
      if (!text || text.length > 2000) return json({ error: "text" }, 400);
      const at = Date.now();
      key = prefix + at + "-" + crypto.randomUUID();
      post = { author: user.id, name: user.name || "HIM", text, at };
    } else {
      if (!["visibility", "delete"].includes(body?.action) || typeof body.id !== "string" ||
          !/^\d{13}-[a-f0-9-]{36}$/.test(body.id)) return json({ error: "action" }, 400);
      key = prefix + body.id;
      post = await read(store, key);
      if (!post || post.author !== user.id) return json({ error: "missing" }, 404);
      if (body.action === "delete") {
        await store.delete(key);
        return json({ ok: true });
      }
    }
    if (!["all", "group", "private"].includes(visibility)) return json({ error: "visibility" }, 400);
    if (visibility === "group" && (!code || body.code !== code)) return json({ error: "group" }, 409);
    await store.setJSON(key, { ...post, visibility, code: visibility === "group" ? code : null });
    return json({ ok: true });
  }
  if (req.method !== "GET") return json({ error: "method" }, 405);

  const before = new URL(req.url).searchParams.get("before");
  const { blobs } = await store.list({ prefix });
  const keys = blobs.map(b => b.key).filter(k => !before || k < prefix + before).sort().reverse();
  const page = keys.slice(0, 30);
  const posts = await Promise.all(page.map(async key => {
    const post = await read(store, key);
    if (!post) return null;
    const mine = post.author === user.id;
    const sameGroup = code && code === post.code;
    if (!mine && post.visibility !== "all" && !(post.visibility === "group" && sameGroup)) return null;
    const { name, text, at, visibility } = post;
    return { id: key.slice(prefix.length), name, text, at, visibility, mine,
      previousGroup: mine && visibility === "group" && !sameGroup };
  }));
  const info = code && await read(store, "groups/" + code);
  return json({ posts: posts.filter(Boolean), group: info ? { code, name: info.name } : null,
    next: keys.length > page.length ? page.at(-1).slice(prefix.length) : null });
}
