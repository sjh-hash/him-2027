import { cleanPhoto, progressStore, groupStore, json, readSession } from "./_lib.js";

const chapterCounts = [50,40,27,36,34,24,21,4,31,24,22,25,29,36,10,13,10,42,150,31,12,8,66,52,5,48,12,14,3,9,1,4,7,3,3,3,2,14,4,28,16,24,21,28,16,16,13,6,6,4,4,5,3,6,4,3,1,13,5,5,3,5,1,1,1,22];
// Use one calendar day for the whole community, including daylight saving changes.
const calendar = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" });
// Find the next Pacific midnight even on 23- and 25-hour days.
function nextMidnight(now, today) {
  let low = now, high = now + 26 * 3600000;
  while (high - low > 1) {
    const mid = Math.floor((low + high) / 2);
    if (calendar.format(mid) === today) low = mid;
    else high = mid;
  }
  return high;
}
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
      const at = Date.now();
      key = prefix + at + "-" + crypto.randomUUID();
      post = { author: user.id, name: user.name || "HIM", at };
    } else {
      if (!["visibility", "edit", "delete"].includes(body?.action) || typeof body.id !== "string" ||
          !/^\d{13}-[a-f0-9-]{36}$/.test(body.id)) return json({ error: "action" }, 400);
      key = prefix + body.id;
      post = await read(store, key);
      if (!post || post.author !== user.id) return json({ error: "missing" }, 404);
      if (body.action === "delete") {
        await store.delete(key);
        return json({ ok: true });
      }
    }
    if (body.action === "create" || body.action === "edit") {
      const text = typeof body.text === "string" && body.text.trim();
      if (!text || text.length > 2000) return json({ error: "text" }, 400);
      const ref = body.reference === undefined ? post.reference : body.reference;
      if (ref != null && (!Number.isInteger(ref.book) || !chapterCounts[ref.book] ||
          !Number.isInteger(ref.chapter) || ref.chapter < 1 || ref.chapter > chapterCounts[ref.book]))
        return json({ error: "reference" }, 400);
      const reference = ref == null ? null : { book: ref.book, chapter: ref.chapter };
      post = { ...post, text, photo: user.photo, reference };
    }
    if (!["all", "group", "private"].includes(visibility)) return json({ error: "visibility" }, 400);
    if (visibility === "group" && (!code || body.code !== code)) return json({ error: "group" }, 409);
    await store.setJSON(key, { ...post, visibility, code: visibility === "group" ? code : null });
    return json({ ok: true });
  }
  if (req.method !== "GET") return json({ error: "method" }, 405);

  const before = new URL(req.url).searchParams.get("before");
  const { blobs } = await store.list({ prefix });
  const now = Date.now();
  const today = calendar.format(now);
  const todaysKeys = blobs.map(b => b.key)
    .filter(key => calendar.format(Number(key.slice(prefix.length, prefix.length + 13))) === today)
    .sort().reverse();
  const keys = todaysKeys.filter(k => !before || k < prefix + before);
  const page = keys.slice(0, 30);
  // Check the full day independently of the feed cursor. Reuse reads on this page.
  const cache = new Map();
  const lookup = key => {
    if (!cache.has(key)) cache.set(key, read(store, key));
    return cache.get(key);
  };
  let unlocked = false;
  for (let i = 0; i < todaysKeys.length && !unlocked; i += 30) {
    const batch = await Promise.all(todaysKeys.slice(i, i + 30).map(lookup));
    unlocked = batch.some(post => post?.author === user.id && calendar.format(post.at) === today);
  }
  const profiles = new Map();
  const posts = await Promise.all(page.map(async key => {
    const post = await lookup(key);
    if (!post || calendar.format(post.at) !== today) return null;
    const mine = post.author === user.id;
    if (!mine && !unlocked) return null;
    const sameGroup = code && code === post.code;
    if (!mine && post.visibility !== "all" && !(post.visibility === "group" && sameGroup)) return null;
    const { name, text, at, visibility } = post;
    // Posts written before profile photos were included have no snapshot.
    if (post.photo === undefined && !mine && !profiles.has(post.author)) {
      profiles.set(post.author, read(stores?.progress ?? progressStore(), "user:" + post.author)
        .then(profile => cleanPhoto(profile?.photo)).catch(() => ""));
    }
    const photo = mine ? user.photo : post.photo ?? await profiles.get(post.author);
    return { id: key.slice(prefix.length), name, photo, text, at, visibility, mine, reference: post.reference ?? null,
      previousGroup: mine && visibility === "group" && !sameGroup };
  }));
  const info = code && await read(store, "groups/" + code);
  return json({ unlocked, resetsAt: nextMidnight(now, today), posts: posts.filter(Boolean), group: info ? { code, name: info.name } : null,
    next: unlocked && keys.length > page.length ? page.at(-1).slice(prefix.length) : null });
}
