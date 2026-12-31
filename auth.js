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

  async function loadGroup() {
    if (!user) return [];
    const res = await fetch("/api/group", { credentials: "include", cache: "no-store" });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.people) ? data.people : [];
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
