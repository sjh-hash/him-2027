import { json, readSession } from "./_lib.js";

export default async (req) => {
  if (!readSession(req)) return json({ error: "login" }, 401);
  const key = process.env.ESV_API_KEY;
  if (!key) return json({ error: "unconfigured" }, 503);
  const params = new URL(req.url).searchParams;
  const q = params.get("q") || "";
  const audio = params.get("audio") === "1";
  if (!["Obadiah", "Philemon", "2 John", "3 John", "Jude"].includes(q) &&
      !/^(?:[123] )?[A-Za-z ]{2,24} [1-9]\d{0,2}(?::[1-9]\d{0,2})?$/.test(q)) return json({ error: "chapter" }, 400);
  const url = new URL("https://api.esv.org/v3/passage/" + (audio ? "audio" : "text") + "/");
  url.search = new URLSearchParams(audio ? { q } : {
    q, "include-passage-references": "false", "include-headings": "false",
    "include-footnotes": "false", "include-verse-numbers": "true",
    "include-short-copyright": "false", "include-copyright": "false"
  });
  const headers = new Headers({ Authorization: "Token " + key });
  const range = req.headers.get("range");
  if (audio && range && /^bytes=\d*-\d*$/.test(range)) headers.set("Range", range);
  try {
    const res = await fetch(url, { headers, signal: audio ? undefined : AbortSignal.timeout(8000) });
    if (audio && res.ok && res.body && /^(audio\/|application\/octet-stream)/i.test(res.headers.get("content-type") || "")) {
      const out = new Headers({ "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" });
      for (const name of ["accept-ranges", "content-range", "content-length"]) {
        if (res.headers.has(name)) out.set(name, res.headers.get(name));
      }
      return new Response(res.body, { status: res.status, headers: out });
    }
    if (!audio && res.ok) {
      const { passages } = await res.json();
      if (passages?.[0]?.trim()) return json({ text: passages[0] });
    }
  } catch {
    return json({ error: "unavailable" }, 502);
  }
  return json({ error: "unavailable" }, 502);
};
