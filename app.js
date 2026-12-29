"use strict";
const KEY = "vj.entries.v1";
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromIso = (s) => new Date(s + "T12:00:00");
const today = () => iso(new Date());
const nice = (s) => fromIso(s).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" });
const hourName = (h) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;

const TYPES = {
  food: "Food or drink", water: "Water", medicine: "Medicine", exercise: "Exercise", breathing: "Breathing",
  shower: "Head bath", phone: "Phone talk", screen: "Screen or TV", people: "Talking to people", sleep: "Sleep", note: "Note",
};
const DAIRY = /milk|curd|paneer|cheese|butter|ghee|yog(h)?urt|lassi|payasam/i;
const PROTEIN = /egg|fish|chicken|mutton|meat|dal|dhal|sambar|paneer|curd|milk|bean|chickpea|chana|sprout|soya|tofu|nut|idli|dosa/i;

const NONE = { medicine: "No medicine today", nightmed: "No night medicine", offmoment: "No off moment today" };
// Only the key items count, so a rest day without exercise does not look like a failure.
const meal = (name) => (l) => l.some((e) => e.type === "food" && e.meal === name);
const none = (l, what) => l.some((e) => e.type === "none" && e.what === what);
const KEY_ITEMS = [
  ["Morning", [
    ["Sleep", (l) => l.some((e) => e.type === "sleep"), "sleep", { hour: 6 }],
    ["Breakfast", meal("Breakfast"), "food", { meal: "Breakfast", hour: 8 }],
    ["Medicine", (l) => l.some((e) => e.type === "medicine") || none(l, "medicine"), "medicine", { hour: 9 }, "medicine"]]],
  ["Day", [
    ["Lunch", meal("Lunch"), "food", { meal: "Lunch", hour: 13 }],
    ["Water", (l) => l.some((e) => e.type === "water"), "water", { hour: 14 }]]],
  ["Evening", [
    ["Dinner", meal("Dinner"), "food", { meal: "Dinner", hour: 20 }],
    ["Off moment?", (l) => l.some((e) => e.type === "attack") || none(l, "offmoment"), "attack", { hour: 18 }, "offmoment"]]],
  ["Night", [
    ["Night medicine", (l) => l.some((e) => e.type === "medicine" && e.hour >= 20) || none(l, "nightmed"), "medicine", { hour: 21 }, "nightmed"]]],
];
function filled(d) {
  const l = on(d), all = KEY_ITEMS.flatMap(([, items]) => items);
  return Math.round((100 * all.filter(([, done]) => done(l)).length) / all.length);
}
const bar = (pct) => `<span class="bar"><span style="width:${pct}%"></span></span>`;
function progressSheet() {
  const l = on(day);
  sheet.innerHTML = `<h2>${esc(nice(day))}: ${filled(day)}% filled</h2>` + KEY_ITEMS.map(([part, items]) => {
    const pct = Math.round((100 * items.filter(([, done]) => done(l)).length) / items.length);
    return `<div class="card part"><b>${part}: ${pct}%</b>${bar(pct)}${items.map(([name, done, , , no], i) => done(l) ? `<div>${name} ✓</div>` :
      `<div class="grid"><button data-miss="${part}:${i}" class="${no ? "" : "wide"}">+ ${name}</button>${no ? `<button data-none="${no}">${NONE[no].replace(" today", "")}</button>` : ""}</div>`).join("")}</div>`;
  }).join("") + `<p><button data-close style="width:100%">Close</button></p>`;
  if (!sheet.open) sheet.showModal();
}

