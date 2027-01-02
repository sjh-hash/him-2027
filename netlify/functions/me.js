import { progressStore, latestPhoto, json, readSession, sessionCookie } from "./_lib.js";

export default async (req) => {
  const user = readSession(req);
  if (!user) return json({ user: null });
  try {
    user.photo = await latestPhoto(progressStore(), user.id, () => user.photo);
  } catch {
    console.warn("Using session photo while photo storage is unavailable");
  }
  return json({ user }, 200, { "set-cookie": sessionCookie(user) });

};
