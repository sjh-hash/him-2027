import { latestPhoto, groupStore, json, progressStore, readSession } from "./_lib.js";

const read = (store, key) => store.get(key, { type: "json" });
const keys = async (store, prefix) => (await store.list({ prefix })).blobs.map(b => b.key.slice(prefix.length));

// Page through old posts without changing the daily Community feed or its unlock rule.
async function archive(store, before, id, code) {
  const all = (await keys(store, "reflections/")).filter(k => !before || k < before).sort().reverse();
  const page = all.slice(0, 60);
  const posts = [];
  for (let i = 0; i < page.length; i += 12) {
    const batch = await Promise.all(page.slice(i, i + 12).map(k => read(store, "reflections/" + k)));
    for (const [j,p] of batch.entries()) {
      if (p?.author === id) posts.push({ id:page[i+j], previousGroup:p.visibility === "group" && p.code !== code, text:p.text, reference:p.reference, at:p.at, visibility:p.visibility });
    }
  }
  return json({ posts, next:all.length > page.length ? page.at(-1) : null });
}

export default async function profile(req, context, stores) {
  const user = readSession(req);
  if (!user) return json({error:"login"}, 401);
  const id = user.id;
  const store = stores?.progress ?? progressStore();
  const query = new URL(req.url).searchParams;
  const prefix = "cards/" + id + "/";
  if (query.has("card")) {
    const card = query.get("card");
    if (!/^\d{13}-\d{1,2}-\d{1,3}-\d{1,3}-(woori|esv)$/.test(card)) return json({error:"card"}, 400);
    if (req.method === "GET") {
      const bytes = await store.get(prefix + card, {type:"arrayBuffer"});
      return bytes ? new Response(bytes, {headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}}) : json({error:"missing"},404);
    }
    if (req.method === "DELETE") {
      await store.delete(prefix + card);
      return json({ok:true});
    }
    if (req.method !== "PUT" || req.headers.get("content-type") !== "image/png") return json({error:"type"},415);
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > 4000000 || ![137,80,78,71,13,10,26,10].every((v,i) => new Uint8Array(bytes)[i] === v))
      return json({error:"image"},400);
    await store.set(prefix + card, bytes);
    return json({ok:true});
  }
  const themeKey = "theme/" + id;
  if (req.method === "GET" && query.has("theme")) return json({month:await read(store,themeKey) || 0});
  const groups = stores?.groups ?? groupStore();
  const member = await read(groups,"membership/" + id);
  if (req.method === "GET" && query.has("archive")) return archive(groups,query.get("before"),id,member?.code);
  if (req.method === "POST") {
    if (req.headers.get("content-type") !== "application/json") return json({error:"type"},415);
    const body = await req.json().catch(() => null);
    if (body?.action === "theme" && Number.isInteger(body.month) && body.month >= 0 && body.month <= 12) {
      await store.setJSON(themeKey,body.month);
      return json({ok:true});
    }
    const target = body?.target;
    if (typeof target !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(target) || target === id) return json({error:"target"},400);
    const key = "friends/" + [id,target].sort().join("/");
    const link = await read(groups,key);
    if (body.action === "request" && !link && member?.code && (await read(groups,"membership/" + target))?.code === member.code) {
      await groups.setJSON(key,{from:id,accepted:false});
    } else if (body.action === "accept" && link?.from === target) {
      await groups.setJSON(key,{from:target,accepted:true});
    } else if (body.action === "remove" && link) {
      await groups.delete(key);
    } else return json({error:"changed"},409);
    return json({ok:true});
  }
  if (req.method !== "GET") return json({error:"method"},405);
  const pairs = (await keys(groups,"friends/")).filter(pair => pair.split("/").includes(id));
  const friends = await Promise.all(pairs.map(async pair => {
    const other = pair.split("/").find(x => x !== id);
    const link = await read(groups,"friends/" + pair);
    if (!link) return null;
    const saved = await read(store,"user:" + other);
    const person = await read(groups,"membership/" + other);
    return {id:other, name:saved?.settings?.name || person?.name || "HIM", photo:await latestPhoto(store, other, () => saved?.photo ?? person?.photo),
      state:link.accepted ? "friend" : link.from === id ? "sent" : "received"};
  }));
  return json({friends:friends.filter(Boolean), cards:(await keys(store,prefix)).sort().reverse(), month:await read(store,themeKey) || 0});
}