let entries = load();
let day = today(), tab = "day", month = today().slice(0, 7), range = 7;

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(entries)); }
  catch { alert("Could not save on this phone. Is private browsing on?"); }
  Drive.queue();
}
const live = () => entries.filter((e) => !e.del);
const on = (d) => live().filter((e) => e.date === d).sort((a, b) => a.hour - b.hour || a.updated - b.updated);
// Keep the newest copy of each entry, so two phones or a restore never lose edits.
function merge(a, b) {
  const map = new Map();
  for (const e of [...a, ...b]) if (e && e.id && (!map.has(e.id) || map.get(e.id).updated < e.updated)) map.set(e.id, e);
  return [...map.values()];
}
const minutesSlept = (e) => {
  const m = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  return (m(e.wake) - m(e.bed) + 1440) % 1440;
};
const dur = (min) => (min >= 60 ? `${Math.floor(min / 60)} hr ${min % 60 ? (min % 60) + " min" : ""}` : `${min} min`).trim();

function label(e) {
  switch (e.type) {
    case "food": return `${e.meal}: ${e.text} (${e.portion})`;
    case "water": return `Water, ${e.glasses} glass${e.glasses > 1 ? "es" : ""}`;
    case "medicine": return `Medicine: ${e.text}`;
    case "exercise": return `${e.kind}, ${dur(e.minutes)}`;
    case "breathing": return `Breathing, ${dur(e.minutes)}`;
    case "shower": return "Head bath";
    case "phone": return `Phone talk, ${dur(e.minutes)}`;
    case "screen": return `${e.kind}, ${dur(e.minutes)}`;
    case "people": return `Talking to people, ${dur(e.minutes)}`;
    case "sleep": return `Woke up. Slept ${dur(minutesSlept(e))} (${e.bed} to ${e.wake})`;
    case "attack": return `${e.what === "Head spinning" ? "Head spinning (vertigo)" : e.what === "Headache" ? "Headache (migraine)" : e.what}, ${e.severity.toLowerCase()}. ${e.start}. Vomiting: ${e.vomit.toLowerCase()}${e.text ? ". " + e.text : ""}`;
    case "none": return NONE[e.what];
    default: return e.text;
  }
}

