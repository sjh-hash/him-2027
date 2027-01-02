import { groupStore, json, readSession } from "./_lib.js";

const valid = id => typeof id === "string" && /^\d{13}-[a-f0-9-]{36}$/.test(id);
const read = (db, key) => db.get(key, {type:"json"});

export default async function forum(req, context, stores) {
  const user = readSession(req);
  if (!user) return json({error:"login"}, 401);
  const db = stores?.groups ?? groupStore();
  const query = new URL(req.url).searchParams;
  const thread = query.get("thread");
  if (thread !== null && (!valid(thread) || !await read(db, "forum/questions/" + thread)))
    return json({error:"missing"}, 404);
  const pastorId = process.env.PASTOR_KAKAO_ID?.trim();
  const canReply = !!pastorId && user.id === pastorId;
  // Keep legacy anonymous replies separate from verified pastoral answers.
  const prefix = thread ? "forum/answers/" + thread + "/" : "forum/questions/";
  if (req.method === "POST") {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({error:"json"}, 415);
    if (thread && !canReply) return json({error:"forbidden"}, 403);
    const body = await req.json().catch(() => null);
    if (body?.action === "delete") {
      if (!valid(body.id) || (await read(db, prefix + body.id))?.owner !== user.id)
        return json({error:"missing"}, 404);
      await db.delete(prefix + body.id);
      if (!thread) {
        for (const kind of ["answers","replies"]) {
          const {blobs} = await db.list({prefix:"forum/" + kind + "/" + body.id + "/"});
          await Promise.all(blobs.map(b => db.delete(b.key)));
        }
      }
      return json({ok:true});
    }
    const text = typeof body?.text === "string" && body.text.trim();
    if (body?.action !== "create" || !text || text.length > 1500) return json({error:"text"}, 400);
    const id = Date.now() + "-" + crypto.randomUUID();
    await db.setJSON(prefix + id, {owner:user.id, text});
    return json({ok:true});
  }
  if (req.method !== "GET") return json({error:"method"}, 405);
  const before = query.get("before");
  const {blobs} = await db.list({prefix});
  const ids = blobs.map(b => b.key.slice(prefix.length)).filter(id => !before || id < before).sort().reverse();
  const page = ids.slice(0,20);
  const items = await Promise.all(page.map(async id => {
    const item = await read(db, prefix + id);
    return item && {id, text:item.text, mine:item.owner === user.id};
  }));
  return json({canReply, items:items.filter(Boolean), next:ids.length > page.length ? page.at(-1) : null});
}
