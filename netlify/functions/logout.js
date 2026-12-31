import { clearSessionCookies, json } from "./_lib.js";

export default async () => {
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  clearSessionCookies().forEach((c) => headers.append("Set-Cookie", c));
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
