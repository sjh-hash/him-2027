import { latestPhoto, json, progressStore, readSession } from "./_lib.js";

export default async function leaderboard(req, context, stores) {
  const user = readSession(req);
  if (!user) return json({ error: "login" }, 401);
  if (req.method !== "GET") return json({ error: "method" }, 405);

  const store = stores?.progress ?? progressStore();
  const { blobs } = await store.list({ prefix: "user:" });
  const people = [];
  // Limit concurrent reads and expose only leaderboard fields.
  for (let i = 0; i < blobs.length; i += 12) {
    await Promise.all(blobs.slice(i, i + 12).map(async ({ key }) => {
      const saved = await store.get(key, { type: "json" });
      if (!saved) return;
      people.push({
        name: saved.settings?.name || "HIM",
        photo: await latestPhoto(store, key.slice(5), () => saved.photo),
        streak: saved.streak || 0,
        me: key === "user:" + user.id
      });
    }));
  }
  return json({ people });
}
