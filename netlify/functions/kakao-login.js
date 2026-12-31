import { kakaoReady, makeState, redirectUri, siteOrigin, stateCookie } from "./_lib.js";

export default async (req) => {
  if (!kakaoReady()) {
    return Response.redirect(siteOrigin(req) + "/?login=setup", 302);
  }
  const state = makeState();
  const next = new URL("https://kauth.kakao.com/oauth/authorize");
  next.searchParams.set("client_id", process.env.KAKAO_REST_KEY);
  next.searchParams.set("redirect_uri", redirectUri(req));
  next.searchParams.set("response_type", "code");
  next.searchParams.set("state", state);
  next.searchParams.set("scope", "profile_nickname,profile_image");
  return new Response(null, {
    status: 302,
    headers: { Location: next.toString(), "Set-Cookie": stateCookie(state), "Cache-Control": "no-store" }
  });
};
