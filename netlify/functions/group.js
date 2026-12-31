import { cleanPhoto, groupStore, json, readSession } from "./_lib.js";

export default async (req) => {
  const user = readSession(req);
  if (!user) return json({ error: "login" }, 401);
  const board = (await groupStore().get("board", { type: "json" })) || {};
  const people = Object.keys(board).map((id) => ({
    id,
    name: String((board[id] && board[id].name) || "HIM").slice(0, 30),
    photo: cleanPhoto(board[id] && board[id].photo),
    streak: Math.max(0, +((board[id] && board[id].streak) || 0)),
    me: id === user.id
  }));
  return json({ people });
};
