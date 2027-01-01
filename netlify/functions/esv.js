import { json, readSession } from "./_lib.js";

export default async (req) => {
  if (!readSession(req)) return json({ error: "login" }, 401);
  const key = process.env.ESV_API_KEY;
  if (!key) return json({ error: "unconfigured" }, 503);
  const q = new URL(req.url).searchParams.get("q") || "";
  if (!["Obadiah", "Philemon", "2 John", "3 John", "Jude"].includes(q) && !/^(?:[123] )?[A-Za-z ]{2,24} [1-9]\d{0,2}$/.test(q)) return json({ error: "chapter" }, 400);
  const url = new URL("https://api.esv.org/v3/passage/text/");
  url.search = new URLSearchParams({
    q, "include-passage-references": "false", "include-headings": "false",
    "include-footnotes": "false", "include-verse-numbers": "true",
    "include-short-copyright": "true", "include-copyright": "true"
  });
  try {
    const res = await fetch(url, {
      headers: { Authorization: "Token " + key }, signal: AbortSignal.timeout(8000)
    });
    if (res.ok) {
      const { passages } = await res.json();
      if (passages?.[0]?.trim()) return json({ text: passages[0] });
    }
  } catch { /* Readers can still open the chapter on ESV.org. */ }
  return json({ error: "unavailable" }, 502);
};
