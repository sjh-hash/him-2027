import { readFileSync } from "node:fs";

const manifest = JSON.parse(readFileSync("manifest.webmanifest", "utf8"));
const calendarMonth = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles", month: "2-digit"
});

export default function monthlyManifest() {
  const month = calendarMonth.format(new Date());
  const icons = manifest.icons.map(icon => ({
    ...icon,
    src: "/icons/" + month + (icon.sizes === "192x192" ? "-192.png" : ".png")
  }));
  return new Response(JSON.stringify({ ...manifest, icons }), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "no-cache" }
  });
}
