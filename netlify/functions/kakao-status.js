import { json, kakaoReady } from "./_lib.js";

export default async () => json({ ready: kakaoReady() });