/* Screens */
function render() {
  document.querySelectorAll("nav [data-tab]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
  $("#view").innerHTML = { day: dayView, history: historyView, trends: trendsView, share: shareView }[tab]();
  if (tab === "day") $(".dates [aria-pressed=true]")?.scrollIntoView({ inline: "center", block: "nearest" });
}

function dayView() {
  const dates = [];
  for (let i = -14; i <= 3; i++) { const d = fromIso(day); d.setDate(d.getDate() + i); if (iso(d) <= today()) dates.push(iso(d)); }
  const list = on(day);
  const hours = [...new Set([...Array.from({ length: 18 }, (_, i) => i + 5), ...list.map((e) => e.hour)])].sort((a, b) => a - b);
  const water = list.filter((e) => e.type === "water").reduce((n, e) => n + e.glasses, 0);
  return `<header><h1>${esc(nice(day))}</h1><div class="dates">${dates.map((d) =>
    `<button data-day="${d}" aria-pressed="${d === day}" class="${on(d).length ? "has" : ""}" aria-label="${esc(nice(d))}">${fromIso(d).toLocaleDateString("en-IN", { weekday: "narrow" })}<br>${fromIso(d).getDate()}</button>`).join("")}</div>
    <label class="pick">Other date<input type="date" id="jump" max="${today()}" value="${day}" aria-label="Pick any date"></label></header>
  <div class="pad"><button class="progress" data-progress>${day === today() ? "Today" : "This day"}: ${filled(day)}% filled${bar(filled(day))}</button><div class="card water-row"><b>Water: ${water} glass${water === 1 ? "" : "es"}</b><button data-water>+ 1 glass</button></div>
  ${hours.map((h) => `<div class="hour"><b>${hourName(h)}</b><div>${list.filter((e) => e.hour === h).map((e) =>
    `<button class="${e.type}" data-edit="${e.id}">${esc(label(e))}</button>`).join("")}
    <button class="add" data-add="${h}" aria-label="Add at ${hourName(h)}">+ Add</button></div></div>`).join("")}</div>`;
}

function historyView() {
  const first = fromIso(month + "-01");
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array(first.getDay()).fill("<span></span>");
  let bad = 0;
  for (let n = 1; n <= count; n++) {
    const d = `${month}-${pad(n)}`, hit = on(d).some((e) => e.type === "attack");
    if (hit) bad++;
    cells.push(`<button data-open="${d}" class="${hit ? "bad" : ""}" ${d > today() ? "disabled" : ""} aria-label="${esc(nice(d))}${hit ? ", off moment" : ""}">${n}</button>`);
  }
  const attacks = live().filter((e) => e.type === "attack" && e.date.startsWith(month)).sort((a, b) => (b.date + pad(b.hour)).localeCompare(a.date + pad(a.hour)));
  return `<header><h1>${first.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h1></header><div class="pad">
  <div class="grid"><button data-month="-1">‹ Earlier</button><button data-month="1">Later ›</button></div>
  <div class="card"><span class="big">${bad}</span> day${bad === 1 ? "" : "s"} with an off moment</div>
  <div class="cal">${["S", "M", "T", "W", "T", "F", "S"].map((x) => `<b>${x}</b>`).join("")}${cells.join("")}</div>
  <div class="small">Tap a day to add or fix it.</div>
  ${attacks.map((e) => `<div class="card"><b>${esc(nice(e.date))}, ${hourName(e.hour)}</b><br>${esc(label(e))}</div>`).join("")}</div>`;
}

// Each clue looks only at what happened before the first attack of the day.
const CLUES = [
  ["Slept less than 6 hours", (l) => { const s = l.filter((e) => e.type === "sleep"); return s.length ? s.reduce((n, e) => n + minutesSlept(e), 0) < 360 : null; }],
  ["Head bath", (l) => l.some((e) => e.type === "shower")],
  ["Screen or TV over 3 hours", (l) => l.filter((e) => e.type === "screen").reduce((n, e) => n + e.minutes, 0) > 180],
  ["Phone talk over 1 hour", (l) => l.filter((e) => e.type === "phone").reduce((n, e) => n + e.minutes, 0) > 60],
  ["Had dairy", (l) => { const f = l.filter((e) => e.type === "food"); return f.length ? f.some((e) => DAIRY.test(e.text)) : null; }],
];
function trendsView() {
  const days = [...new Set(live().map((e) => e.date))];
  const bad = [], good = [];
  for (const d of days) {
    const l = on(d), a = l.find((e) => e.type === "attack");
    if (a) bad.push(l.filter((e) => e.type === "sleep" || e.hour <= a.hour));
    else if (d < today()) good.push(l);
  }
  const rate = (set, test) => { const r = set.map(test).filter((x) => x !== null); return `${r.filter(Boolean).length} of ${r.length}`; };
  const body = bad.length < 3 ? `<div class="card">Clues appear after 3 days with an off moment. So far: ${bad.length}.</div>` :
    CLUES.map(([name, test]) => `<div class="card"><b>${name}</b><br>Off-moment days: <span class="big">${rate(bad, test)}</span><br>Other days: ${rate(good, test)}</div>`).join("");
  return `<header><h1>Possible causes</h1></header><div class="pad">${body}<div class="small">These are clues to discuss with a doctor, not a diagnosis.</div></div>`;
}

function reportDays() {
  const from = new Date(); from.setDate(from.getDate() - range + 1);
  return [...new Set(live().map((e) => e.date))].filter((d) => d >= iso(from)).sort().reverse();
}
function shareView() {
  const days = reportDays();
  return `<header><h1>Share my day</h1></header><div class="pad">
  <div class="noprint pad" style="padding:0">
  <div class="three">${[7, 30, 90].map((n) => `<button data-range="${n}" aria-pressed="${n === range}">${n} days</button>`).join("")}</div>
  <button class="primary" data-print>Save as PDF</button>
  <button data-send>Send short summary</button>
  <button data-drive>${window.CONFIG.GOOGLE_CLIENT_ID ? "Back up to Google Drive" : "Google Drive not set up yet"}</button>
  <div class="small" id="drive">${esc(Drive.status)}</div>
  <button data-export>Download a backup file</button>
  <label for="restore">Restore from a backup file</label><input type="file" id="restore" accept="application/json,.json">
  </div>
  <h2>Report: last ${range} days</h2>
  ${days.length ? `<table><tr><th>Day</th><th>What happened</th></tr>${days.map((d) => `<tr><td>${esc(nice(d))}</td><td>${on(d).map((e) => `${hourName(e.hour)}: ${esc(label(e))}`).join("<br>")}</td></tr>`).join("")}</table>` : `<div class="card">No entries yet.</div>`}</div>`;
}
function summary() {
  const days = reportDays(), attacks = days.flatMap(on).filter((e) => e.type === "attack");
  return `My Day, last ${range} days: ${attacks.length} off moment(s) on ${new Set(attacks.map((e) => e.date)).size} day(s).\n` +
    attacks.map((e) => `${nice(e.date)} ${hourName(e.hour)}: ${label(e)}`).join("\n");
}

/* Forms */
const options = (list, now) => list.map((o) => `<option ${o === now ? "selected" : ""}>${esc(o)}</option>`).join("");
const select = (name, text, list, now) => `<label for="f-${name}">${text}</label><select id="f-${name}" name="${name}">${options(list, now)}</select>`;
const input = (name, text, value, extra = "") => `<label for="f-${name}">${text}</label><input id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>`;
const minutes = (now = 30) => `<label for="f-minutes">How many minutes?</label><input id="f-minutes" name="minutes" type="number" inputmode="numeric" min="1" max="1440" required value="${now}">`;
const FIELDS = {
  food: (e) => select("meal", "Which meal?", ["Breakfast", "Lunch", "Dinner", "Snack", "Drink"], e.meal) +
    input("text", "What did you have?", e.text ?? "", 'required placeholder="Egg, 2 idli"') + select("portion", "How much?", ["Small", "Normal", "Large"], e.portion || "Normal"),
  water: (e) => `<label for="f-glasses">How many glasses?</label><input id="f-glasses" name="glasses" type="number" min="1" max="20" required value="${e.glasses || 1}">`,
  medicine: (e) => input("text", "Which medicine did you take?", e.text ?? "", 'required list="meds" autocomplete="off"') +
    `<datalist id="meds">${[...new Set(live().filter((x) => x.type === "medicine").map((x) => x.text))].map((m) => `<option value="${esc(m)}">`).join("")}</datalist>`,
  exercise: (e) => select("kind", "What kind?", ["Walk", "Mild workout", "Strength training", "Yoga", "Neck exercise"], e.kind) + minutes(e.minutes),
  breathing: (e) => minutes(e.minutes || 10),
  shower: () => "",
  phone: (e) => minutes(e.minutes),
  screen: (e) => select("kind", "What?", ["Phone screen", "Social media", "Laptop", "TV", "Movie"], e.kind) + minutes(e.minutes || 60),
  people: (e) => minutes(e.minutes),
  sleep: (e) => input("bed", "Went to bed", e.bed || "22:30", 'type="time" required') + input("wake", "Woke up", e.wake || "06:00", 'type="time" required'),
  note: (e) => input("text", "Note", e.text ?? "", "required"),
  attack: (e) => select("what", "What are you feeling?", ["Head spinning", "Headache", "Not feeling right"], e.what) +
    select("start", "How did it start?", ["Room spinning", "Turning my head", "Getting up", "Lying down", "Light-headed", "Not sure"], e.start) +
    select("severity", "How bad?", ["Mild", "Medium", "Severe"], e.severity) +
    select("vomit", "Feel like vomiting?", ["No", "Nausea", "Vomited"], e.vomit) +
    input("text", "Anything else? (optional)", e.text ?? "") +
    `<div class="small">Sudden bad headache, weakness, numbness, double vision or trouble speaking: call 112 now.</div>`,
};

const sheet = $("#sheet");
function chooser(hour) {
  sheet.innerHTML = `<h2>${hourName(hour)}: what did you do?</h2><div class="grid">${Object.entries(TYPES).map(([k, v]) =>
    `<button class="${k}" data-type="${k}" data-hour="${hour}">${v}</button>`).join("")}</div><p><button data-close style="width:100%">Close</button></p>`;
  if (!sheet.open) sheet.showModal();
}
function form(type, entry) {
  const e = entry || {};
  const hour = e.hour ?? new Date().getHours();
  const hint = type === "food" && e.text ? `<div class="card food">Rough guess. Protein food: ${PROTEIN.test(e.text) ? "yes" : "not seen"}. Dairy: ${DAIRY.test(e.text) ? "yes" : "not seen"}.</div>` : "";
  sheet.innerHTML = `<h2>${type === "attack" ? "Off moment" : TYPES[type]}, ${esc(nice(e.date || day))}</h2><form method="dialog" data-kind="${type}" data-id="${e.id || ""}">
    <label for="f-hour">Time</label><select id="f-hour" name="hour">${Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === hour ? "selected" : ""}>${hourName(h)}</option>`).join("")}</select>
    ${FIELDS[type](e)}${hint}<button class="primary">Save</button>
    ${e.id ? `<button type="button" class="danger" data-delete="${e.id}">Delete</button>` : ""}<button type="button" data-close>Cancel</button></form>`;
  if (!sheet.open) sheet.showModal();
}

/* Events */
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if (d.tab) { tab = d.tab; if (tab === "day") day = today(); }
  else if (b.id === "attack") return form("attack");
  else if (d.day || d.open) { day = d.day || d.open; tab = "day"; }
  else if ("progress" in d) return progressSheet();
  else if (d.miss) {
    const [part, i] = d.miss.split(":");
    const [, , type, preset] = KEY_ITEMS.find(([p]) => p === part)[1][Number(i)];
    return form(type, { ...preset });
  } else if (d.none) { add({ type: "none", what: d.none, date: day, hour: d.none === "medicine" ? 9 : d.none === "offmoment" ? 18 : 21 }); render(); return progressSheet(); }
  else if (d.add) return chooser(Number(d.add));
  else if (d.type) return form(d.type, { hour: Number(d.hour) });
  else if (d.edit) { const e = entries.find((x) => x.id === d.edit);
    if (e.type !== "none") return form(e.type, e);
    if (!confirm("Remove this answer?")) return;
    Object.assign(e, { del: true, updated: Date.now() }); persist(); }
  else if ("close" in d) return sheet.close();
  else if (d.delete) {
    if (!confirm("Delete this entry?")) return;
    Object.assign(entries.find((x) => x.id === d.delete), { del: true, updated: Date.now() });
    persist(); sheet.close();
  } else if ("water" in d) { add({ type: "water", glasses: 1, date: day, hour: day === today() ? new Date().getHours() : 12 }); }
  else if (d.month) { const m = fromIso(month + "-01"); m.setMonth(m.getMonth() + Number(d.month)); month = iso(m).slice(0, 7); }
  else if (d.range) range = Number(d.range);
  else if ("print" in d) return window.print();
  else if ("send" in d) {
    if (navigator.share) return navigator.share({ text: summary() }).catch(() => {});
    return navigator.clipboard.writeText(summary()).then(() => alert("Summary copied."));
  } else if ("drive" in d) return Drive.sync(true);
  else if ("export" in d) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(entries)], { type: "application/json" }));
    a.download = `my-day-backup-${today()}.json`; a.click();
    return;
  } else return;
  render();
});
function add(data) { entries.push({ ...data, id: crypto.randomUUID(), updated: Date.now() }); persist(); }
document.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target, data = Object.fromEntries(new FormData(f));
  for (const k of ["hour", "minutes", "glasses"]) if (k in data) data[k] = Number(data[k]);
  const old = entries.find((x) => x.id === f.dataset.id);
  if (old) { Object.assign(old, data, { updated: Date.now() }); persist(); }
  else add({ ...data, type: f.dataset.kind, date: day });
  if (f.dataset.kind === "attack") for (const x of on(day)) if (x.type === "none" && x.what === "offmoment") Object.assign(x, { del: true, updated: Date.now() });
  persist();
  sheet.close(); render();
});
document.addEventListener("change", async (ev) => {
  if (ev.target.id === "jump" && ev.target.value && ev.target.value <= today()) { day = ev.target.value; render(); }
  if (ev.target.id === "restore" && ev.target.files[0]) {
    try {
      const data = JSON.parse(await ev.target.files[0].text());
      if (!Array.isArray(data)) throw new Error();
      entries = merge(entries, data.filter(valid)); persist(); render(); alert("Backup restored.");
    } catch { alert("That file is not a journal backup."); }
  }
});
const valid = (e) => e && typeof e.id === "string" && /^[\w-]+$/.test(e.id) && /^\d{4}-\d\d-\d\d$/.test(e.date) && Number.isInteger(e.hour) && (e.type in TYPES || e.type === "attack" || (e.type === "none" && e.what in NONE));

/* Google Drive backup: the drive.file scope only sees files this app created. */
const Drive = {
  status: "", token: null, expires: 0, timer: null, busy: false,
  say(t) { this.status = t; const el = $("#drive"); if (el) el.textContent = t; },
  queue() { if (this.token && Date.now() < this.expires) { clearTimeout(this.timer); this.timer = setTimeout(() => this.sync(false), 1500); } },
  async signIn() {
    if (this.token && Date.now() < this.expires) return;
    if (!window.google?.accounts) await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://accounts.google.com/gsi/client"; s.onload = ok; s.onerror = no; document.head.append(s); });
    await new Promise((ok, no) => {
      google.accounts.oauth2.initTokenClient({
        client_id: window.CONFIG.GOOGLE_CLIENT_ID, scope: "https://www.googleapis.com/auth/drive.file",
        callback: (r) => { if (r.error) return no(new Error(r.error)); this.token = r.access_token; this.expires = Date.now() + (r.expires_in - 60) * 1000; ok(); },
        error_callback: (e) => no(new Error(e.type)),
      }).requestAccessToken();
    });
  },
  async call(url, opts = {}) {
    const r = await fetch(url, { ...opts, headers: { ...opts.headers, Authorization: "Bearer " + this.token } });
    if (!r.ok) throw new Error("Drive " + r.status);
    return r;
  },
  async sync(interactive) {
    if (!window.CONFIG.GOOGLE_CLIENT_ID) return this.say("Drive backup needs a one-time Google setup.");
    if (this.busy) return this.queue();
    this.busy = true;
    try {
      if (interactive) await this.signIn();
      this.say("Backing up…");
      const api = "https://www.googleapis.com/drive/v3/files";
      const q = encodeURIComponent("name='my-day.json' and trashed=false");
      let id = (await (await this.call(`${api}?q=${q}&fields=files(id)`)).json()).files[0]?.id;
      if (id) entries = merge(entries, (await (await this.call(`${api}/${id}?alt=media`)).json()).filter(valid));
      else id = (await (await this.call(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "my-day.json" }) })).json()).id;
      await this.call(`https://www.googleapis.com/upload/drive/v3/files/${id}?uploadType=media`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entries) });
      try { localStorage.setItem(KEY, JSON.stringify(entries)); } catch {}
      if (!sheet.open) render();
      this.say("Backed up to Google Drive at " + new Date().toLocaleTimeString("en-IN"));
    } catch { this.say("Backup did not work. Your entries are still on this phone. Try again."); }
    finally { this.busy = false; }
  },
};

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
render();
