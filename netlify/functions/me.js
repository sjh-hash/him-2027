import { json, readSession, sessionCookie } from "./_lib.js";

export default async (req) => {
  const user = readSession(req);
  if (!user) return json({ user: null });
  return json({ user }, 200, { "set-cookie": sessionCookie(user) });

};
