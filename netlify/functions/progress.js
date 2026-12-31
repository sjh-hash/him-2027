import { cleanMeta, cleanSettings, groupStore, json, progressStore, readSession } from "./_lib.js";

export default async (req) => {
  const user = readSession(req);
  if (!user) return json({ error: "login" }, 401);
  const store = progressStore();
  const key = "user:" + user.id;

  if (req.method === "GET") {
    const saved = await store.get(key, { type: "json" });
    return json(saved || { settings: null, meta: null, streak: 0 });
  }

  if (req.method !== "PUT") return json({ error: "method" }, 405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "body" }, 400);

  const settings = cleanSettings(body.settings);
  const meta = cleanMeta(body.meta);
  const streak = Math.max(0, Math.min(400, +body.streak || 0));
  const name = (user.name || settings.name || "HIM").slice(0, 30);
  const photo = user.photo || "";
  const saved = { settings: { ...settings, name }, meta, streak, photo, updatedAt: Date.now() };
  await store.setJSON(key, saved);

  const board = (await groupStore().get("board", { type: "json" })) || {};
  board[user.id] = { name, photo, streak, updatedAt: saved.updatedAt };
  await groupStore().setJSON("board", board);
  return json({ ok: true, saved });
};
