import { progressStore, cleanPhoto, clearCookie, kakaoReady, readState, redirectUri, sessionCookie, siteOrigin } from "./_lib.js";

function back(req, query, cookies) {
  const headers = new Headers({ Location: siteOrigin(req) + "/?" + query, "Cache-Control": "no-store" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers });
}

export default async (req) => {
  if (!kakaoReady()) return back(req, "login=setup", [clearCookie("him_oauth")]);
  const url = new URL(req.url);
  const err = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") || "";
  if (err || !code) return back(req, "login=cancel", [clearCookie("him_oauth")]);
  if (!state || state !== readState(req)) return back(req, "login=error", [clearCookie("him_oauth")]);

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: process.env.KAKAO_REST_KEY,
    client_secret: process.env.KAKAO_CLIENT_SECRET,
    redirect_uri: redirectUri(req),
    code
  });
  const tokenRes = await fetch("https://kauth.kakao.com/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded;charset=utf-8" },
    body
  });
  const token = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !token.access_token) return back(req, "login=error", [clearCookie("him_oauth")]);

  const meRes = await fetch("https://kapi.kakao.com/v2/user/me", {
    headers: { Authorization: "Bearer " + token.access_token }
  });
  const me = await meRes.json().catch(() => ({}));
  if (!meRes.ok || !me.id) return back(req, "login=error", [clearCookie("him_oauth")]);

  const profile = (me.kakao_account && me.kakao_account.profile) || {};
  const name = String(
    profile.nickname ||
    (me.properties && me.properties.nickname) ||
    "HIM"
  ).slice(0, 30);
  const photo = cleanPhoto(
    profile.thumbnail_image_url ||
    profile.profile_image_url ||
    (me.properties && (me.properties.thumbnail_image || me.properties.profile_image)) ||
    ""
  );

  try {
    await progressStore().setJSON("kakao-photo:" + me.id, { photo });
  } catch {
    console.warn("Kakao photo sync unavailable at login");
  }
  return back(req, "login=ok", [sessionCookie({ id: me.id, name, photo }), clearCookie("him_oauth")]);
};
