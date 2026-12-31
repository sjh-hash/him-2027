/* Meletao backend adapter: gives the app a tiny document database, sign-in and
   file storage on top of Supabase. If config.js is empty the app runs in solo mode. */
(function () {
  var C = window.MELETAO || {};
  if (!C.url || !C.anonKey || !window.supabase) { window.BLOBBASE = ""; return; }
  var sb = window.supabase.createClient(C.url, C.anonKey);
  window.BLOBBASE = C.url.replace(/\/$/, "") + "/storage/v1/object/public/voice/";
  var myUid = null, myName = "You";

  /* ---------- sign-in (anonymous session + display name) ---------- */
  function promptName() {
    return new Promise(function (resolve) {
      var ov = document.getElementById("welcome"), inp = document.getElementById("wname"),
          btn = document.getElementById("wgo"), err = document.getElementById("werr");
      ov.hidden = false;
      function go() {
        var n = inp.value.trim().slice(0, 30);
        if (!n) { err.textContent = "Please enter a name."; return; }
        ov.hidden = true; btn.onclick = null; resolve(n);
      }
      btn.onclick = go;
      inp.onkeydown = function (e) { if (e.key === "Enter") go(); };
      setTimeout(function () { inp.focus(); }, 50);
    });
  }
  var ready = null;
  function ensure() {
    if (ready) return ready;
    ready = (async function () {
      var s = (await sb.auth.getSession()).data.session, name = null;
      if (s) {
        var r = await sb.from("profiles").select("name").eq("id", s.user.id).maybeSingle();
        name = r.data && r.data.name;
      }
      if (!s || !name) {
        name = await promptName();
        if (!s) {
          var a = await sb.auth.signInAnonymously();
          if (a.error) throw a.error;
          s = a.data.session;
        }
        var u = await sb.from("profiles").upsert({ id: s.user.id, name: name });
        if (u.error) throw u.error;
      }
      myUid = s.user.id; myName = name;
    })();
    ready.catch(function () { ready = null; });
    return ready;
  }
  var userApi = {
    id: async function () { return myUid; },
    me: async function () { return { name: myName }; },
    profiles: async function (ids) {
      var out = {};
      if (!ids.length) return out;
      var r = await sb.rpc("profile_names", { ids: ids });
      (r.data || []).forEach(function (p) { out[p.id] = { name: p.name }; });
      return out;
    }
  };

  /* ---------- document store over the `docs` table ---------- */
  function grp(path) { return path.split("/")[1]; }
  function direct(prefix, rows) {
    return rows.filter(function (x) { return x.path.slice(prefix.length + 1).indexOf("/") < 0; })
      .map(function (x) { return { id: x.path.slice(prefix.length + 1), data: function () { return x.data; } }; });
  }
  async function getDoc(path) {
    var r = await sb.from("docs").select("data").eq("path", path).maybeSingle();
    if (r.error) throw r.error;
    if (r.data) return { exists: true, data: function () { return r.data.data; } };
    if (/^groups\/[^/]+$/.test(path)) {            // not a member yet: ask if the group exists
      var p = await sb.rpc("peek_group", { p_code: grp(path) });
      if (p.data && p.data.exists) return { exists: true, data: function () { return { name: p.data.name }; } };
    }
    return { exists: false, data: function () { return {}; } };
  }
  async function getColl(path) {
    var r = await sb.from("docs").select("path,data").like("path", path + "/%");
    if (r.error) throw r.error;
    return { docs: direct(path, r.data || []) };
  }
  // one realtime channel per group; every change re-runs the listeners for that group
  var chans = {};
  function watch(g, cb) {
    var c = chans[g];
    if (!c) {
      c = chans[g] = { cbs: [], ch: null };
      c.ch = sb.channel("g:" + g).on("postgres_changes",
        { event: "*", schema: "public", table: "docs", filter: "group_code=eq." + g },
        function (p) { var path = (p.new && p.new.path) || (p.old && p.old.path) || ""; c.cbs.slice().forEach(function (f) { f(path); }); }
      ).subscribe();
    }
    c.cbs.push(cb);
    return function () {
      c.cbs = c.cbs.filter(function (f) { return f !== cb; });
      if (!c.cbs.length) { sb.removeChannel(c.ch); delete chans[g]; }
    };
  }
  function bump(path) { var c = chans[grp(path)]; if (c) c.cbs.slice().forEach(function (f) { f(path); }); }
  function snapshotter(path, isDoc, next, error) {
    var dead = false, busy = false, again = false;
    async function run() {
      if (busy) { again = true; return; }
      busy = true;
      try { var s = isDoc ? await getDoc(path) : await getColl(path); if (!dead) next(s); }
      catch (e) { if (!dead && error) error({ code: "error", message: String(e.message || e) }); }
      busy = false; if (again) { again = false; run(); }
    }
    run();
    var off = watch(grp(path), function (changed) {
      if (isDoc ? changed === path : changed.indexOf(path + "/") === 0) run();
    });
    return function () { dead = true; off(); };
  }
  function docRef(path) {
    return {
      get: function () { return getDoc(path); },
      set: async function (data) {
        var r = await sb.from("docs").upsert({ path: path, data: data });
        if (r.error) throw r.error; bump(path);
      },
      update: async function (data) {
        var cur = await sb.from("docs").select("data").eq("path", path).maybeSingle();
        var merged = Object.assign({}, (cur.data && cur.data.data) || {}, data);
        var r = await sb.from("docs").upsert({ path: path, data: merged });
        if (r.error) throw r.error; bump(path);
      },
      delete: async function () {
        var r = await sb.from("docs").delete().eq("path", path);
        if (r.error) throw r.error; bump(path);
      },
      onSnapshot: function (next, error) { return snapshotter(path, true, next, error); },
      collection: function (sub) { return collRef(path + "/" + sub); }
    };
  }
  function collRef(path) {
    return {
      doc: function (id) { return docRef(path + "/" + id); },
      get: function () { return getColl(path); },
      onSnapshot: function (next, error) { return snapshotter(path, false, next, error); }
    };
  }
  var dbApi = { collection: collRef };

  /* ---------- voice notes: Supabase Storage ---------- */
  var assetsApi = {
    upload: async function (blob) {
      var type = (blob.type || "audio/webm").split(";")[0];
      var path = myUid + "/" + (crypto.randomUUID ? crypto.randomUUID() : String(Date.now())) + (type.indexOf("mp4") > -1 ? ".m4a" : ".webm");
      var r = await sb.storage.from("voice").upload(path, blob, { contentType: type });
      if (r.error) throw r.error;
      return { id: path, url: window.BLOBBASE + path };
    }
  };

  window.claude = { use: async function (name) {
    if (name === "user") { await ensure(); return userApi; }
    if (name === "db") return dbApi;
    if (name === "assets") return assetsApi;
    return null;
  } };
})();
