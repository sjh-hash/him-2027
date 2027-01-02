(function () {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const PLAN = window.HIM;
  const BIB = window.BIB;
  const PROGRAMS = [
    { id: "woori", name: "우리말성경", short: "우리말", lang: "ko" },
    { id: "esv", name: "English Standard Version", short: "ESV", lang: "en" }
  ];
  const ZOOM = "https://washington.zoom.us/j/96571605031";
  const LEADERS = "https://docs.google.com/document/d/1VHkg-sal9hlBNkIoluUTAHiB_vPncPiIV1jXOjhgon4/edit?tab=t.0";
  const LINKTREE = "https://linktr.ee/him2027";
  const RJ_VIDEOS = "https://www.wtskorea.org/contents/video";
  const VIDEOS = window.HIM_VIDEOS || { all: [], weeks: {} };
  const KAKAO = "https://open.kakao.com/o/gq1laz3i";
  const KAKAO_PW = "him2027";
  const CONTACT_ID = "yujin_y";
  // Flip these to show or hide a section. Leave the code in place so a later restore is just a switch.
  const SHOW_GLOBAL_BOARD = false;
  const SHOW_PLAN = false;
  const SHOW_ME = false;
  const SHOW_JOURNAL = false;

  const SK = "meletao-settings";
  const metaKey = () => "meletao-meta:" + Auth.user.id;
  const readJSON = (k, d) => {
    try { return Object.assign({}, d, JSON.parse(localStorage.getItem(k)) || {}); }
    catch (e) { return Object.assign({}, d); }
  };
  const S = readJSON(SK, { lang: null, program: null, onboarded: false, size: "m", rate: "m", name: "" });
  const normalizeProgram = id => id === "web" ? "esv" : id === "krv" ? "woori" : id;
  S.program = normalizeProgram(S.program);
  let M = { days: [], read: {}, notes: {}, shared: {} };
  const saveS = () => { try { localStorage.setItem(SK, JSON.stringify(S)); } catch (e) {} queueSync(); };
  const saveM = () => { try { localStorage.setItem(metaKey(), JSON.stringify(M)); } catch (e) {} queueSync(); };
  const Auth = window.HIMAuth || { user: null, configured: false, init: async () => null, login: () => false, logout: async () => {}, loadProgress: async () => null, saveProgress: async () => false, loadGroup: async () => [] };
  let marks = {};
  const markKey = () => "him-verse-marks:" + Auth.user.id;
  function cacheMarks() {
    try { localStorage.setItem(markKey(), JSON.stringify(marks)); }
    catch { toast(t("이 기기에 저장하지 못했습니다.", "Could not save on this device.")); }
  }
  let roster = null, groupBusy = false;
  let syncTimer = 0;
  function queueSync() {
    if (!Auth.user) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => { syncProgress(); }, 400);
  }
  async function syncProgress() {
    if (!Auth.user) return;
    await Auth.saveProgress({ settings: S, meta: M, marks, streak: streak() });
  }
  function mergeMeta(local, remote) {
    const a = local || {}, b = remote || {};
    const read = Object.assign({}, a.read || {}, b.read || {});
    const shared = Object.assign({}, a.shared || {}, b.shared || {});
    const notes = Object.assign({}, a.notes || {});
    Object.keys(b.notes || {}).forEach((id) => {
      const cur = notes[id], next = b.notes[id];
      if (!cur || (+next.at || 0) >= (+cur.at || 0)) notes[id] = next;
    });
    const days = Array.from(new Set([].concat(a.days || [], b.days || [])));
    return { days, read, notes, shared };
  }
  async function pullProgress() {
    const remote = await Auth.loadProgress();
    if (!remote) return;
    for (const [key, mark] of Object.entries(remote.marks || {})) {
      if (!marks[key] || mark.at >= marks[key].at) marks[key] = mark;
    }
    cacheMarks();
    if (remote.meta) M = mergeMeta(M, remote.meta);
    if (remote.settings) {
      if (!S.name && remote.settings.name) S.name = remote.settings.name;
      if (!S.lang && remote.settings.lang) S.lang = remote.settings.lang;
      if (!S.program && remote.settings.program) S.program = normalizeProgram(remote.settings.program);
    }
    if (Auth.user && Auth.user.name) S.name = Auth.user.name;
    try { localStorage.setItem(SK, JSON.stringify(S)); localStorage.setItem(metaKey(), JSON.stringify(M)); } catch (e) {}
    await syncProgress();
  }
  let nudgeTimer;
  function resetNudges() {
    if (!roster?.resetsAt || Date.now() < roster.resetsAt) return;
    roster.resetsAt = null;
    for (const person of roster.people) person.nudged = false;
    if (ui.view === "soon" && !groupBusy) render();
  }
  document.addEventListener("visibilitychange", resetNudges);
  window.addEventListener("pageshow", resetNudges);
  async function refreshGroup(change) {
    if (!Auth.user || groupBusy) return;
    const account = Auth.user;
    groupBusy = true;
    if (!change) roster = null;
    if (ui.view === "soon") render();
    let error;
    try {
      const result = await Auth.loadGroup(change);
      if (Auth.user === account) {
        roster = result;
        if (["create","join","switch","leave"].includes(change?.action)) {
          listingGroups = change.action === "leave";
          feed = { posts: [] };
        }
        clearTimeout(nudgeTimer);
        if (result.resetsAt) nudgeTimer = setTimeout(resetNudges, Math.max(0, result.resetsAt - Date.now() + 10));
        updateGroupBadge();
        if (change?.action === "nudge") toast(t("응원을 보냈어요!", "Nudge sent!"));
      }
    } catch (e) {
      if (e.message === "recent") {
        const person = roster?.people.find(p => p.id === change?.target);
        if (person) person.nudged = true;
        error = t("오늘은 이미 응원을 보냈어요.", "Already nudged today.");
      } else if (e.message === "code") error = t("그룹 코드를 확인해 주세요.", "Check your invite code.");
      else {
        roster = null;
        error = t("그룹 정보를 다시 불러와 주세요.", "Please reload your group.");
      }
    } finally {
      groupBusy = false;
      if ($("#session-actions")) $("#session-actions").innerHTML = sessionActions();
      if (ui.view === "soon") {
        if (pendingSession && roster?.group && !error) {
          ui.id = pendingSession;
          pendingSession = null;
          ui.view = "read";
          ui.chapter = Math.max(0, chaptersFor(dayById(ui.id)).length - 1);
          render();
          acts["session-open"]();
          return;
        }
        if (roster?.group && !editingPost && !posting && !listingGroups) loadFeed();
        else render();
        if (error) toast(error);
      }
    }
  }
  const kakaoBtn = (label) => `<button class="btn kakao big" data-act="kakao-login">${ICO.kakao}<span>${label}</span></button>`;
  function accountHTML() {
    if (Auth.user) {
      return `<section class="set"><h3>${t("카카오 로그인", "Kakao login")}</h3>
        <div class="profile">${avatarHTML(Auth.user.name || S.name, Auth.user.photo, "lg")}<b>${esc(Auth.user.name || S.name || "")}</b></div>
        <p class="sub">${t("진행 기록이 카카오 계정에 저장됩니다.", "Progress is saved to this Kakao account.")}</p></section>`;
    }
    return `<section class="set"><h3>${t("카카오 로그인", "Kakao login")}</h3>
      <p class="sub">${t("카카오로 로그인해야 합니다.", "You need to log in with Kakao.")}</p>
      ${kakaoBtn(t("카카오로 로그인", "Log in with Kakao"))}</section>`;
  }
  function loginHTML() {
    return `<div class="hero"><h1>2027 HIM 통독</h1><p class="tagline">HE IS THE MESSAGE</p>${mark()}<span class="sub">${t("카카오로 로그인해야 합니다.", "You need to log in with Kakao.")}</span></div>
    ${kakaoBtn(t("카카오로 로그인", "Log in with Kakao"))}`;
  }
  const t = (ko, en) => (S.lang === "en" ? en : ko);

  let ui = {
    chapter: 0,
    view: "login",
    id: null,
    back: "home",
    journalEdit: null,
    setup: { program: S.program || "woori" }
  };
  const MONTHS = [
    { n: 1, ko: "1월", en: "January", short: "Jan" },
    { n: 2, ko: "2월", en: "February", short: "Feb" },
    { n: 3, ko: "3월", en: "March", short: "Mar" },
    { n: 4, ko: "4월", en: "April", short: "Apr" },
    { n: 5, ko: "5월", en: "May", short: "May" },
    { n: 6, ko: "6월", en: "June", short: "Jun" },
    { n: 7, ko: "7월", en: "July", short: "Jul" },
    { n: 8, ko: "8월", en: "August", short: "Aug" },
    { n: 9, ko: "9월", en: "September", short: "Sep" },
    { n: 10, ko: "10월", en: "October", short: "Oct" },
    { n: 11, ko: "11월", en: "November", short: "Nov" },
    { n: 12, ko: "12월", en: "December", short: "Dec" }
  ];
  const pad = (n) => String(n).padStart(2, "0");
  const dayKey = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  const todayKey = () => dayKey(new Date());
  const md = (k) => +k.slice(5, 7) + "/" + +k.slice(8, 10);
  const weekdayName = (k) => {
    const [y, m, d] = k.split("-").map(Number);
    const n = new Date(y, m - 1, d).getDay();
    return S.lang === "en" ? ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][n] : ["주일", "월", "화", "수", "목", "금", "토"][n];
  };
  const dayStamp = (k) => md(k) + " " + weekdayName(k);
  const todayLabel = () => new Date().toLocaleDateString(S.lang === "en" ? "en-US" : "ko-KR", { month: "long", day: "numeric", weekday: "short" }).replace("(일)", "(주일)");
  function weekSunday(k) {
    const [y, m, d] = k.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() - dt.getDay());
    return dayKey(dt);
  }
  const programName = (id) => (PROGRAMS.find((x) => x.id === id) || {}).name || "";
  const programShort = (id) => (PROGRAMS.find((x) => x.id === id) || {}).short || programName(id);
  const eraName = (id) => {
    const e = PLAN.eras[id];
    return e ? (S.lang === "en" ? e.en : e.ko) : "";
  };
  const passageLabel = (d) => d.passages.map((p) => (S.lang === "en" ? p.en : p.ko)).join(" · ");
  const dayById = (id) => PLAN.days.find((d) => d.id === id);
  const isRead = (id) => !!M.read[id];
  const monthName = (n) => {
    const m = MONTHS[n - 1];
    return m ? (S.lang === "en" ? m.en : m.ko) : "";
  };
  const calSrc = (n) => "calendars/" + pad(n) + ".jpg";
  const calendarMonth = () => Number(document.documentElement.dataset.calendarMonth);
  const themeMonth = () => (SHOW_LAMB_THEME_PICKER && lambMonth) || calendarMonth();
  window.addEventListener("monthchange", () => {
    applyTheme();
    const month = calendarMonth();
    const logo = $(".hero.compact .mark");
    const banner = $(".month-banner img");
    if (logo) logo.src = `icons/${pad(month)}-192.png`;
    if (banner) {
      banner.src = calSrc(month);
      banner.alt = monthName(month);
    }
    for (const card of document.querySelectorAll(".reflection-card")) {
      card.style.cssText = portraitStyle(themeMonth());
    }
  });
  function applyTheme() {
    const month = themeMonth();
    const root = document.documentElement;
    root.dataset.month = String(month);
    const [edge, ink] = versePalettes[month - 1];
    root.style.setProperty("--lamb-edge", edge);
    root.style.setProperty("--accent", ink);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", getComputedStyle(document.documentElement).getPropertyValue("--bg").trim() || "#d3f0ef");
  }

  function markActive() {
    const k = todayKey();
    if (!M.days.includes(k)) { M.days.push(k); saveM(); }
  }
  function streak() {
    const k = todayKey();
    const days = PLAN.days;
    let end = -1;
    for (let i = 0; i < days.length; i++) {
      if (days[i].date <= k || isRead(days[i].id)) end = i;
    }
    if (end < 0) return 0;
    let i = end;
    if (!isRead(days[i].id)) i--;
    let n = 0;
    while (i >= 0 && isRead(days[i].id)) { n++; i--; }
    return n;
  }
  function readStats() {
    const days = PLAN.days.filter((d) => isRead(d.id));
    let verses = 0;
    for (const day of days) {
      for (const p of day.passages) {
        if (p.missing) continue;
        for (let c = p.start; c <= p.end; c++) verses += BIB.ko[p.book][c - 1]?.length || 0;
      }
    }
    return { days: days.length, verses };
  }
  function readStatLine() {
    const { days, verses } = readStats();
    const loc = S.lang === "en" ? "en-US" : "ko-KR";
    const v = verses.toLocaleString(loc);
    const d = days.toLocaleString(loc);
    if (days && S.program === "esv") return t(d + "일 동안 읽었습니다.", "You have read for " + d + " days.");
    return days
      ? t(v + "절을 " + d + "일 동안 읽었습니다.", "You have read " + v + " verses over " + d + " days.")
      : t("분량을 읽으면 여기에 기록이 쌓입니다.", "Your reading will show up here.");
  }
  function streakHTML() {
    const n = streak();
    const focus = focusDay();
    const note = focus.kind !== "done" && isRead(focus.day.id) ? t("이 분량을 읽었습니다.", "This reading is done.")
      : n ? t("다음 분량을 읽으면 연속 읽기가 이어집니다.", "Read the next portion to keep the streak.")
      : t("분량을 읽고 완료하면 연속 읽기가 시작됩니다.", "Finish a reading to start a streak.");
    return `<section class="streak"><div class="streak-n"><b>${n}</b><span>${n ? `<i aria-hidden="true">🔥</i>` : ""}${t("일 연속 읽기", "day streak")}</span></div>
      <p class="sub">${note}</p></section>`;
  }
  const personName = () => (Auth.user && Auth.user.name) || S.name || t("나", "You");
  const avatarHTML = (name, photo, size) => {
    const label = esc(name || t("나", "You"));
    if (photo) return `<img class="avatar${size ? " " + size : ""}" src="${esc(photo)}" alt="">`;
    return `<span class="avatar fallback${size ? " " + size : ""}" aria-hidden="true">${esc(String(name || "?").trim().slice(0, 1) || "?")}</span>`;
  };
  function hasBatchim(name) {
    const ch = String(name || "").trim().slice(-1);
    const code = ch.charCodeAt(0);
    return code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 !== 0;
  }
  function groupStreaks() {
    const me = personName();
    const rows = [{ id: (Auth.user && Auth.user.id) || "me", name: me, photo: (Auth.user && Auth.user.photo) || "", streak: streak(), me: true }];
    const seen = { [rows[0].id]: true };
    const others = roster.people;
    others.forEach((person) => {
      const name = person.name;
      const id = person.id || name;
      if (!name || person.me || seen[id]) return;
      seen[id] = true;
      rows.push({ id, name, nudged: person.nudged, photo: person.photo || "", streak: Math.max(0, +person.streak || 0), me: false });
    });
    rows.sort((a, b) => b.streak - a.streak || a.name.localeCompare(b.name, S.lang === "en" ? "en" : "ko"));
    return rows;
  }
  function unreadNudges() {
    if (!roster?.group || !Auth.user) return [];
    const seen = readJSON("him-nudges:" + Auth.user.id, {});
    return roster.people.filter(p => p.receivedAt > (seen[roster.group.code] || 0));
  }
  function updateGroupBadge() {
    const tab = $('#tabbar [data-v="my"]');
    if (tab) tab.classList.toggle("has-nudge", unreadNudges().length > 0);
  }
  function nudgeInbox() {
    const incoming = unreadNudges();
    if (!incoming.length) return "";
    const names = incoming.map(p => p.name).join(", ");
    return `<section class="soon-card" role="status">
      <h3>👋 ${t("응원이 도착했어요!", "You got a nudge!")}</h3>
      <p>${esc(names)}${t(" 님이 함께 말씀을 읽자고 응원했어요.", " nudged you to read together.")}</p>
      <button class="link" data-act="nudge-dismiss">${t("확인", "Dismiss")}</button>
    </section>`;
  }
  function nudgeButton(person) {
    if (person.me) return "";
    const label = person.nudged ? t("보냄", "Sent") : t("응원", "Nudge");
    return `<button class="nudge" data-act="nudge" data-id="${esc(person.id)}"
      aria-label="${esc(person.name)} · ${label}" ${person.nudged ? "disabled" : ""}>${person.nudged ? "✓" : "👋"} ${label}</button>`;
  }

  function streakBoardHTML(rows) {
    const top = rows[0] || { name: personName(), streak: 0 };
    const leaders = rows.filter((r) => r.streak === top.streak && top.streak > 0);
    let lead;
    if (!top.streak) lead = t("아직 연속 읽기가 없습니다.", "No one has a streak yet.");
    else if (leaders.length > 1) {
      const names = leaders.map((r) => r.name).join(", ");
      lead = S.lang === "en" ? names + " share the longest streak." : names + (hasBatchim(leaders[leaders.length - 1].name) ? "이" : "가") + " 함께 가장 깁니다.";
    }
    else lead = S.lang === "en"
      ? top.name + " has the longest streak."
      : top.name + (hasBatchim(top.name) ? "이" : "가") + " 가장 긴 연속 읽기를 하고 있습니다.";
    return `<section class="soon-card streak-board">
      <h3><i aria-hidden="true">🔥</i> ${t("연속 읽기", "Streaks")}</h3>
      <p class="sub">${esc(lead)}</p>
      ${rows.length > 1 ? `<p class="sub">${t("한 사람에게 하루 한 번 응원할 수 있어요. 미국 서부 시간 자정에 초기화됩니다.", "Nudge each member once a day. Resets at midnight Pacific time.")}</p>` : ""}
      <ol class="ranks">${rows.map((r, i) => `<li class="${r.streak === top.streak && top.streak > 0 ? "lead" : ""}${r.me ? " me" : ""}"><span>${i + 1}</span>${avatarHTML(r.name, r.photo)}<b>${esc(r.name)}${r.me && rows.length > 1 ? ` <small>${t("나", "You")}</small>` : ""}</b><em>${r.streak ? `<i aria-hidden="true">🔥</i>` : ""}${r.streak}${t("일", "d")}</em>${nudgeButton(r)}</li>`).join("")}</ol>
    </section>`;
  }
  function focusDay() {
    const k = todayKey();
    const today = PLAN.days.find((d) => d.date === k);
    if (today) return { day: today, kind: "today" };
    const missed = PLAN.days.find((d) => d.date < k && !isRead(d.id));
    if (missed) return { day: missed, kind: "catch" };
    const next = PLAN.days.find((d) => d.date > k);
    if (next) return { day: next, kind: "next" };
    return { day: PLAN.days[PLAN.days.length - 1], kind: "done" };
  }

  function versesFor(day) {
    if (S.program === "esv") return [];
    const names = BIB.kon;
    const out = [];
    day.passages.forEach((p) => {
      if (p.missing) return;
      const book = BIB.ko[p.book];
      for (let c = p.start; c <= p.end; c++) {
        const verses = book[c - 1] || [];
        verses.forEach((text, i) => {
          out.push({
            n: i + 1,
            chapter: c,
            book: p.book,
            ref: names[p.book] + " " + c,
            text
          });
        });
      }
    });
    return out;
  }

  const ICONS = {
    read: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14"/></svg>',
    me: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2Z"/></svg>',
    plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 2v6m10-6v6M3 10h18"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z"/></svg>',
    journal: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M7 4h10a2 2 0 0 1 2 2v14l-3-2-3 2-3-2-3 2V6a2 2 0 0 1 2-2z"/><path d="M9 9h6M9 13h4" stroke-linecap="round"/></svg>',
    forum: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 4h18v13H10l-5 4v-4H3z"/><path d="M7 9h10M7 12h6"/></svg>',
    community: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z"/><path d="M7 9h10M7 13h6"/></svg>',
    soon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.4"/><path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6S14 16 14.6 19"/><path d="M14.2 14.8c1.7.2 3.2 1.3 3.8 3.4"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01" stroke-linecap="round"/></svg>',
    settings: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/></svg>'
  };

  function render() {
    stopEsvAudio();
    if (ui.view !== "read") {
      ui.targetVerse = null;
      promptedDay = null;
    }
    if (say && (S.program === "esv" || ui.view !== "read" || ui.id !== say.id)) sayStop();
    if (ccm.on && ui.view !== "read") ccmStop();
    document.documentElement.lang = S.lang === "en" ? "en" : "ko";
    document.documentElement.dataset.size = S.size;
    applyTheme();
    const v = $("#view"), bar = $("#tabbar");
    if (Auth.user && ui.view === "login") {
      if (S.onboarded && S.program) ui.view = "home";
      else ui.view = "setup";
    }
    if (!Auth.user) {
      ui.view = "login";
      v.innerHTML = loginHTML();
    } else if (ui.view === "read") {
      const d = dayById(ui.id);
      if (!d) { ui.view = "home"; return render(); }
      v.innerHTML = readHTML(d);
      bindReader(v, d);
    } else {
      if (ui.view === "journal" && !SHOW_JOURNAL) ui.view = "home";
      const sharing = ui.view === "forum" || (ui.view === "soon" && sharingGroups);
      const myBack = ui.view === "settings" || (ui.view === "soon" && (listingGroups || !roster?.group));
      v.innerHTML = (sharing ? sharingHeader() : myBack ? '<button class="link group-back" data-act="nav" data-v="my">‹ MY</button>' : "") +
        ({ forum: forumHTML, my: myHTML, me: meHTML, setup: setupHTML, plan: planHTML, journal: journalHTML, community: communityHTML, soon: soonHTML, settings: settingsHTML }[ui.view] || homeHTML)();
    }
    const here = ui.view === "soon" && sharingGroups ? "forum" : ["settings", "soon"].includes(ui.view) ? "my" : ui.view;
    bar.hidden = ui.view === "setup" || ui.view === "login";
    const tabs = [["home", t("홈", "Home")], ["read", t("말씀", "Bible")]];
    if (SHOW_PLAN) tabs.push(["plan", t("통독", "Plan")]);
    if (SHOW_JOURNAL) tabs.push(["journal", t("묵상", "Journal")]);
    tabs.push(["forum", t("나눔","Sharing")]);
    if (SHOW_ME) tabs.push(["me", t("나", "Me")]);
    tabs.push(["my", "MY"]);
    bar.innerHTML = `<div class="tabs-${tabs.length}">${tabs.map(([k, l]) =>
      `<button data-act="nav" data-v="${k}"${here === k ? ' aria-current="page"' : ""}>${ICONS[k === "my" ? "me" : k]}<span>${l}</span></button>`).join("")}</div>`;
    updateGroupBadge();
  }

  const seg = (act, curv, opts) => `<div class="seg wide" role="group">${opts.map(([v, l]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${curv === v}">${l}</button>`).join("")}</div>`;
  const progOpts = (act, curv) => `<div class="opts">${PROGRAMS.map((x) => `<button class="opt" data-act="${act}" data-v="${x.id}" aria-pressed="${curv === x.id}"><span>${esc(x.name)}</span>${curv === x.id ? "<b>✓</b>" : ""}</button>`).join("")}</div>`;
  const mark = (src = "lamb.png") => `<img class="mark" src="${src}" alt="">`;
  const ICO = {
    linktree: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#43e660"/><path fill="#1a1a1a" d="M12 3.6 14.3 7H13v2.1h3.1l1.7-2.7 1.4.9-2.3 3.7H13.2V13h3.7v1.8h-3.7V20h-2.4v-5.2H7.1V13h3.7v-2H7.1L4.8 7.3l1.4-.9 1.7 2.7H11V7H9.7L12 3.6z"/></svg>',
    kakao: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#FEE500"/><path fill="#3C1E1E" d="M12 5.1c-3.8 0-6.9 2.45-6.9 5.47 0 1.9 1.22 3.57 3.08 4.55l-.78 2.86c-.07.25.2.45.42.31l3.28-2.16c.29.04.59.06.9.06 3.8 0 6.9-2.45 6.9-5.47S15.8 5.1 12 5.1z"/></svg>',
    zoom: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#2D8CFF"/><path fill="#fff" d="M6.2 8.4h7.1c.7 0 1.2.5 1.2 1.2v4.8c0 .7-.5 1.2-1.2 1.2H6.2c-.7 0-1.2-.5-1.2-1.2V9.6c0-.7.5-1.2 1.2-1.2zm9.3 1.5 3.1-1.8c.4-.2.9.1.9.6v6.6c0 .5-.5.8-.9.6l-3.1-1.8V9.9z"/></svg>',
    youtube: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="7" fill="#ff0033"/><path fill="#fff" d="M10 8.4v7.2l6.2-3.6z"/></svg>'
  };
  const videoName = (v) => (S.lang === "en" ? v.en : v.ko);
  function videoLinkHTML(v) {
    return `<a class="info-link" href="${esc(v.href)}" target="_blank" rel="noopener noreferrer">${ICO.youtube}<span><b>${esc(videoName(v))}</b><small>${t("리딩지저스 영상 보기", "Watch the Reading Jesus video")}</small></span></a>`;
  }
  function videosForWeek(sunday) {
    return (VIDEOS.weeks[sunday] || []).map(id => VIDEOS.all.find(v => v.id === id)).filter(Boolean);
  }
  function weeklyVideosHTML() {
    const sunday = weekSunday(todayKey());
    const videos = videosForWeek(VIDEOS.weeks[sunday] ? sunday : weekSunday(focusDay().day.date));
    if (!videos.length) return "";
    return `<section class="info-block weekly-videos">
      <h3>${t("이번 주 설명 영상", "This week’s Reading Jesus videos")}</h3>
      ${videos.map(videoLinkHTML).join("")}
    </section>`;
  }
  function allVideosHTML() {
    let vol = "";
    const rows = VIDEOS.all.map((v) => {
      const name = S.lang === "en" ? v.volEn : v.volKo;
      const head = name !== vol ? `<h4>${esc(vol = name)}</h4>` : "";
      return head + videoLinkHTML(v);
    }).join("");
    return `<section class="video-all"><h3>${t("리딩지저스 영상", "Reading Jesus videos")}</h3><p class="sub">${t("공식 예습 영상입니다. 누르면 영상이 열립니다.", "These are the official preview videos. Tap one to open it.")}</p>${rows}</section>`;
  }
  const zoomBtn = () => `<a class="btn primary big zoom" href="${ZOOM}" target="_blank" rel="noopener noreferrer">${new Date().getDay() <= 3 ? t("오늘 밤 10시 Zoom", "Zoom tonight at 10 PM") : t("주일–수 밤 10시 Zoom", "Zoom Sun–Wed at 10 PM")}<span>${t("(바로 참여하기)", "(Join now)")}</span></a>`;
  const sundaySoonBtn = () => new Date().getDay() === 0
    ? `<button class="btn primary big" data-act="nav" data-v="soon">${t("오늘은 그룹에서 함께 읽고 나눕니다", "Today we read and share in your group")}</button>`
    : "";
  const leaderNotice = () => `<a class="notice" href="${LEADERS}" target="_blank" rel="noopener noreferrer">
      <header class="row notice-author"><img class="avatar" src="lamb.png" alt=""><strong>2027 HIM</strong></header>
      <em><span class="notice-ico" aria-hidden="true">📣</span>${t("공지", "Notice")}</em><b>${t("줌 방장을 모집합니다", "Recruiting Zoom leaders")}</b><span>${t("2027 HIM 성경통독 방장 사인업 · 이름을 적어 주세요", "Sign up to lead a 2027 HIM Zoom reading")}</span></a>`;
  function infoHTML() {
    const link = (href, ico, title, sub) => `<a class="info-link" href="${href}" target="_blank" rel="noopener noreferrer">${ico}<span><b>${title}</b><small>${sub}</small></span></a>`;
    return `<div class="home-guide">
    <section class="info-block"><h3>${t("링크", "Links")}</h3>
      ${link(LINKTREE, ICO.linktree, "Linktree", "linktr.ee/him2027")}
      ${link(KAKAO, ICO.kakao, t("카카오톡", "KakaoTalk"), t("오픈채팅 · 비밀번호 " + KAKAO_PW, "Open chat · password " + KAKAO_PW))}
      ${link(ZOOM, ICO.zoom, t("줌", "Zoom"), t("주일–수 오후 10시", "Sun–Wed 10 PM"))}
      ${link(RJ_VIDEOS, ICO.youtube, t("리딩지저스 영상", "Reading Jesus videos"), t("공식 예습 영상 전체", "All official preview videos"))}
    </section>
    <section class="info-block"><h3>${t("문의", "Contact")}</h3>
      <button class="info-link" data-act="copy-kakao">${ICO.kakao}<span><b>${t("양유진", "Yujin Yang")}</b><small>${t("카카오톡 ID", "KakaoTalk ID")} · ${CONTACT_ID}</small></span></button>
    </section></div>`;
  }

  function setupHTML() {
    return `<div class="hero"><h1>2027 HIM 통독</h1><p class="tagline">HE IS THE MESSAGE</p>${mark()}<span class="sub">${t("매일 함께 읽습니다. 두 가지만 골라 주세요.", "Read together each day. Two quick choices.")}</span></div>
    <section class="set"><h3>${t("화면 언어", "Language")}</h3>${seg("setup-lang", S.lang || "ko", [["ko", "한국어"], ["en", "English"]])}</section>
    <section class="set"><h3>${t("번역본", "Translation")}</h3>${progOpts("setup-prog", ui.setup.program)}</section>
    ${accountHTML()}
    <button class="btn primary big" data-act="setup-go">${t("시작하기", "Start")}</button>
    <p class="sub center">${t("2027 HIM 플랜으로 시작합니다.", "You will start on the 2027 HIM plan.")}</p>`;
  }


  function focusHTML() {
    const f = focusDay(), d = f.day, done = PLAN.days.filter((x) => isRead(x.id)).length;
    if (f.kind === "done") {
      return `<section class="focus"><div class="focus-top"><span class="focus-tag">${md(d.date)}</span><span class="pct ok">${t("완주", "Finished")}</span></div>
      <b class="focus-title">${t("성경 일독을 마쳤습니다", "You finished the Bible reading")}</b>
      <span class="sub">${t("마지막 분량", "Last reading")} · ${esc(passageLabel(d))} · ${md(d.date)}</span>
      <span class="sub">${t("완료 " + done + " / " + PLAN.days.length, "Done " + done + " of " + PLAN.days.length)}</span>
      <div class="row"><button class="btn primary" data-act="open" data-id="${d.id}">${t("다시 읽기", "Read again")} ›</button>
      </div></section>`;
    }
    const tag = f.kind === "today" ? t("오늘의 말씀", "Today’s Word")
      : f.kind === "catch" ? t("아직 읽지 않은 말씀", "Still unread")
      : t("오늘의 말씀", "Today’s Word") + " · " + dayStamp(d.date);
    const status = isRead(d.id) ? `<span class="pct ok">${t("읽음", "Read")}</span>` : `<span class="dday">${md(d.date)}</span>`;
    return `<section class="focus"><div class="focus-top"><span class="focus-tag">${tag}</span>${status}</div>
    <button class="focus-item" data-act="open" data-id="${d.id}"><span><b class="focus-title">${esc(passageLabel(d))}</b><span class="sub">${esc(eraName(d.era))}</span></span><span class="go">${t("읽기", "Read")} &gt;</span></button></section>`;
  }

  function journalHTML() {
    const d = focusDay().day;
    const todayNote = M.notes[d.id] || { text: "" };
    const entries = savedNotes().slice().reverse();
    return `<h2>${t("묵상", "Journal")}</h2>
    <p class="sub">${t("읽은 말씀을 마음에 남겨 보세요. 여기에만 저장됩니다.", "Leave a line from what you read. These stay private.")}</p>
    <section class="soon-card journal-today">
      <h3>${t("오늘의 묵상", "Today’s reflection")}</h3>
      <p class="sub">${esc(dayStamp(d.date))} · ${esc(passageLabel(d))}</p>
      <label>${t("마음에 남은 한 줄", "One line that stayed with you")}
        <textarea id="journal-note" maxlength="280" placeholder="${t("개인 묵상 적어 주세요", "Write your personal reflection")}">${esc(todayNote.text || "")}</textarea>
      </label>
      <button class="btn primary" data-act="journal-save">${todayNote.text ? t("묵상 저장", "Save reflection") : t("묵상 남기기", "Save reflection")}</button>
    </section>
    <section class="feed journal-feed"><h3>${t("개인 묵상", "Personal reflections")}</h3>
      ${entries.length ? entries.map((day) => {
        const note = M.notes[day.id];
        if (ui.journalEdit === day.id) {
          return `<article class="note journal-entry"><span class="sub">${md(day.date)} · ${esc(passageLabel(day))}</span>
            <textarea id="journal-edit" maxlength="280">${esc(note.text)}</textarea>
            <div class="note-acts"><button class="btn primary" data-act="journal-edit-save">${t("저장", "Save")}</button><button class="btn" data-act="journal-edit-cancel">${t("취소", "Cancel")}</button></div></article>`;
        }
        return `<article class="note journal-entry"><span class="sub">${md(day.date)} · ${esc(passageLabel(day))}</span><p>${esc(note.text)}</p>
          <div class="note-acts"><button class="link" data-act="journal-edit" data-id="${day.id}">${t("수정", "Edit")}</button></div></article>`;
      }).join("") : `<p class="sub">${t("아직 남긴 묵상이 없습니다.", "No reflections yet.")}</p>`}
    </section>`;
  }

  const rawInvite = value => value.replace(/[-\s]/g, "").toUpperCase();
  const displayInvite = value => rawInvite(value).replace(/(.{4})(?=.)/g, "$1-");

  const legacyFlow = false;
  const sessionDrafts = new Map();
  let draftRef = null;
  function readingReference() {
    const current = chaptersFor(dayById(ui.id))[ui.chapter];
    return current ? {book: current.book, chapter: current.start} : null;
  }
  function referenceLabel({book, chapter, dayId}) {
    const day = dayId && dayById(dayId);
    if (day) return passageLabel(day);
    return t(BIB.kon[book] + " " + chapter + (book === 18 ? "편" : "장"), BIB.enn[book] + " " + chapter);
  }
  let editingPost = null;
  let feed = { posts: [] }, draft = "", audience = "private", posting = false, feedRequest = 0;
  function audienceLabel(value) {
    return { all: t("공동체", "Everyone"), group: t("그룹", "Group"), private: t("개인", "Only me") }[value];
  }
  function audienceSelect(post, group = feed.group) {
    const selected = post ? post.visibility : audience;
    return `<select class="audience" aria-label="${t("공개 범위", "Visibility")}" data-post="${post?.id || ""}" ${posting ? "disabled" : ""}>
      ${post?.previousGroup ? `<option selected disabled>${t("이전 그룹", "Previous group")}</option>` : ""}
      ${["group","private"].map(v => `<option value="${v}" ${selected === v && !post?.previousGroup ? "selected" : ""} ${v === "group" && !group ? "disabled" : ""}>${audienceLabel(v)}${v === "group" && group ? " · " + esc(group.name) : ""}</option>`).join("")}
    </select>`;
  }
  function reflectionTheme() {
    return `style="${portraitStyle(themeMonth())}"`;
  }
  function portraitStyle(month) {
    const [edge, ink] = versePalettes[month - 1];
    const [x, y, diameter] = sheepPortraits[month - 1];
    const scale = 44 / diameter;
    return `--paper-edge:${edge};--paper-ink:${ink};--portrait:url('${calSrc(month)}') ${22-x*scale}px ${22-y*scale}px / ${400*scale}px auto no-repeat`;
  }
  function sessionActions() {
    if (groupBusy) return t("그룹 확인 중…", "Checking group…");
    if (!roster?.group) return `<button class="btn" data-act="session-group">${t("그룹에 참여하고 공유하기", "Join a group to share")}</button>`;
    return `<button class="btn primary" data-act="publish" ${posting ? "disabled" : ""}>${esc(roster.group.name)}${t("에 공유하기", " · Share with group")}</button>`;
  }
  function sessionComposer() {
    const day = dayById(ui.id);
    return `<section class="soon-card composer reflection-card" ${reflectionTheme()}>
      <h3 id="session-title"><label for="reflection">${t("오늘의 묵상을 적어 주세요.", "Please write a reflection on today’s reading.")}</label></h3>
      <strong class="post-reference">${esc(passageLabel(day))}</strong>
      <textarea id="reflection" maxlength="2000" ${posting ? "disabled" : ""}>${esc(sessionDrafts.get(ui.id) || "")}</textarea>
      <div id="session-actions">${sessionActions()}</div>
      <button class="link" data-act="session-close" ${posting ? "disabled" : ""}>${t("나중에", "Later")}</button>
    </section>`;
  }
  function composerHTML() {
    const reference = draftRef, text = draft;
    return `<section class="soon-card composer reflection-card" ${reflectionTheme()}>
        <h3><label for="reflection">${t("오늘의 묵상은?", "What’s your reflection today?")}</label></h3>
        ${reference ? `<strong class="post-reference">${esc(referenceLabel(reference))}</strong>` : ""}
        <textarea id="reflection" maxlength="2000" ${posting ? "disabled" : ""} placeholder="${t("마음에 남은 말씀과 생각을 적어 주세요.", "Write about the passage and your thoughts.")}">${esc(text)}</textarea>
        <div class="row spread">${audienceSelect(null, feed.group)}<button class="btn primary" data-act="publish" ${editingPost || posting ? "disabled" : ""}>${t("게시하기", "Post")}</button></div>
        <span class="sub">${t("개인 묵상은 나 탭에, 그룹 묵상은 그룹 탭에 저장돼요. 공동체는 모든 회원에게 공개됩니다.", "Private posts go to Me, group posts to Group. Community posts are visible to all members.")}</span>
      </section>`;
  }
  async function loadGlobalBoard() {
    const dialog = $("#streak-dialog");
    dialog.innerHTML = `<div class="soon-card">
      <div class="row spread"><h3 id="streak-title">${t("공동체 연속 읽기 순위", "Global streak leaderboard")}</h3>
      <form method="dialog"><button class="link" aria-label="${t("닫기","Close")}">✕</button></form></div>
      <div role="status">${t("불러오는 중…","Loading…")}</div></div>`;
    if (!dialog.open) dialog.showModal();
    const content = dialog.querySelector("[role=status]");
    try {
      const response = await fetch("/api/leaderboard", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const globalBoard = await response.json();
      if (!dialog.open || !content.isConnected) return;
      const people = globalBoard.people.filter(p => !p.me);
      people.push({ name: personName(), photo: Auth.user.photo, me: true, streak: streak() });
      people.sort((a,b) => b.streak - a.streak || a.name.localeCompare(b.name, S.lang || "ko"));
      let rank = 1;
      content.innerHTML = `<span class="sub">${t("그룹 가입 여부와 관계없이 모든 회원의 연속 읽기 기록을 보여 줍니다.", "All members are included, with or without a group.")}</span>
        <ol class="ranks global-ranks">${people.map((p,i) => {
          if (i && people[i-1].streak !== p.streak) rank = i + 1;
          return `<li class="${rank === 1 && p.streak ? "lead" : ""}"><span>${rank}</span>${avatarHTML(p.name,p.photo)}
            <b>${esc(p.name)}${p.me && p.name !== t("나","You") ? t(" · 나"," · You") : ""}</b><em>${p.streak}${t("일","d")}</em></li>`;
        }).join("")}</ol>`;
    } catch {
      content.innerHTML = `<button class="link" data-act="board-retry">${t("다시 불러오기","Retry")}</button>`;
    }
  }

  function communityHTML() {
    return `<div class="row spread"><h2>${t("공동체", "Community")}</h2>
      <button class="link" data-act="feed-refresh" ${editingPost || posting ? "disabled" : ""}>${t("새로고침", "Refresh")}</button>
      ${SHOW_GLOBAL_BOARD ? `<button class="streak-button" data-act="global-board" aria-haspopup="dialog" aria-label="${t("공동체 연속 읽기 순위","Global streak leaderboard")}">🔥</button>` : ""}</div>
      ${legacyFlow ? composerHTML() : `<button class="btn primary" data-act="open" ${editingPost || posting ? "disabled" : ""} data-id="${focusDay().day.id}">${t("말씀 읽고 묵상 남기기", "Read and reflect")} ›</button>`}
      ${reflectionFeedHTML()}`;
  }
  const inFeed = () => ui.view === "community" || ui.view === "soon";
  function reflectionFeedHTML() {
    if (feed.unlocked === false) {
      return `<button class="btn primary big" data-act="open" data-id="${focusDay().day.id}">
        <span aria-hidden="true">🔒</span> ${t("묵상 잠금 해제", "Unlock reflections")} ›
      </button>`;
    }
    return `<section class="feed community-feed" aria-label="${ui.view === "soon" ? t("오늘의 그룹 묵상", "Today’s group reflections") : t("오늘의 묵상", "Today’s reflections")}">
      ${feed.posts.map(postHTML).join("")}
      ${feed.error ? `<p role="alert">${t("불러오지 못했어요. 새로고침해 주세요.", "Couldn’t load posts. Please refresh.")}</p>` :
        feed.loading ? `<p role="status">${t("불러오는 중…", "Loading…")}</p>` :
        feed.next ? `<button class="btn" data-act="feed-more" ${editingPost || posting ? "disabled" : ""}>${t("더 보기", "Load more")}</button>` :
        feed.unlocked && !feed.posts.length ? `<p class="sub">${t("아직 게시된 묵상이 없어요.", "No reflections yet.")}</p>` : ""}
      </section>`;
  }

  function postHTML(p) {
    return `<article class="note reflection-card" ${reflectionTheme()}>
        <div class="row">${avatarHTML(p.name, p.photo)}
          <div class="post-author"><b>${esc(p.name)}${p.mine ? t(" · 나", " · You") : ""}</b>
          <span class="sub">${new Date(p.at).toLocaleString(S.lang === "en" ? "en-US" : "ko-KR", {dateStyle:"medium", timeStyle:"short"})}</span></div>
        </div>
        ${editingPost?.id === p.id ? `
          ${p.reference ? `<strong class="post-reference">${esc(referenceLabel(p.reference))}</strong>` : ""}
          <textarea id="post-text" aria-label="${t("묵상 수정", "Edit reflection")}" maxlength="2000" ${posting ? "disabled" : ""}>${esc(editingPost.text)}</textarea>
          ${audienceSelect(editingPost, ui.view === "me" ? myProfile.group.group : feed.group)}
          <div class="row">
            <button class="btn primary" data-act="post-save" ${posting ? "disabled" : ""}>${t("저장", "Save")}</button>
            <button class="btn" data-act="post-cancel" ${posting ? "disabled" : ""}>${t("취소", "Cancel")}</button>
            <button class="link" data-act="post-delete" data-id="${p.id}" ${posting ? "disabled" : ""}>${t("삭제", "Delete")}</button>
          </div>` : `
          ${p.reference ? `<strong class="post-reference">${esc(referenceLabel(p.reference))}</strong>` : ""}
          <p>${esc(p.text)}</p>
          <div class="row spread"><span class="sub">${p.previousGroup ? t("이전 그룹", "Previous group") : audienceLabel(p.visibility)}</span>
          ${p.mine && !editingPost && !posting && !feed.loading ? `<button class="link" data-act="post-edit" data-id="${p.id}">${t("수정", "Edit")}</button>` : ""}</div>`}
      </article>`;
  }

  let resetTimer;
  function checkFeedDay() {
    if (!inFeed() || !feed.resetsAt || Date.now() < feed.resetsAt) return;
    editingPost = null;
    if (!draft) draftRef = null;
    audience = "private";
    feed = { posts: [] };
    loadFeed();
  }
  document.addEventListener("visibilitychange", checkFeedDay);
  window.addEventListener("pageshow", checkFeedDay);

  async function loadFeed(more = false) {
    const previousReset = feed.resetsAt;
    if (more && Date.now() >= previousReset) return checkFeedDay();
    const token = ++feedRequest;
    const previous = more ? feed.posts : [];
    feed = { posts: previous, resetsAt: more ? previousReset : null, loading: true, next: feed.next, group: feed.group };
    render();
    try {
      const query = new URLSearchParams();
      if (ui.view === "soon") query.set("scope","group");
      if (more) query.set("before",feed.next);
      const res = await fetch("/api/community" + (query.size ? "?" + query : ""), {cache:"no-store"});
      if (!res.ok) throw new Error();
      const data = await res.json();
      if (token !== feedRequest) return;
      if (ui.view === "soon" && roster?.group?.code !== data.group?.code) {
        throw new Error("Group changed");
      }
      if (feed.group?.code !== data.group?.code && audience === "group") audience = "private";
      if (more && (previousReset !== data.resetsAt || feed.group?.code !== data.group?.code)) return loadFeed();
      feed = { ...data, posts: data.unlocked ? previous.concat(data.posts) : [] };
      clearTimeout(resetTimer);
      if (data.resetsAt) resetTimer = setTimeout(checkFeedDay, Math.max(1000, data.resetsAt - Date.now() + 10));
    } catch {
      if (token !== feedRequest) return;
      feed = { posts: [], error: true };
      audience = "private";
    }
    if (inFeed()) {
      const typing = document.activeElement === $("#reflection");
      const cursor = typing && $("#reflection").selectionStart;
      render();
      if (typing && !posting) {
        $("#reflection").focus({preventScroll:true});
        $("#reflection").setSelectionRange(cursor, cursor);
      }
    }
  }
  async function changePost(change) {
    if (posting) return;
    const key = ui.view === "read" ? ui.id : null;
    let published = false;
    const origin = ui.view;
    const group = key ? roster?.group : origin === "me" ? myProfile.group.group : feed.group;
    posting = true;
    if (key) $(".composer").outerHTML = sessionComposer();
    else render();
    try {
      const res = await fetch("/api/community", { method:"POST", headers:{"Content-Type":"application/json"},
        body:JSON.stringify({ ...change, code: group?.code }) });
      if (!res.ok) throw new Error();
      published = true;
      editingPost = null;
      if (change.action === "create") { draft = ""; draftRef = null; audience = "private"; }
      if (key) sessionDrafts.delete(key);
      toast(t("저장했습니다.", "Saved."));
    } catch { toast(t("저장하지 못했어요. 다시 시도해 주세요.", "Couldn’t save. Please try again.")); }
    finally {
      posting = false;
      if (origin !== ui.view || (key && key !== ui.id)) {
        if (inFeed()) loadFeed();
        else if (ui.view === "read" && !legacyFlow && $(".composer")) $(".composer").outerHTML = sessionComposer();
      } else if (!published) {
        if (key) {
          $(".composer").outerHTML = sessionComposer();
          $("#session-actions").insertAdjacentHTML("beforeend", `<p role="alert">${t("공유하지 못했어요. 다시 시도해 주세요.", "Couldn’t share. Please try again.")}</p>`);
        } else render();
      } else if (origin === "me") {
        loadMe();
      } else if (change.action === "delete") {
        loadFeed();
      } else {
        const destination = {group:"soon", private:"me", all:"community"}[change.visibility];
        if (destination === "me") meSection = "notes";
        go(destination);
      }
    }
  }
  document.addEventListener("change", e => {
    if (!e.target.matches(".audience")) return;
    const id = e.target.dataset.post, visibility = e.target.value;
    if (!id) { audience = visibility; return; }
    if (editingPost?.id === id) {
      editingPost.visibility = visibility;
      editingPost.previousGroup = false;
    }
  });

  let listingGroups = false, pendingSession = null;
  function prayerHTML() {
    return `<section class="soon-card prayers">
      <h3>${t("기도제목","Prayer requests")}</h3>
      <span class="sub">${t("이 그룹 멤버만 볼 수 있어요.", "Only this group can see these requests.")}</span>
      ${roster.people.map(p => `<article>
        <div class="row">${avatarHTML(p.name,p.photo)}<b>${esc(p.name)}</b>
        <button class="link" data-act="prayer-edit" data-id="${esc(p.id)}">${p.prayer?.text ? t("수정","Edit") : t("추가","Add")}</button></div>
        ${p.prayer?.text ? `<ul>${p.prayer.text.split(/\r?\n/).filter(line => line.trim()).map(line => `<li>${esc(line)}</li>`).join("")}</ul>` : ""}
        ${p.prayer?.editor ? `<small class="sub">${t("마지막 수정","Last edited by")} · ${esc(p.prayer.editor)}</small>` : ""}
      </article>`).join("")}
    </section>`;
  }

  function soonHTML() {
    const title = sharingGroups ? `<h2>${t("내 그룹", "My groups")}</h2>` : `<div class="row"><h2>${t("내 그룹", "My groups")}</h2>
      <button class="link group-info" data-act="group-info" aria-expanded="false" aria-controls="group-help" aria-label="${t("그룹 안내","About groups")}">ⓘ</button></div>
      <section class="soon-card" id="group-help" hidden>
        <h3>${t("그룹에서 무엇을 할 수 있나요?", "What can I do with a group?")}</h3>
        <p>${t("우리 순과 함께 그룹을 만들거나 친구들과 그룹을 만들어 보세요!", "Start a group with your church small group or with friends!")}</p>
        <p class="sub">${t("새 그룹을 만들고 초대 코드를 나눠 주세요. 코드를 받았다면 입력해서 참여하세요.", "Create a group and share the invite code, or enter a code to join.")}</p>
        <p class="sub">${t("서로의 연속 읽기 기록을 보고 응원을 보내세요. 묵상은 마지막으로 연 그룹에 공유돼요.", "Compare reading streaks and send nudges. Reflections go to the last group you opened.")}</p>
      </section>`;
    if (groupBusy) return title + `<p role="status">${t("불러오는 중…", "Loading…")}</p>`;
    if (!roster) return title + `<button class="btn" data-act="group-refresh">${t("다시 불러오기", "Reload group")}</button>`;
    if (!roster.group || listingGroups) return title + `
      ${(roster.joined || (roster.group ? [roster.group] : [])).map(g => `
        <button class="btn group-choice" data-act="group-switch" data-code="${esc(g.code)}">
          ${esc(g.name)}${g.code === roster.group?.code ? " ✓" : ""} ›
        </button>`).join("")}
      <button class="btn primary group-add" data-act="group-toggle" aria-label="${t("그룹 만들기 또는 참여하기", "Create or join a group")}" aria-controls="group-form" aria-expanded="false">+</button>
      <div id="group-form" hidden>
        <section class="soon-card">
          <h3>${t("그룹 만들기", "Create a group")}</h3>
          <input id="group-name" maxlength="40" aria-label="${t("그룹 이름", "Group name")}" placeholder="${t("그룹 이름 (예: 사랑 그룹)", "Group name")}">
          <button class="btn" data-act="group-create">${t("그룹 만들기", "Create group")}</button>
        </section>
        <section class="soon-card">
          <h3>${t("그룹 참여하기", "Join a group")}</h3>
          <p class="sub">${t("그룹 멤버끼리 이름, 사진, 연속 읽기 기록을 공유합니다.", "Members share names, photos and reading streaks.")}</p>
          <input id="group-code" aria-label="${t("그룹 코드", "Invite code")}" placeholder="${t("그룹 코드 (XXXX-XXXX)", "Invite code (XXXX-XXXX)")}" autocapitalize="characters" autocomplete="off" spellcheck="false">
          <button class="btn primary" data-act="group-join">${t("참여하기", "Join")}</button>
        </section>
      </div>`;
    const members = groupStreaks();
    return `<button class="link group-back" data-act="group-list">‹ ${t("내 그룹", "My groups")}</button>
      <section class="soon-card group-summary">
        <h2>${esc(roster.group.name)}</h2>
        <div class="member-strip">${members.map(p => `<span role="img" title="${esc(p.name)}" aria-label="${esc(p.name)}">${avatarHTML(p.name,p.photo)}</span>`).join("")}</div>
        <small>${t("멤버 " + members.length + "명", members.length === 1 ? "1 member" : members.length + " members")}</small>
      </section>
      ${nudgeInbox()}
      ${streakBoardHTML(members)}
      ${prayerHTML()}
      ${reflectionFeedHTML()}
      <button class="btn group-invite" data-act="group-invite" aria-haspopup="dialog">${t("초대 코드", "Invite code")}</button>
      <div class="row spread">
        <button class="link" data-act="group-refresh">${t("새로고침", "Refresh")}</button>
        <button class="link" data-act="group-leave">${t("그룹 나가기", "Leave group")}</button>
      </div>`;

  }

  function solasHTML() {
    const meanings = {
      "Solus Christus": t("오직 그리스도", "Christ alone"),
      "Sola Scriptura": t("오직 성경", "Scripture alone"),
      "Sola Fide": t("오직 믿음", "Faith alone"),
      "Sola Gratia": t("오직 은혜", "Grace alone"),
      "Soli Deo Gloria": t("오직 하나님께 영광", "Glory to God alone")
    };
    return `<section class="solas">
      <div class="row spread"><h2 id="vision-title">HIM Vision</h2><form method="dialog"><button class="link" aria-label="${t("닫기","Close")}">✕</button></form></div>
      ${Object.entries(meanings).map(([motto, meaning]) => `<div class="vision-theme"><b lang="la">${motto}</b><span>${meaning}</span></div>`).join("")}
    </section>`;
  }

  function shiftDay(k, n) {
    const [y, m, d] = k.split("-").map(Number);
    return dayKey(new Date(y, m - 1, d + n));
  }
  function weekTitle(sun) {
    const [y, m] = sun.split("-").map(Number);
    let n = 0;
    for (let day = 1; day <= +sun.slice(8); day++) {
      if (new Date(y, m - 1, day).getDay() === 0) n++;
    }
    const names = S.lang === "en" ? ["", "Week 1", "Week 2", "Week 3", "Week 4", "Week 5"] : ["", "첫째 주", "둘째 주", "셋째 주", "넷째 주", "다섯째 주"];
    return monthName(m) + " · " + (names[n] || names[1]);
  }

  function planHTML() {
    const first = PLAN.days[0].date, last = PLAN.days.at(-1).date;
    const today = todayKey();
    const selected = ui.planDate || (today >= shiftDay(first, -1) && today <= shiftDay(weekSunday(last), 6) ? today : focusDay().day.date);
    const sun = weekSunday(selected);
    const day = dayById(selected);
    const videos = selected === shiftDay(sun, 6)
      ? videosForWeek(shiftDay(selected, 1))
      : [];
    const done = PLAN.days.filter(d => isRead(d.id)).length;
    const arrow = (step, label, symbol) => {
      const target = shiftDay(selected, step);
      const disabled = weekSunday(target) < weekSunday(shiftDay(first, -1)) || weekSunday(target) > weekSunday(last);
      return `<button class="link" data-act="plan-date" data-v="${target}" aria-label="${label}" ${disabled ? "disabled" : ""}>${symbol}</button>`;
    };
    return `<h2>${t("통독", "Reading plan")}</h2>
      <span class="sub">${t("주일은 그룹에서 함께 읽고 나눕니다. 주일–수요일 오후 10시에 줌으로 함께 읽습니다. 토요일은 예습 영상입니다.", "Share with your group on Sundays. Read together on Zoom Sunday–Wednesday at 10 PM. Watch preview videos on Saturdays.")} · ${md(first)} – ${md(last)}</span>
      ${streakHTML()}
      <section class="soon-card plan-week">
        <div class="row"><b>${weekTitle(sun)}</b>${arrow(-7,t("이전 주","Previous week"),"‹")}${arrow(7,t("다음 주","Next week"),"›")}</div>
        <div class="plan-days">${Array.from({length:7}, (_, i) => {
          const date = shiftDay(sun, i);
          const read = isRead(date);
          return `<button data-act="plan-date" data-v="${date}" aria-pressed="${date === selected}" aria-label="${dayStamp(date)}${read ? t(" 완료"," completed") : ""}" class="${read ? "completed" : ""}"><small>${weekdayName(date)}</small><b>${+date.slice(8)}${read ? '<i aria-hidden="true">✓</i>' : ""}</b></button>`;
        }).join("")}</div>
      </section>
      <section class="soon-card plan-detail" aria-live="polite">
        <span class="sub">${dayStamp(selected)}</span>
        ${day ? `<strong>${esc(passageLabel(day))}</strong>
          <span class="sub">${esc(eraName(day.era))} · ${isRead(day.id) ? t("완료","Completed") : selected > today ? t("예정","Upcoming") : t("미완료","Unread")}</span>
          <button class="btn primary" data-act="open" data-id="${day.id}">${t("읽기","Read")} ›</button>` : ""}
        ${videos.length ? `<strong>${t("토요일 예습 영상","Saturday preview")}</strong>${videos.map(videoLinkHTML).join("")}` : ""}
        ${!day && !videos.length ? t("오늘은 정해진 읽기 분량이 없습니다.", "No reading scheduled for this day.") : ""}
      </section>
      <div><span class="bar"><i style="width:${done / PLAN.days.length * 100}%"></i></span>
        <span class="sub">${t("완료","Completed")} ${done} / ${PLAN.days.length}</span>
        <b>${readStatLine()}</b></div>`;
  }

  function homeHTML() {
    const month = calendarMonth();
    const english = S.program === "esv";
    const verse = english
      ? "The grass withers, the flower fades, but the word of our God will stand forever."
      : BIB.ko[22][39][7];
    return `<div class="hero compact">${mark(`icons/${pad(month)}-192.png`)}<div><h1>2027 HIM 통독</h1><span class="sub">HE IS THE MESSAGE</span><span class="sub">${esc(todayLabel())}</span></div>
      <span class="home-actions">
      <button class="group-info" data-act="home-info" aria-label="${t("안내", "Info")}" aria-haspopup="dialog">${ICONS.info}</button>
      <button class="vision-star" data-act="vision" aria-label="HIM Vision" aria-haspopup="dialog" title="HIM Vision">
        <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 15 8.5 22 9.5 17 14.5 18.2 22 12 18.5 5.8 22 7 14.5 2 9.5 9 8.5Z" fill="#ffdb79" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>
      </button></span></div>
    <div class="month-banner"><img src="${calSrc(month)}" alt="${esc(monthName(month))}"></div>
    ${focusHTML()}${zoomBtn()}${sundaySoonBtn()}
    ${weeklyVideosHTML()}
    <blockquote class="verse-day"><p>${esc(verse)}</p><cite>${english ? "Isaiah 40:8 (ESV)" : "이사야 40:8"}</cite></blockquote>
    <dialog id="vision" aria-labelledby="vision-title">${solasHTML()}</dialog>`;
  }

  let lambMonth = 0, meSection = "notes", myProfile = null, profileRequest = 0;
  async function profileAPI(query = "", options = {}) {
    const response = await fetch("/api/profile" + query, {cache:"no-store", ...options});
    if (!response.ok) throw new Error("profile");
    return response.json();
  }
  const profileChange = body => profileAPI("", {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  const profileError = () => toast(t("처리하지 못했어요. 다시 시도해 주세요.", "Could not complete that. Please try again."));
  async function loadMe() {
    const token = ++profileRequest;
    myProfile = null;
    render();
    try {
      const [data, group] = await Promise.all([profileAPI(), Auth.loadGroup()]);
      if (token !== profileRequest || ui.view !== "me") return;
      lambMonth = data.month;
      myProfile = {...data, group, posts:[], next:""};
      render();
      await loadArchive();
    } catch {
      if (token !== profileRequest || ui.view !== "me") return;
      myProfile = {error:true};
      render();
    }
  }
  async function loadArchive() {
    const profile = myProfile;
    if (profile.busy) return;
    profile.busy = true;
    profile.failed = false;
    try {
      do {
        const page = await profileAPI("?archive=1&before=" + encodeURIComponent(profile.next));
        if (profile !== myProfile || ui.view !== "me") return;
        profile.posts.push(...page.posts);
        profile.next = page.next;
        if (page.posts.length) break;
      } while (profile.next);
    } catch { profile.failed = true; }
    finally {
      profile.busy = false;
      if (profile === myProfile && ui.view === "me" && meSection === "notes") render();
    }
  }

  function myNotesHTML() {
    const previous = savedNotes().map(day => ({...M.notes[day.id], label:passageLabel(day), visibility:"private"}));
    const entries = myProfile.posts.concat(previous).sort((a,b) => b.at - a.at);
    return entries.map(p => p.id ? postHTML({...p,mine:true,name:personName(),photo:Auth.user.photo}) : `<article class="note reflection-card" ${reflectionTheme()}>
      <div><b class="post-reference">${esc(p.label || (p.reference ? referenceLabel(p.reference) : t("묵상","Reflection")))}</b>
      <div class="sub">${new Date(p.at).toLocaleDateString(S.lang === "en" ? "en-US" : "ko-KR")} · ${audienceLabel(p.visibility)}</div></div>
      <p>${esc(p.text)}</p></article>`).join("") +
      (myProfile.failed || myProfile.next ? `<button class="btn" data-act="archive-more">${myProfile.failed ? t("다시 시도","Retry") : t("더 보기","Load more")}</button>` :
       myProfile.busy || myProfile.next === "" ? t("불러오는 중…","Loading…") : entries.length ? "" : t("아직 남긴 묵상이 없어요.","No reflections yet."));
  }
  function myCardsHTML() {
    if (!myProfile.cards.length) return `<p class="sub">${t("성경 구절을 누르고 ‘프로필에 저장’을 선택하세요.", "Tap a verse and choose Save to profile.")}</p>`;
    return myProfile.cards.map(card => {
      const [,book,chapter,verse,version] = card.split("-");
      const ref = (version === "esv" ? BIB.enn : BIB.kon)[book] + " " + chapter + ":" + verse;
      const url = "/api/profile?card=" + encodeURIComponent(card);
      return `<article class="soon-card"><img class="my-card" loading="lazy" src="${url}" alt="${esc(ref)}">
        <div class="row spread"><b>${esc(ref)}</b><a class="link" href="${url}" download="HIM-${card}.png">${t("저장","Download")}</a>
          <button class="link" data-act="remove-card" data-id="${card}">${t("삭제","Delete")}</button></div></article>`;
    }).join("");
  }
  function myFriendsHTML() {
    const people = myProfile.friends;
    const candidates = myProfile.group.people.filter(p => !p.me && !people.some(f => f.id === p.id));
    const row = p => {
      const action = (name,label) => `<button class="link" data-act="friend" data-id="${esc(p.id)}" data-v="${name}">${label}</button>`;
      return `<div class="row friend-row">${avatarHTML(p.name,p.photo)}<b>${esc(p.name)}</b>
        ${p.state === "received" ? action("accept",t("수락","Accept")) : ""}
        ${p.state ? action("remove", p.state === "sent" ? t("요청 취소","Cancel") : p.state === "received" ? t("거절","Decline") : t("삭제","Remove")) : action("request",t("친구 요청","Add friend"))}</div>`;
    };
    return [["friend",t("내 친구","My friends")],["received",t("받은 요청","Requests")],["sent",t("보낸 요청","Sent")]].map(([state,label]) => {
      const list = people.filter(p => p.state === state);
      return list.length ? `<section class="soon-card"><h3>${label}</h3>${list.map(row).join("")}</section>` : "";
    }).join("") + (candidates.length ? `<section class="soon-card"><h3>${t("그룹에서 친구 추가","Add group members")}</h3>${candidates.map(row).join("")}</section>` :
      !people.length ? `<button class="btn" data-act="nav" data-v="soon">${t("그룹에서 친구 찾기","Find friends in a group")} ›</button>` : "");
  }

  function meHTML() {
    const month = themeMonth();
    const stats = readStats();
    const group = myProfile?.group?.group;
    const values = [[stats.days,t("읽은 날","Days read")],[stats.verses,t("읽은 절","Verses")],[streak(),t("연속 읽기","Day streak")]];
    return `<div class="row spread"><h2>${t("나","Me")}</h2>${SHOW_LAMB_THEME_PICKER ? `<button class="link" data-act="choose-theme">${t("양 테마","Lamb theme")} ›</button>` : ""}</div>
      <section class="me-header"><div class="month-banner"><img src="${calSrc(month)}" alt="${esc(monthName(month))}"></div>
        <div class="profile">${avatarHTML(personName(),Auth.user.photo,"lg")}
          <div><b>${esc(personName())}</b><div class="sub">${t("카카오톡","KakaoTalk")}</div></div>
          ${myProfile?.group ? `<button class="link" data-act="nav" data-v="soon">${esc(group?.name || t("그룹 참여","Join group"))} ›</button>` : ""}</div>
        <div class="me-stats">${values.map(([n,label]) => `<div><b>${n.toLocaleString()}</b><span>${label}</span></div>`).join("")}</div>
        ${S.program === "esv" ? `<small class="sub">${t("읽은 절 수는 우리말성경 기준 추정치입니다.","Verse estimate based on Woorimal chapter counts.")}</small>` : ""}
      </section>
      ${seg("me-section",meSection,[["notes",t("묵상","Reflections")],["cards",t("말씀 카드","Cards")],["friends",t("친구","Friends")]])}
      ${!myProfile ? t("불러오는 중…","Loading…") : myProfile.error ? `<button class="btn" data-act="me-retry">${t("다시 시도","Retry")}</button>` :
        meSection === "friends" ? myFriendsHTML() : meSection === "cards" ? myCardsHTML() : myNotesHTML()}`;
  }

  let sharingGroups = false;
  let canReply = false, forumThread = null, forumItems = [], forumNext = null, forumBusy = false, forumError = false;
  const forumDrafts = new Map();
  const forumKey = () => forumThread?.id || "questions";

  function sharingHeader() {
    return `<h2>${t("나눔","Sharing")}</h2>
      ${seg("sharing", ui.view, [["forum", "Q&A"], ["soon", t("그룹","Groups")]])}`;
  }
  function forumHTML() {
    const reply = !!forumThread;
    const label = reply ? t("목사님 답변","Pastor’s answer") : t("익명 질문","Anonymous question");
    return `${reply ? `<button class="link group-back" data-act="forum-back">‹ ${t("질문 목록","All questions")}</button>
      <article class="soon-card forum-item"><b>${t("익명 질문","Anonymous question")}</b><p>${esc(forumThread.text)}</p></article>` : `<article>${leaderNotice()}</article>`}
      ${!reply || canReply ? `<section class="soon-card">
        <label for="forum-text"><b>${label}</b></label>
        <span class="sub">${reply ? t("목사님 답변으로 모든 회원에게 공개됩니다.", "All members will see this as the pastor’s answer.") : t("모든 회원이 볼 수 있어요. 이름과 프로필 사진은 표시되지 않아요.", "All members can read this. Your name and photo stay hidden.")}</span>
        <textarea id="forum-text" maxlength="1500" placeholder="${reply ? t("답변을 적어 주세요.","Write a reply") : t("말씀을 읽으며 궁금했던 점이 있나요?", "What questions came up as you read?")}">${esc(forumDrafts.get(forumKey()) || "")}</textarea>
        <button class="btn primary" data-act="forum-send" ${forumBusy ? "disabled" : ""}>${reply ? t("답변 등록","Post answer") : t("익명으로 질문하기","Ask anonymously")}</button>
      </section>` : ""}
      ${forumItems.map(item => `<article class="soon-card forum-item">
        <div class="row spread"><span class="sub">${reply ? label : item.mine ? t("나 · 익명","You · Anonymous") : t("익명","Anonymous")}</span>
        ${item.mine ? `<button class="link" data-act="forum-delete" data-id="${item.id}" ${forumBusy ? "disabled" : ""}>${t("삭제","Delete")}</button>` : ""}</div>
        <p>${esc(item.text)}</p>
        ${reply ? "" : `<button class="link group-back" data-act="forum-thread" data-id="${item.id}">${t("목사님 답변 보기","View pastor’s answer")} ›</button>`}
      </article>`).join("")}
      ${forumBusy ? `<span role="status">${t("불러오는 중…","Loading…")}</span>` :
        forumError ? `<button class="btn" data-act="forum-refresh">${t("다시 불러오기","Reload")}</button>` :
        !forumItems.length ? `<p class="sub center">${reply ? t("아직 답변이 없습니다.","No replies yet.") : t("첫 질문을 남겨 보세요.","Ask the first question.")}</p>` :
        forumNext ? `<button class="btn" data-act="forum-more">${t("더 보기","Load more")}</button>` : ""}`;
  }

  async function loadForum(change = null, more = false) {
    if (forumBusy) return;
    const key = forumKey();
    const params = new URLSearchParams();
    if (forumThread) params.set("thread", key);
    if (more) params.set("before", forumNext);
    const url = "/api/forum?" + params;
    forumBusy = true;
    forumError = false;
    render();
    try {
      if (change) {
        const saved = await fetch(url, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(change)});
        if (!saved.ok) throw new Error();
        if (change.action === "create" && forumDrafts.get(key)?.trim() === change.text) forumDrafts.delete(key);
      }
      const response = await fetch(url, {cache:"no-store"});
      if (!response.ok) throw new Error();
      const data = await response.json();
      canReply = data.canReply === true;
      forumItems = more ? forumItems.concat(data.items) : data.items;
      forumNext = data.next;
    } catch {
      forumError = true;
      if (ui.view === "forum") toast(t("요청을 완료하지 못했어요.","Couldn’t complete the request."));
    } finally {
      forumBusy = false;
      if (ui.view === "forum") {
        const focus = document.activeElement === $("#forum-text");
        render();
        if (focus) $("#forum-text")?.focus({preventScroll:true});
      }
    }
  }
  function openForum(thread = null) {
    if (forumBusy) return;
    canReply = false;
    forumThread = thread;
    forumItems = [];
    forumNext = null;
    loadForum();
    window.scrollTo(0,0);
  }

  const SHOW_LAMB_THEME_PICKER = false;
  const SHOW_MY_GROUPS = false;
  function myHTML() {
    return `<h2>MY</h2>
      <div class="profile my-profile">${avatarHTML(personName(), Auth.user.photo, "lg")}<b>${esc(personName())}</b></div>
      <section class="my-menu">
        ${SHOW_MY_GROUPS ? `<button data-act="my-groups">${ICONS.soon}${t("내 그룹", "My groups")}</button>` : ""}
        <button data-act="saved" aria-haspopup="dialog">${bookmarkIcon}${t("저장된 말씀", "Saved verses")}</button>
        <button data-act="nav" data-v="settings">${ICONS.settings}${t("설정", "Settings")}</button>
      </section>`;
  }

  function settingsHTML() {
    const sampleDay = PLAN.days[0];
    const sample = S.program === "esv" ? "2027 HIM · English Standard Version" : (versesFor(sampleDay)[0] || { text: "" }).text;
    return `<h2>${t("설정", "Settings")}</h2>
    ${SHOW_LAMB_THEME_PICKER ? `<button class="info-link theme-choice" data-act="choose-theme" aria-haspopup="dialog">
      <img class="lamb-preview" src="icons/${pad(themeMonth())}-192.png" alt="">
      <span><b>${t("양 테마","Lamb theme")}</b><small>${lambMonth ? monthName(lambMonth) : t("매월 자동 변경","Automatic by month")}</small></span>
    </button>` : ""}
    <section class="set"><h3>${t("글자 크기", "Text size")}</h3>${seg("set-size", S.size, [["s", t("작게", "Small")], ["m", t("보통", "Medium")], ["l", t("크게", "Large")]])}<div class="sample"><span>${t("미리 보기", "Preview")}</span><p>${esc(sample)}</p></div></section>
    ${hasTTS ? `<section class="set"><h3>${t("읽기 속도", "Reading speed")}</h3>${seg("set-rate", S.rate, [["s", t("느리게", "Slow")], ["m", t("보통", "Normal")], ["l", t("빠르게", "Fast")]])}</section>` : ""}
    <section class="set"><h3>${t("화면 언어", "Language")}</h3>${seg("set-lang", S.lang || "ko", [["ko", "한국어"], ["en", "English"]])}</section>
    <section class="set"><h3>${t("번역본", "Translation")}</h3>${progOpts("set-prog", S.program)}</section>
    <section class="set"><h3>${t("개인 묵상", "Personal reflections")}</h3>
      <button class="btn" data-act="export-notes"${noteCount() ? "" : " disabled"}>${t("모든 묵상 내보내기", "Export all reflections")}</button>
      <span class="sub">${noteCount() ? t(noteCount() + "개의 묵상을 텍스트 파일로 저장합니다.", noteCount() + " reflection" + (noteCount() === 1 ? "" : "s") + " will be saved as a text file.") : t("아직 내보낼 묵상이 없습니다.", "There are no reflections to export yet.")}</span>
    </section>
    <section class="set"><span id="reset" class="row"><button class="btn danger" data-act="reset-ask">${t("진행 기록 초기화", "Reset progress")}</button></span></section>
    <p class="sub center">HIM · 2027 · ${t("카카오 계정에 저장됩니다", "Saved to your Kakao account")}</p>
    <p class="sub center">${t("성경 본문: 우리말성경 · English Standard Version (ESV)", "Scripture: Woorimal Bible (우리말성경) · English Standard Version (ESV)")}</p>
    <p class="sub center">Scripture quotations are from the ESV® Bible (The Holy Bible, English Standard Version®), copyright © 2001 by Crossway, a publishing ministry of Good News Publishers. Used by permission. All rights reserved. ESV audio © Crossway.</p>`;
  }


  async function esvText(ref) {
    const response = await fetch("/api/esv?q=" + encodeURIComponent(ref), { cache: "no-store" });
    if (!response.ok) throw new Error("ESV unavailable");
    const { text } = await response.json();
    if (!text?.trim()) throw new Error("Empty passage");
    return text;
  }

  function stopEsvAudio() {
    const player = $(".esv-audio");
    if (!player) return;
    player.pause();
    player.removeAttribute("src");
    player.load();
    ccmDuck();
  }

  function chaptersFor(day) {
    const chapters = [];
    for (const p of day.passages) {
      if (p.missing) continue;
      for (let c = p.start; c <= p.end; c++) {
        chapters.push({ book: p.book, start: c, end: c });
      }
    }
    return chapters;
  }

  function chapterVerses(day) {
    return versesFor({ passages: chaptersFor(day).slice(ui.chapter, ui.chapter + 1) });
  }

  async function loadEsvChapter(section) {
    const body = section.querySelector(".esv-text");
    body.textContent = t("불러오는 중…", "Loading…");
    try {
      const text = await esvText(section.dataset.ref);
      // Crossway marks verse boundaries with bracketed numbers, including skipped numbers.
      const [intro, ...parts] = text.split(/\[(\d+)\]/);
      const rows = [];
      for (let i = 0; i < parts.length; i += 2) {
        rows.push(`<li class="verse"><span class="n">${parts[i]}</span>${verseButton(section.dataset.book, section.dataset.chapter, parts[i], parts[i + 1].trim())}</li>`);
      }
      body.innerHTML = `${intro.trim() ? `<p>${esc(intro.trim())}</p>` : ""}
        <ol class="verses">${rows.join("")}</ol><p class="sub">(${esc(section.dataset.ref)}, ESV)</p>`;
    } catch {
      body.innerHTML = `<button class="btn" data-act="esv-retry">${t("본문 다시 불러오기", "Retry loading chapter")}</button>`;
    }
  }

  function turnChapter(delta) {
    const day = dayById(ui.id);
    const next = ui.chapter + delta;
    if (next < 0 || next >= chaptersFor(day).length) return;
    sayStop();
    stopEsvAudio();
    ui.targetVerse = null;
    ui.chapter = next;
    const page = $(".chapter-page");
    page.innerHTML = chapterHTML(day);
    if (!legacyFlow) $("#session-end").hidden = next !== chaptersFor(day).length - 1;
    bindReader(page, day);
    page.focus({ preventScroll: true });
    page.scrollIntoView({ block: "start" });
  }

  let promptedDay = null;
  function finishAtBottom() {
    if (legacyFlow || ui.view !== "read" || promptedDay === ui.id) return;
    const end = $("#session-end");
    if (!end || end.hidden || document.querySelector("dialog[open]")) return;
    const scroller = document.scrollingElement;
    if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 3) return;
    // An empty or failed ESV response must never count as a completed reading.
    if (!$(".chapter-page .verse-text")) return;
    if (!isRead(ui.id)) {
      M.read[ui.id] = true;
      markActive();
      saveM();
    }
    acts["session-open"]();
  }
  let lastScroll = 0;
  window.addEventListener("scroll", () => {
    if (window.scrollY > lastScroll) finishAtBottom();
    lastScroll = window.scrollY;
  }, { passive: true });
  // Short chapters may already fit on screen without a scroll event.
  window.addEventListener("wheel", e => {
    if (e.deltaY > 0) finishAtBottom();
  }, { passive: true });
  let touchY;
  window.addEventListener("touchstart", e => { touchY = e.touches[0].clientY; }, { passive: true });
  window.addEventListener("touchmove", e => {
    if (touchY - e.touches[0].clientY > 20) finishAtBottom();
  }, { passive: true });

  function bindReader(root, day) {
    const esv = root.querySelector(".esv-chapter");
    if (esv) {
      loadEsvChapter(esv).then(() => revealVerse(esv));
      const player = esv.querySelector("audio");
      const listen = $(".chapter-page [data-act=say-all]");
      player.onplay = player.onpause = player.onended = () => {
        listen.textContent = sayAllLabel(!player.paused && !player.ended && !player.error);
        ccmDuck();
      };
      player.onerror = () => {
        if (!player.hasAttribute("src")) return;
        listen.textContent = sayAllLabel(false);
        esv.querySelector(".audio-error").hidden = false;
        ccmDuck();
      };
    }
    if (!esv) revealVerse(root);
    const page = $(".chapter-page");
    if (!page || chaptersFor(day).length < 2) return;
    let start;
    page.ontouchstart = (e) => {
      if (e.target.closest("audio")) { start = null; return; }
      start = e.touches.length === 1 ? e.touches[0] : null;
    };
    page.ontouchcancel = () => { start = null; };
    page.ontouchend = (e) => {
      if (!start || e.touches.length || !window.getSelection().isCollapsed) return;
      const dx = e.changedTouches[0].clientX - start.clientX;
      const dy = e.changedTouches[0].clientY - start.clientY;
      start = null;
      if (Math.abs(dx) >= 55 && Math.abs(dx) > Math.abs(dy) * 2) turnChapter(dx < 0 ? 1 : -1);
    };
  }

  const colors = {
    yellow: ["노랑", "Yellow"], green: ["초록", "Green"], blue: ["파랑", "Blue"],
    pink: ["분홍", "Pink"], purple: ["보라", "Purple"]
  };
  const bookmarkIcon = '<svg aria-hidden="true" width="16" height="18" viewBox="0 0 16 18"><path fill="currentColor" d="M2 1h12v16l-6-4-6 4z"/></svg>';
  function verseRef(key) {
    const [book, chapter, n] = key.split(":");
    return (S.program === "esv" ? BIB.enn : BIB.kon)[book] + " " + chapter + ":" + n;
  }
  function verseButton(book, chapter, n, text) {
    const key = [book, chapter, n].join(":");
    const mark = marks[key] || {};
    return `<button class="verse-text" data-act="annotate" data-key="${key}" data-color="${esc(mark.color || "")}" aria-haspopup="dialog">
      ${mark.bookmark ? bookmarkIcon : ""}<span>${esc(text)}</span></button>`;
  }
  const panel = $("#verse-panel");
  function showPanel(title, content) {
    panel.innerHTML = `<div class="row spread"><h3 id="panel-title">${esc(title)}</h3>
      <button class="link" data-act="close-panel">${t("닫기", "Close")}</button></div>${content}`;
    if (!panel.open) panel.showModal();
  }
  let shareFile;
  async function prepareCard(text, key) {
    const [book, chapter, verse] = key.split(":").map(Number);
    const citation = S.program === "esv" ? verseRef(key) + " (ESV)"
      : BIB.kon[book] + " " + chapter + (book === 18 ? "편 " : "장 ") + verse + "절 · 우리말성경";
    const canvas = $("#verse-card");
    const save = $("#save-card");
    const share = $("#share-card");
    const month = themeMonth();
    canvas.setAttribute("aria-label", text + " — " + citation);
    drawVerseCard(canvas, text, citation, month);
    await stampVerseCard(canvas, month, calSrc(month));
    if (!canvas.isConnected || !panel.open) return;
    canvas.toBlob(blob => {
      if (!canvas.isConnected || !panel.open) return;
      if (!blob) {
        $("#card-status").textContent = t("이미지를 만들지 못했어요.", "Could not create image.");
        return;
      }
      const filename = "HIM-" + key.replaceAll(":", "-") + ".png";
      canvas.cardBlob = blob;
      $("#save-profile").disabled = false;
      save.download = filename;
      save.href = URL.createObjectURL(blob);
      save.hidden = false;
      if (navigator.share && navigator.canShare && window.File) {
        const file = new File([blob], filename, {type:"image/png"});
        if (navigator.canShare({files:[file]})) {
          shareFile = file;
          share.hidden = false;
          return;
        }
      }
      $("#card-status").textContent = t("이미지를 저장한 뒤 SNS에 공유하세요.", "Save the image to share it on social media.");
    }, "image/png");
  }
  panel.addEventListener("close", () => {
    const save = $("#save-card");
    if (save?.href) URL.revokeObjectURL(save.href);
    shareFile = null;
  });
  function editVerse(key, text) {
    const mark = marks[key] || {};
    panel.dataset.key = key;
    showPanel(verseRef(key), `
      <canvas id="verse-card" role="img"></canvas>
      <div class="row card-actions">
        <button hidden id="share-card" class="btn primary" data-act="share-card">${t("공유하기","Share")}</button>
        <a hidden id="save-card" class="btn">${t("이미지 저장","Save image")}</a>
      </div>
      <button ${SHOW_ME ? "" : "hidden"} id="save-profile" class="btn" data-act="save-profile" disabled>${t("프로필에 저장","Save to profile")}</button>
      <span id="card-status" class="sub" role="status"></span>
      <div class="swatches">${Object.entries(colors).map(([color, label]) =>
      `<button data-act="highlight" data-color="${color}" aria-label="${t(...label)}" aria-pressed="${mark.color === color}">${mark.color === color ? "✓" : ""}</button>`).join("")}</div>
      <button class="btn" data-act="highlight" data-color="" ${mark.color ? "" : "disabled"}>${t("형광펜 지우기", "Clear highlight")}</button>
      <button class="btn bookmark-toggle" data-act="bookmark" aria-pressed="${!!mark.bookmark}">${bookmarkIcon}
      ${mark.bookmark ? t("북마크 해제", "Remove bookmark") : t("북마크 추가", "Add bookmark")}</button>`);
    panel.scrollTop = 0;
    prepareCard(text, key);
  }
  function updateMark(change) {
    const key = panel.dataset.key;
    const old = marks[key] || {};
    // Keep cleared entries so an older device cannot restore a removed mark.
    marks[key] = { ...old, ...change, at: Math.max(Date.now(), (old.at || 0) + 1) };
    cacheMarks();
    queueSync();
    const button = document.querySelector(`.verse-text[data-key="${key}"]`);
    if (button) {
      button.dataset.color = marks[key].color || "";
      button.querySelector("svg")?.remove();
      if (marks[key].bookmark) button.insertAdjacentHTML("afterbegin", bookmarkIcon);
    }
    panel.close();
  }
  function savedVerses() {
    const entries = Object.entries(marks).filter(([, m]) => m.color || m.bookmark)
      .sort((a, b) => b[1].at - a[1].at);
    showPanel(t("저장된 말씀", "Saved verses"), entries.length ? entries.map(([key, m]) =>
      `<button class="saved-item" data-act="jump-verse" data-key="${esc(key)}">
        <span data-color="${esc(m.color || "")}">${esc(verseRef(key))}</span>${m.bookmark ? bookmarkIcon : ""} ›</button>`).join("")
      : `<p>${t("아직 저장한 구절이 없습니다.", "No saved verses yet.")}</p>`);
  }
  function revealVerse(root) {
    if (!ui.targetVerse || !root.isConnected) return;
    const button = root.querySelector(`.verse-text[data-key="${ui.targetVerse}"]`);
    if (!button) return;
    ui.targetVerse = null;
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "center" });
  }
  function jumpVerse(key) {
    const [book, chapter] = key.split(":").map(Number);
    const matches = p => !p.missing && p.book === book && p.start <= chapter && chapter <= p.end;
    const day = PLAN.days.find(d => d.id === ui.id && d.passages.some(matches)) ||
      PLAN.days.find(d => d.passages.some(matches));
    if (!day) return;
    const draft = $("#note")?.value;
    if (draft !== undefined && day.id !== ui.id && draft !== (M.notes[ui.id]?.text || "") &&
        !confirm(t("저장하지 않은 묵상을 버리고 이동할까요?", "Discard your unsaved reflection and open this verse?"))) return;
    panel.close();
    sayStop();
    if (ui.view !== "read") ui.back = ui.view;
    const sameDay = ui.id === day.id;
    if (!legacyFlow) audience = "private";
    ui.id = day.id;
    ui.view = "read";
    ui.chapter = chaptersFor(day).findIndex(matches);
    ui.targetVerse = key;
    render();
    if (sameDay && draft !== undefined) $("#note").value = draft;
  }

  function chapterHTML(d) {
    const chapters = chaptersFor(d);
    const current = chapters[ui.chapter];
    if (!current) return "";
    const { book, start } = current;
    const english = S.program === "esv";
    const ref = english ? BIB.enn[book] + (BIB.ko[book].length === 1 ? "" : " " + start)
      : BIB.kon[book] + " " + start + (book === 18 ? "편" : "장");
    const controls = chapters.length > 1 ? `<div class="chapter-nav">
      <button class="btn" data-act="chapter" data-step="-1" ${ui.chapter === 0 ? "disabled" : ""}>‹ ${t("이전 장", "Previous")}</button>
      <span class="sub">${ui.chapter + 1} / ${chapters.length}</span>
      <button class="btn" data-act="chapter" data-step="1" ${ui.chapter === chapters.length - 1 ? "disabled" : ""}>${t("다음 장", "Next")} ›</button>
    </div>` : "";
    const verses = chapterVerses(d);
    const body = verses.map((v, i) => {
      const on = say && say.id === d.id && say.k === i;
      return `<li class="verse${on ? " speaking" : ""}" data-i="${i}">${hasTTS ? numBtn(v, i) : `<span class="n">${v.n}</span>`}${verseButton(book, start, v.n, v.text)}</li>`;
    }).join("");
    return `<h3 aria-live="polite">${esc(ref)}</h3>${controls}
      ${english || (hasTTS && verses.length) ? `<button class="link" data-act="say-all">${sayAllLabel()}</button>` : ""}
      ${english ? `<section class="esv-chapter" data-book="${book}" data-chapter="${start}" data-ref="${esc(ref)}"><audio class="esv-audio" hidden preload="none" aria-label="${esc(ref)} ESV" src="/api/esv?audio=1&amp;q=${encodeURIComponent(ref)}"></audio>
        <span class="sub audio-error" role="status" hidden>${t("ESV 오디오를 불러오지 못했습니다.", "ESV audio unavailable.")}</span>
        <div class="esv-text"></div></section>`
        : `<ol class="verses">${body}</ol>`}
      ${controls}`;
  }

  function readHTML(d) {
    const note = M.notes[d.id] || { text: "" };
    const missing = d.passages.filter((p) => p.missing);
    return `<div class="row spread"><button class="link" data-act="back">‹ ${ui.back === "my" ? "MY" : ui.back === "community" ? t("공동체", "Community") : ui.back === "plan" ? t("통독", "Plan") : ui.back === "journal" ? t("묵상", "Journal") : ui.back === "soon" ? t("그룹", "Group") : t("홈", "Home")}</button>${progSwitch()}</div>
    <header class="p-head"><h2>${esc(passageLabel(d))}</h2></header>
    <button class="btn ccm${ccm.on ? " on" : ""}" data-act="ccm">${ccmBtnHTML()}</button>
    ${missing.length ? `<p class="tip">${t("계획표에는 " + missing.map((p) => p.ko).join(", ") + "로 적혀 있지만, 레위기는 27장까지입니다. 이 범위의 본문은 없습니다.", "The plan lists " + missing.map((p) => p.en).join(", ") + ", but Leviticus ends at chapter 27. There is no text for that range.")}</p>` : ""}
    <section class="chapter-page" tabindex="-1">${chapterHTML(d)}</section>
    ${legacyFlow ? `<section class="reflect">
      <label>${t("마음에 남은 한 줄", "One line that stayed with you")}
        <textarea id="note" maxlength="280" placeholder="${t("개인 묵상 적어 주세요", "Write your personal reflection")}">${esc(note.text || "")}</textarea>
      </label>
      <div class="row">
        <button class="btn primary" data-act="finish">${isRead(d.id) ? t("묵상 저장", "Save reflection") : t("읽음으로 표시", "Mark as read")}</button>
        ${isRead(d.id) ? `<button class="btn" data-act="unread">${t("읽음 취소", "Undo read")}</button>` : ""}
      </div>
      <button class="link" data-act="share-note">${t("공동체에 묵상 공유하기", "Share reflection in Community")} ›</button>
    </section>` : `<div id="session-end" ${ui.chapter < chaptersFor(d).length - 1 ? "hidden" : ""}>
    ${note.text ? `<details class="soon-card"><summary>${t("기존 개인 묵상","Saved personal reflection")}</summary><p>${esc(note.text)}</p></details>` : ""}
</div>
    <dialog id="session-dialog" aria-labelledby="session-title"></dialog>`}`;
  }

  const progSwitch = () => `<div class="pp"><button class="pill" data-act="prog-menu" aria-haspopup="menu" aria-expanded="false" aria-label="${t("번역본 바꾸기", "Change translation")}">${esc(programShort(S.program))}<svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M2 3.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
    <div class="menu" role="menu" hidden>${PROGRAMS.map((x) => `<button role="menuitemradio" data-act="prog-switch" data-v="${x.id}" aria-checked="${S.program === x.id}"><span><b>${esc(x.short)}</b><small>${esc(x.name)}</small></span></button>`).join("")}</div></div>`;
  const progMenu = (open) => {
    const m = $(".pp .menu"), b = $(".pp .pill");
    if (!m) return;
    m.hidden = !open;
    b.setAttribute("aria-expanded", open);
  };

  const hasTTS = "speechSynthesis" in window && "SpeechSynthesisUtterance" in window;
  const RATE = { s: 0.85, m: 1, l: 1.2 };
  const SPK = '<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M1 4.5h2l3-2.5v8L3 7.5H1z" fill="currentColor"/><path d="M8 4a2.5 2.5 0 010 4M9.5 2.5a5 5 0 010 7" stroke="currentColor" stroke-width="1.2" fill="none" stroke-linecap="round"/></svg>';
  let say = null;
  const sayAllLabel = (playing = say && say.id === ui.id) => (playing ? t("■ 멈추기", "■ Stop") : t("▶ 이 장 듣기", "▶ Listen to chapter"));
  const numBtn = (v, i) => {
    const on = say && say.id === ui.id && say.k === i;
    return `<button class="n nb${on ? " on" : ""}" data-act="say-from" data-i="${i}" data-n="${v.n}" aria-label="${t("여기서부터 듣기", "Listen from here")}">${on ? SPK : v.n}</button>`;
  };
  function sayHalt() { if (hasTTS) speechSynthesis.cancel(); }
  function sayStart(d, ks) { sayHalt(); const s = (say = { id: d.id, ks, k: -1, j: 0, verses: chapterVerses(d) }); ccmDuck(); sayNext(s); }
  function sayNext(s) {
    if (say !== s) return;
    if (s.j >= s.ks.length) { say = null; sayUI(); ccmDuck(); return; }
    const i = s.ks[s.j++], text = s.verses[i].text.replace(/\bLORD\b/g, "Lord");
    s.k = i; sayUI();
    if (!hasTTS) return sayNext(s);
    const u = new SpeechSynthesisUtterance(text);
    u.lang = /[가-힣]/.test(text) ? "ko-KR" : "en-US";
    u.rate = RATE[S.rate] || 1;
    u.onend = u.onerror = () => sayNext(s);
    speechSynthesis.speak(u);
  }
  function sayStop() { if (!say) return; say = null; sayHalt(); sayUI(); ccmDuck(); }
  function sayUI() {
    const listen = $('[data-act="say-all"]');
    if (listen) listen.textContent = sayAllLabel();
    document.querySelectorAll(".verse[data-i]").forEach((li) => li.classList.toggle("speaking", !!say && say.id === ui.id && say.k === +li.dataset.i));
    document.querySelectorAll(".nb").forEach((b) => {
      const i = +b.dataset.i, on = !!say && say.id === ui.id && say.k === i;
      if (on !== b.classList.contains("on")) { b.classList.toggle("on", on); b.innerHTML = on ? SPK : esc(b.dataset.n); }
    });
    document.body.classList.toggle("playing", !!say);
  }

  const CCM_TRACKS = ["audio/ccm-1.mp3", "audio/ccm-2.mp3", "audio/ccm-3.mp3"];
  const ccm = { on: false, audio: null, i: 0 };
  function ccmEnsure() {
    if (ccm.audio) return ccm.audio;
    const a = new Audio();
    a.preload = "auto";
    a.addEventListener("ended", () => {
      if (!ccm.on) return;
      ccm.i = (ccm.i + 1) % CCM_TRACKS.length;
      a.src = CCM_TRACKS[ccm.i];
      a.play().catch(() => {});
    });
    ccm.audio = a;
    return a;
  }
  function ccmDuck() {
    if (!ccm.audio) return;
    const player = $(".esv-audio");
    ccm.audio.volume = say || (player && !player.paused && !player.error) ? 0.18 : 0.55;
  }
  function ccmStart() {
    const a = ccmEnsure();
    ccm.on = true;
    a.src = CCM_TRACKS[ccm.i];
    ccmDuck();
    a.play().then(ccmLabel).catch(() => { ccm.on = false; ccmLabel(); toast(t("CCM을 시작하지 못했습니다.", "Could not start CCM.")); });
  }
  function ccmStop() {
    ccm.on = false;
    if (!ccm.audio) return;
    ccm.audio.pause();
    ccm.audio.removeAttribute("src");
    ccm.audio.load();
  }
  const CCM_ICO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9.2 18.4a2.6 2.6 0 1 1-2.6-2.6c.55 0 1.06.17 1.48.46V5.9l10.2-2.2v10.5a2.6 2.6 0 1 1-2.6-2.6c.55 0 1.06.17 1.48.46V6.35L9.2 8.05v10.35z"/></svg>';
  function ccmBtnHTML() {
    return `${CCM_ICO}<span>${ccm.on ? t("CCM 끄기", "Stop CCM") : t("CCM 틀기", "Play CCM")}</span>`;
  }
  function ccmLabel() {
    const b = $("[data-act=ccm]");
    if (!b) return;
    b.innerHTML = ccmBtnHTML();
    b.classList.toggle("on", ccm.on);
  }

  function toast(msg) {
    const el = $("#toast");
    el.textContent = msg; el.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 2200);
  }
  function celebrate(msg) {
    const o = document.createElement("div");
    o.className = "confetti";
    const colors = ["#E2AB4E", "#6FC48E", "#74BCCD", "#EE8E7F", "#F3D27A"];
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) for (let i = 0; i < 90; i++) {
      const s = document.createElement("i");
      s.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]};width:${6 + Math.random() * 6}px;height:${8 + Math.random() * 9}px;animation-delay:${Math.random() * .5}s;animation-duration:${1.9 + Math.random() * 1.5}s;--dx:${(Math.random() - .5) * 180}px;--r:${Math.random() * 900 - 450}deg`;
      o.appendChild(s);
    }
    const b = document.createElement("div");
    b.className = "cheer";
    b.setAttribute("role", "status");
    b.innerHTML = `<b aria-hidden="true">✓</b><span>${esc(msg)}</span>`;
    o.appendChild(b);
    document.body.appendChild(o);
    setTimeout(() => o.remove(), 3600);
  }
  function selectReading() {
    ui.view = "read";
    ui.id = focusDay().day.id;
    ui.chapter = 0;
    ui.targetVerse = null;
    ui.back = "home";
  }
  function go(view, showGroups = false, fromSharing = false) {
    if (view === "soon") sharingGroups = !SHOW_MY_GROUPS || fromSharing;
    if (view === "me" && !SHOW_ME) view = "home";
    if (view === "read" && ui.view === "read" && ui.id === focusDay().day.id) return;
    if (view === "soon") listingGroups = showGroups;
    else pendingSession = null;
    if (legacyFlow && view === "community" && !draft) draftRef = ui.view === "read" ? readingReference() : null;
    if (ui.view === view && editingPost) return;
    if (ui.view === "me") editingPost = null;
    if (inFeed()) {
      editingPost = null;
      ++feedRequest;
      feed = { posts: [] };
      audience = "private";
    }
    if (!legacyFlow) audience = "private";
    if (view === "read") {
      selectReading();
      if (!roster) refreshGroup();
    } else ui.view = view;
    if (view !== "journal") ui.journalEdit = null;
    if (view === "me") loadMe();
    else if (view === "forum") { if (forumBusy) render(); else openForum(); }
    else if (view === "community") loadFeed();
    else render();
    window.scrollTo(0, 0);
    if (view === "soon") refreshGroup();
  }
  function savedNotes() {
    return PLAN.days.filter((d) => M.notes[d.id] && M.notes[d.id].text);
  }
  function noteCount() { return savedNotes().length; }
  function saveNote(id, sel) {
    const box = $(sel || "#note");
    const text = box ? box.value.trim() : "";
    if (text) M.notes[id] = { text, name: S.name || "", at: Date.now() };
    else if (M.notes[id] && M.notes[id].text) {
      if (box) box.value = M.notes[id].text;
      saveM();
      return false;
    }
    saveM();
    return true;
  }
  function exportNotes() {
    const rows = savedNotes();
    if (!rows.length) { toast(t("아직 내보낼 묵상이 없습니다.", "There are no reflections to export yet.")); return; }
    const who = S.name || t("나", "You");
    const lines = [
      t("HIM 2027 · 개인 묵상", "HIM 2027 · Personal reflections"),
      t("이름: ", "Name: ") + who,
      t("내보낸 날짜: ", "Exported: ") + todayKey(),
      ""
    ];
    rows.forEach((d) => {
      const note = M.notes[d.id];
      lines.push(d.date + " · " + passageLabel(d));
      lines.push(note.text);
      lines.push("");
    });
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "HIM-reflections-" + todayKey() + ".txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(t("묵상을 내보냈습니다.", "Reflections exported."));
  }

  const acts = {
    sharing(el) {
      if (ui.view !== el.dataset.v) go(el.dataset.v, true, true);
    },
    "forum-send"() {
      const text = $("#forum-text").value.trim();
      if (!text) return $("#forum-text").focus();
      loadForum({action:"create",text});
    },
    "forum-delete"(el) {
      if (confirm(forumThread ? t("답변을 삭제할까요?","Delete this reply?") : t("질문과 모든 답변을 삭제할까요?","Delete this question and its replies?")))
        loadForum({action:"delete",id:el.dataset.id});
    },
    "forum-thread"(el) { openForum(forumItems.find(item => item.id === el.dataset.id)); },
    "forum-back"() { openForum(); },
    "forum-refresh"() { loadForum(); },
    "forum-more"() { loadForum(null,true); },

    "me-section"(el) { editingPost = null; meSection = el.dataset.v; render(); },
    "me-retry": loadMe,
    "archive-more": loadArchive,
    "choose-theme"() {
      showPanel(t("양 테마","Lamb theme"), `<button class="btn" data-act="theme" data-v="0">${!lambMonth ? "✓ " : ""}${t("매월 자동 변경","Automatic by month")}</button>
        <div class="lamb-grid">${MONTHS.map(m => `<button data-act="theme" data-v="${m.n}" aria-pressed="${lambMonth === m.n}">
          <img class="lamb-preview" src="icons/${pad(m.n)}-192.png" alt="">${t(m.ko,m.short)}</button>`).join("")}</div>`);
    },
    async theme(el) {
      const month = +el.dataset.v;
      panel.close();
      try {
        await profileChange({action:"theme",month});
        lambMonth = month;
        render();
      } catch { profileError(); }
    },
    async friend(el) {
      if (el.dataset.v === "remove" && !confirm(t("목록에서 삭제할까요?","Remove from this list?"))) return;
      el.disabled = true;
      try {
        await profileChange({action:el.dataset.v,target:el.dataset.id});
        if (ui.view === "me") loadMe();
      } catch { el.disabled = false; profileError(); }
    },
    async "save-profile"(el) {
      const blob = $("#verse-card").cardBlob;
      if (!blob) return;
      el.disabled = true;
      const card = Date.now() + "-" + panel.dataset.key.replaceAll(":","-") + "-" + S.program;
      try {
        await profileAPI("?card=" + card, {method:"PUT",body:blob});
        el.textContent = t("프로필에 저장됨 ✓","Saved to profile ✓");
      } catch {
        el.disabled = false;
        if (el.isConnected) $("#card-status").textContent = t("저장하지 못했어요. 다시 시도해 주세요.","Could not save. Try again.");
      }
    },
    async "remove-card"(el) {
      if (!confirm(t("프로필에서 이 카드를 삭제할까요?","Delete this card from your profile?"))) return;
      try {
        await profileAPI("?card=" + el.dataset.id,{method:"DELETE"});
        if (ui.view === "me") loadMe();
      } catch { profileError(); }
    },

    nudge(el) {
      if (roster?.group && !el.disabled) refreshGroup({ action: "nudge", target: el.dataset.id, code: roster.group.code });
    },
    "nudge-dismiss"() {
      const key = "him-nudges:" + Auth.user.id;
      const seen = readJSON(key, {});
      seen[roster.group.code] = Math.max(...unreadNudges().map(p => p.receivedAt));
      try { localStorage.setItem(key, JSON.stringify(seen)); }
      catch { roster.people.forEach(p => { p.receivedAt = 0; }); }
      render();
    },
    annotate(el) { editVerse(el.dataset.key, el.querySelector("span").textContent); },
    async "share-card"() {
      if (!shareFile) return;
      const status = $("#card-status");
      try { await navigator.share({files:[shareFile]}); }
      catch (error) {
        if (error.name !== "AbortError") status.textContent = t("이미지를 저장한 뒤 공유해 주세요.", "Save the image to share it instead.");
      }
    },
    highlight(el) { updateMark({ color: el.dataset.color }); },
    bookmark() { updateMark({ bookmark: !marks[panel.dataset.key]?.bookmark }); },
    "my-groups"() { go("soon", true); },
    saved: savedVerses,
    "close-panel"() { panel.close(); },
    "jump-verse"(el) { jumpVerse(el.dataset.key); },
    "esv-retry"(el) { const section = el.closest(".esv-chapter"); loadEsvChapter(section).then(() => revealVerse(section)); },
    chapter(el) { turnChapter(Number(el.dataset.step)); },
    "group-refresh"() { refreshGroup(); },
    "group-list"() {
      if (posting || editingPost) return;
      listingGroups = true;
      ++feedRequest;
      render();
      window.scrollTo(0, 0);
    },
    "group-switch"(el) {
      refreshGroup({action:"switch", code:el.dataset.code});
    },
    "group-toggle"(el) {
      const form = $("#group-form");
      form.hidden = !form.hidden;
      el.setAttribute("aria-expanded", String(!form.hidden));
      el.textContent = form.hidden ? "+" : "−";
      if (!form.hidden) form.scrollIntoView({ block: "nearest" });
    },
    "group-create"() {
      const name = $("#group-name").value.trim();
      if (!name) return toast(t("그룹 이름을 입력해 주세요.", "Enter a group name."));
      refreshGroup({ action: "create", name, add:true });
    },
    "group-join"() {
      const code = rawInvite($("#group-code").value);
      if (!/^(?:[A-HJ-NP-Z2-9]{8}|[A-F0-9]{12})$/.test(code)) return toast(t("그룹 코드를 확인해 주세요.", "Check your invite code."));
      refreshGroup({ action: "join", code, add:true });
    },
    "prayer-edit"(el) {
      const person = roster.people.find(p => p.id === el.dataset.id);
      showPanel(person.name + " · " + t("기도제목","Prayer requests"), `
        <label for="prayer-text">${t("한 줄에 하나씩 적어 주세요.", "Enter one request per line.")}</label>
        <textarea id="prayer-text" maxlength="2000">${esc(person.prayer?.text || "")}</textarea>
        <div role="alert" id="prayer-error"></div>
        <button class="btn primary" data-act="prayer-save" data-code="${esc(roster.group.code)}" data-id="${esc(person.id)}" data-revision="${esc(person.prayer?.revision || "")}">${t("저장","Save")}</button>`);
    },
    async "prayer-save"(el) {
      const {code, id:target, revision} = el.dataset;
      const field = $("#prayer-text");
      const text = field.value.trim();
      if (!text && !revision) return field.focus();
      if (!text && !confirm(t("기도제목을 모두 지울까요?", "Clear this prayer list?"))) return;
      field.disabled = el.disabled = true;
      try {
        const result = await Auth.loadGroup({action:"prayer", code, target, revision, text});
        if (ui.view !== "soon" || roster?.group?.code !== code) return;
        roster = result;
        if (el.isConnected) panel.close();
        render();
        toast(t("저장했습니다.", "Saved."));
      } catch (err) {
        if (!el.isConnected) return;
        field.disabled = el.disabled = false;
        $("#prayer-error").textContent = err.message === "stale"
          ? t("다른 멤버가 수정했어요. 내용을 복사한 후 닫고 새로고침해 주세요.", "Another member edited this list. Copy your changes, close and refresh.")
          : t("저장하지 못했어요. 다시 시도해 주세요.", "Couldn’t save. Please try again.");
      }
    },
    "group-leave"() {
      if (confirm(t("그룹에서 나갈까요? 개인 통독 기록은 유지됩니다.", "Leave this group? Your reading progress will be saved."))) {
        refreshGroup({ action: "leave", code: roster.group.code });
      }
    },
    "group-invite"() {
      showPanel(t("그룹 초대 코드", "Group invite code"), `
        <strong class="invite-code">${esc(displayInvite(roster.group.code))}</strong>
        <p class="sub">${t("코드를 아는 사람은 누구나 참여할 수 있어요. 그룹 멤버에게만 공유해 주세요.", "Anyone with this code can join. Share it only with your group.")}</p>
        <button class="btn primary" data-act="group-copy">${t("복사", "Copy")}</button>`);
    },
    async "group-copy"(el) {
      const code = displayInvite(roster.group.code);
      try {
        await navigator.clipboard.writeText(code);
        el.textContent = t("복사됨", "Copied");
      } catch { prompt(t("그룹 코드", "Invite code"), code); }
    },
    "global-board": loadGlobalBoard,
    "board-retry": loadGlobalBoard,
    "feed-refresh"() { if (ui.view === "soon") refreshGroup(); else loadFeed(); },
    "feed-more"() { loadFeed(true); },
    "session-open"() {
      const dialog = $("#session-dialog");
      promptedDay = ui.id;
      dialog.innerHTML = sessionComposer();
      dialog.oncancel = e => { if (posting) e.preventDefault(); };
      dialog.showModal();
    },
    "session-close"() { $("#session-dialog").close(); },
    "session-group"() { pendingSession = ui.id; go("soon"); },
    publish() {
      if (ui.view === "read") {
        const text = $("#reflection").value.trim();
        if (!text) return $("#reflection").focus();
        if (!roster?.group) return;
        return changePost({ action:"create", text, reference:{...readingReference(), dayId:ui.id}, visibility:"group" });
      }
      if (!draft.trim()) return $("#reflection").focus();
      changePost({action:"create", text:draft.trim(), reference:draftRef, visibility:audience});
    },
    "post-edit"(el) {
      const post = ui.view === "me" ? myProfile.posts.find(p => p.id === el.dataset.id) : feed.posts.find(p => p.mine && p.id === el.dataset.id);
      if (!post || posting) return;
      editingPost = { ...post };
      render();
      $("#post-text").focus();
    },
    "post-cancel"() { editingPost = null; render(); },
    "post-save"() {
      const { id, text, visibility, previousGroup } = editingPost;
      if (!text.trim()) return $("#post-text").focus();
      if (previousGroup) return toast(t("공개 범위를 선택해 주세요.", "Choose a new audience."));
      changePost({ action:"edit", id, text:text.trim(), visibility });
    },
    "post-delete"(el) {
      if (confirm(t("이 게시글을 삭제할까요?", "Delete this post?"))) changePost({action:"delete", id:el.dataset.id});
    },
    "share-note"() {
      const text = $("#note").value.trim();
      if (!text) return $("#note").focus();
      if (posting || (draft && draft !== text && !confirm(t("작성 중인 글을 바꿀까요?", "Replace your draft?")))) return;
      saveNote(ui.id);
      draftRef = readingReference();
      draft = text;
      audience = "private";
      go("community");
    },
    "group-info"(el) {
      const help = $("#group-help");
      help.hidden = !help.hidden;
      el.setAttribute("aria-expanded", String(!help.hidden));
    },
    "home-info"() { showPanel(t("안내", "Info"), infoHTML()); },
    vision() { $("#vision").showModal(); },
    nav(el) { if (!Auth.user) return; go(el.dataset.v); },
    "kakao-login"() {
      if (!Auth.login()) toast(t("카카오 로그인을 아직 연결하지 못했습니다.", "Kakao login is not connected yet."));
    },
    async "kakao-logout"() {
      clearTimeout(syncTimer);
      await syncProgress().catch(() => {});
      await Auth.logout();
      ++feedRequest;
      feed = { posts: [] };
      draft = "";
      draftRef = null;
      audience = "private";
      ++profileRequest;
      myProfile = null;
      lambMonth = 0;
      sessionDrafts.clear();
      forumDrafts.clear();
      pendingSession = null;
      M = { days: [], read: {}, notes: {}, shared: {} };
      marks = {};
      roster = null;
      render();
      toast(t("로그아웃했습니다.", "Logged out."));
    },
    "copy-kakao"() {
      const done = () => toast(t("카카오톡 ID를 복사했습니다.", "KakaoTalk ID copied."));
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(CONTACT_ID).then(done).catch(() => toast(CONTACT_ID));
      else toast(CONTACT_ID);
    },
    "setup-lang"(el) { S.lang = el.dataset.v; saveS(); render(); },
    "setup-prog"(el) { ui.setup.program = el.dataset.v; render(); },
    "setup-go"() {
      if (!Auth.user) { toast(t("카카오로 로그인해야 합니다.", "You need to log in with Kakao.")); return; }
      S.lang = S.lang || "ko";
      S.program = ui.setup.program || "woori";
      S.onboarded = true;
      saveS(); go("home"); refreshGroup();
    },
    "set-lang"(el) { S.lang = el.dataset.v; saveS(); render(); },
    "set-size"(el) { S.size = el.dataset.v; saveS(); render(); },
    "set-rate"(el) { S.rate = el.dataset.v; saveS(); render(); },
    "set-prog"(el) { S.program = el.dataset.v; saveS(); render(); toast(t(programName(S.program) + "로 바꿨습니다.", "Switched to " + programName(S.program) + ".")); },
    "prog-menu"() { progMenu($(".pp .menu").hidden); },
    "prog-switch"(el) {
      const draft = $("#note")?.value;
      sayStop();
      S.program = el.dataset.v;
      saveS();
      render();
      if ($("#note")) $("#note").value = draft;
    },
    "plan-date"(el) { ui.planDate = el.dataset.v; render(); },
    open(el) {
      if (!legacyFlow && !roster && !groupBusy) refreshGroup();
      if (!legacyFlow) audience = "private";
      if (ui.view === "community") {
        if (editingPost || posting) return;
        ++feedRequest;
        ui.back = "community";
      }
      if (ui.view === "plan" || ui.view === "home" || ui.view === "soon" || ui.view === "journal") ui.back = ui.view;
      ui.view = "read"; ui.chapter = 0; ui.id = el.dataset.id; render(); window.scrollTo(0, 0);
    },
    "journal-save"() {
      const d = focusDay().day;
      const box = $("#journal-note");
      if (!box || !box.value.trim()) { toast(t("묵상을 적어 주세요.", "Write a reflection first.")); return; }
      saveNote(d.id, "#journal-note");
      render();
      celebrate(t("묵상을 남겼습니다!", "Reflection saved!"));
    },
    "journal-edit"(el) {
      ui.journalEdit = el.dataset.id;
      render();
      const box = $("#journal-edit");
      if (box) { box.focus(); box.scrollIntoView({ block: "center" }); }
    },
    "journal-edit-cancel"() { ui.journalEdit = null; render(); },
    "journal-edit-save"() {
      const id = ui.journalEdit;
      const box = $("#journal-edit");
      if (!id) return;
      if (!box || !box.value.trim()) { toast(t("묵상을 적어 주세요.", "Write a reflection first.")); return; }
      saveNote(id, "#journal-edit");
      ui.journalEdit = null;
      render();
      celebrate(t("묵상을 남겼습니다!", "Reflection saved!"));
    },
    "note-edit"(el) {
      ui.back = "journal";
      ui.view = "read"; ui.chapter = 0; ui.id = el.dataset.id; render();
      const box = $("#note");
      if (box) { box.focus(); box.scrollIntoView({ block: "center" }); }
    },
    "export-notes"() { exportNotes(); },
    back() { go(ui.back || "home"); },
    finish() {
      const id = ui.id;
      const had = !!(M.notes[id] && M.notes[id].text);
      const logged = saveNote(id);
      const cleared = had && !logged;
      if (!M.read[id]) { M.read[id] = true; markActive(); saveM(); if (!logged) toast(cleared ? t("묵상을 비웠습니다.", "Reflection cleared.") : t("오늘 읽기를 기록했습니다.", "Reading saved.")); }
      else { saveM(); if (!logged) toast(cleared ? t("묵상을 비웠습니다.", "Reflection cleared.") : t("묵상을 저장했습니다.", "Reflection saved.")); }
      render();
      if (logged) celebrate(t("묵상을 남겼습니다!", "Reflection saved!"));
    },
    unread() { delete M.read[ui.id]; saveM(); render(); },
    async "say-all"() {
      const player = $(".esv-audio");
      if (player) {
        if (!player.paused) {
          player.pause();
          player.currentTime = 0;
          return;
        }
        const error = $(".audio-error");
        error.hidden = true;
        if (player.error) player.load();
        player.playbackRate = RATE[S.rate] || 1;
        try { await player.play(); }
        catch (e) { if (e.name !== "AbortError") error.hidden = false; }
        return;
      }
      const d = dayById(ui.id);
      if (say && say.id === d.id) return sayStop();
      sayStart(d, chapterVerses(d).map((_, i) => i));
    },
    ccm() {
      if (ccm.on) ccmStop();
      else ccmStart();
      ccmLabel();
    },
    "say-from"(el) {
      const d = dayById(ui.id), i = +el.dataset.i;
      if (say && say.id === d.id && say.k === i) return sayStop();
      sayStart(d, chapterVerses(d).map((_, j) => j).slice(i));
    },
    "reset-ask"() { $("#reset").innerHTML = `<span class="sub">${t("읽음 표시와 묵상을 모두 지울까요?", "Erase read marks and reflections?")}</span><button class="btn danger" data-act="reset-yes">${t("지우기", "Erase")}</button><button class="btn" data-act="reset-no">${t("취소", "Cancel")}</button>`; },
    "reset-no"() { render(); },
    "reset-yes"() { M = { days: [], read: {}, notes: {}, shared: {} }; saveM(); render(); toast(t("진행 기록을 초기화했습니다.", "Progress reset.")); }
  };

  document.addEventListener("click", (e) => { if (!e.target.closest(".pp")) progMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { progMenu(false); } });
  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (el && acts[el.dataset.act]) acts[el.dataset.act](el);
  });
  document.addEventListener("input", (e) => {
    if (e.target.id === "forum-text") forumDrafts.set(forumKey(), e.target.value);
    if (e.target.id === "post-text" && editingPost) editingPost.text = e.target.value;
    if (e.target.id === "reflection") {
      if (ui.view === "read") sessionDrafts.set(ui.id, e.target.value);
      else draft = e.target.value;
    }
    if (e.target.id === "group-code" && !e.isComposing) {
      const field = e.target;
      const before = field.value.slice(0, field.selectionStart);
      const cursor = displayInvite(before).length;
      field.value = displayInvite(field.value);
      field.setSelectionRange(cursor, cursor);
      return;
    }
    if (e.target.id !== "note" || ui.view !== "read" || !ui.id) return;
    if (e.target.value.trim()) return;
    if (!M.notes[ui.id]) return;
    delete M.notes[ui.id];
    saveM();
  });

  async function boot() {
    await Auth.init();
    const login = new URLSearchParams(location.search).get("login");
    if (Auth.user) {
      S.name = Auth.user.name || "";
      // The former browser-wide cache has no owner. Recover older notes from
      // this account's server record instead of importing another user's data.
      M = mergeMeta(M, readJSON(metaKey(), {}));
      marks = readJSON(markKey(), {});
      await Promise.all([pullProgress(), profileAPI("?theme=1").then(data => { lambMonth = data.month || 0; }).catch(() => {})]);
    }

    if (login) {
      history.replaceState({}, "", location.pathname);
      if (login === "ok") toast(t("카카오로 로그인했습니다.", "Logged in with Kakao."));
      else if (login === "setup") toast(t("카카오 로그인을 아직 연결하지 못했습니다.", "Kakao login is not connected yet."));
      else if (login === "cancel") toast(t("카카오 로그인을 취소했습니다.", "Kakao login was canceled."));
      else toast(t("카카오 로그인에 실패했습니다.", "Kakao login failed."));
    }
    render();
    if (Auth.user && ui.view === "home") refreshGroup();
  }
  boot();
})();
