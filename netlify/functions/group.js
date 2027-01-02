import { randomInt } from "node:crypto";
import { calendar, nextMidnight, latestPhoto, groupStore, json, progressStore, readSession } from "./_lib.js";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const day = 24 * 60 * 60 * 1000;
const prayerKey = (code, id) => `prayers/${code}/${id}`;
const nudgeKey = (code, from, to) => `nudges/${code}/${from}/${to}`;
const read = (store, key) => store.get(key, { type: "json" });

const codesOf = member => member?.codes || (member ? [member.code] : []);

export default async function group(req, context, stores) {
  const user = readSession(req);
  if (!user) return json({ error: "login" }, 401);
  if (!["GET", "POST"].includes(req.method)) return json({ error: "method" }, 405);
  const now = Date.now();
  const today = calendar.format(now);
  const sentToday = record => !!record?.at && calendar.format(record.at) === today;
  const groups = stores?.groups ?? groupStore();
  const progress = stores?.progress ?? progressStore();
  const key = "membership/" + user.id;
  let membership = await read(groups, key);

  const codes = codesOf(membership);
  if (req.method === "POST") {
    if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "json" }, 415);
    const body = await req.json().catch(() => null);
    if (body?.action === "leave") {
      if (!membership || membership.code !== body.code) return json({ error: "changed" }, 409);
      const remaining = codes.filter(c => c !== body.code);
      if (remaining.length) {
        membership = { ...membership, codes: remaining, code: remaining[0] };
        await groups.setJSON(key, membership);
      } else {
        membership = null;
        await groups.delete(key);
      }
      await groups.delete(prayerKey(body.code, user.id));
      await groups.delete("members/" + body.code + "/" + user.id);
    } else if (body?.action === "switch") {
      if (!codes.includes(body.code)) return json({ error: "changed" }, 409);
      membership = { ...membership, code: body.code };
      await groups.setJSON(key, membership);
    } else if (body?.action === "prayer") {
      const {code, target, text, revision} = body;
      if (!membership || membership.code !== code) return json({error:"changed"}, 409);
      if (typeof target !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(target) ||
          typeof text !== "string" || text.length > 2000) return json({error:"invalid"}, 400);
      const member = await read(groups, "membership/" + target);
      if (!codesOf(member).includes(code)) return json({error:"changed"}, 409);
      const prayer = prayerKey(code, target);
      const previous = await read(groups, prayer);
      if ((previous?.revision || "") !== revision) return json({error:"stale"}, 409);
      await groups.setJSON(prayer, {text:text.trim(), editor:user.name, revision:crypto.randomUUID()});
    } else if (body?.action === "nudge") {
      const target = body.target;
      if (!membership || membership.code !== body.code) return json({ error: "changed" }, 409);
      if (typeof target !== "string" || !/^[a-zA-Z0-9_-]{1,80}$/.test(target) || target === user.id)
        return json({ error: "target" }, 400);
      const recipient = await read(groups, "membership/" + target);
      if (!codesOf(recipient).includes(membership.code)) return json({ error: "changed" }, 409);
      const pair = nudgeKey(membership.code, user.id, target);
      const last = await read(groups, pair);
      if (sentToday(last)) return json({ error: "recent" }, 429);
      await groups.setJSON(pair, { at: now });
    } else {
      if (membership && body?.add !== true) return json({ error: "changed" }, 409);
      let code;
      if (body?.action === "create") {
        const name = typeof body.name === "string" && body.name.trim();
        if (!name || name.length > 40) return json({ error: "name" }, 400);
        do {
          code = Array.from({ length: 8 }, () => alphabet[randomInt(alphabet.length)]).join("");
        } while (await read(groups, "groups/" + code));
        await groups.setJSON("groups/" + code, { name });
      } else if (body?.action === "join") {
        code = String(body.code || "").replace(/[-\s]/g, "").toUpperCase();
        if (!/^(?:[A-HJ-NP-Z2-9]{8}|[A-F0-9]{12})$/.test(code) || !await read(groups, "groups/" + code)) return json({ error: "code" }, 404);
      } else return json({ error: "action" }, 400);

      membership = { code, codes: [...new Set([...codes, code])], name: user.name, photo: user.photo };
      await groups.setJSON("members/" + code + "/" + user.id, { member: true });
      await groups.setJSON(key, membership);
    }
  }

  if (!membership) return json({ group: null, people: [] });
  const { code } = membership;
  const info = await read(groups, "groups/" + code);
  if (!info) return json({ error: "missing" }, 503);
  const prefix = "members/" + code + "/";
  const { blobs } = await groups.list({ prefix });
  // The index locates candidates. Only the account's current membership grants access.
  const people = await Promise.all(blobs.map(async (blob) => {
    const id = blob.key.slice(prefix.length);
    const member = await read(groups, "membership/" + id);
    if (!codesOf(member).includes(code)) return null;
    const [saved, sent, received, prayer] = await Promise.all([
      read(progress, "user:" + id),
      id !== user.id && read(groups, nudgeKey(code, user.id, id)),
      id !== user.id && read(groups, nudgeKey(code, id, user.id)),
      read(groups, prayerKey(code, id))
    ]);
    const cutoff = Date.now() - day;
    return {
      id, me: id === user.id, prayer,
      nudged: sentToday(sent),
      receivedAt: received?.at > cutoff ? received.at : 0,
      name: saved?.settings?.name || member.name || "HIM",
      photo: await latestPhoto(progress, id, () => saved?.photo ?? member.photo),
      streak: saved?.streak || 0
    };
  }));
  const joined = await Promise.all(codesOf(membership).map(async c => {
    const item = c === code ? info : await read(groups, "groups/" + c);
    return item && { code: c, name: item.name };
  }));
  return json({ joined: joined.filter(Boolean), resetsAt: nextMidnight(now, today), group: { name: info.name, code }, people: people.filter(Boolean) });
}
