window.HIMAuth = (function () {
  let user = null;
  let ready = false;
  let configured = false;

  async function init() {
    try {
      const status = await fetch("/api/kakao/status", { credentials: "include", cache: "no-store" });
      if (status.ok) configured = !!(await status.json()).ready;
    } catch (e) { configured = false; }
    try {
      const res = await fetch("/api/me", { credentials: "include", cache: "no-store" });
      if (res.ok) user = (await res.json()).user || null;
    } catch (e) { user = null; }
    ready = true;
    return user;
  }

  function login() {
    if (!configured) return false;
    location.href = "/api/kakao/login";
    return true;
  }

  async function logout() {
    try { await fetch("/api/logout", { method: "POST", credentials: "include" }); } catch (e) {}
    user = null;
  }

  async function loadProgress() {
    if (!user) return null;
    const res = await fetch("/api/progress", { credentials: "include", cache: "no-store" });
    if (!res.ok) return null;
    return res.json();
  }

  async function saveProgress(payload) {
    if (!user) return false;
    const res = await fetch("/api/progress", {
      method: "PUT",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    return res.ok;
  }

  async function loadGroup(change) {
    const options = { credentials: "include", cache: "no-store" };
    if (change) Object.assign(options, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change)
    });
    const res = await fetch("/api/group", options);
    const data = await res.json();
    if (!res.ok || !("group" in data) || !Array.isArray(data.people)) throw new Error(data.error || "group");
    return data;
  }

  return {
    init,
    login,
    logout,
    loadProgress,
    saveProgress,
    loadGroup,
    get user() { return user; },
    get ready() { return ready; },
    get configured() { return configured; }
  };
})();
