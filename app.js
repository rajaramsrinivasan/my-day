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
  shower: "Head bath", phone: "Phone talk", screen: "Screen or TV", people: "Talking in person", metime: "Me time", sleep: "Sleep", note: "Note", mood: "Feeling",
};
const DAIRY = /milk|curd|paneer|cheese|butter|ghee|yog(h)?urt|lassi|payasam/i;
const PROTEIN = /egg|fish|chicken|mutton|meat|dal|dhal|sambar|paneer|curd|milk|bean|chickpea|chana|sprout|soya|tofu|nut|idli|dosa/i;

const NONE = { snack: "No snacks today", talk: "No long talking today", metime: "No me time today", exercise: "No exercise today", medicine: "No medicine today", nightmed: "No night medicine", offmoment: "No off moment today" };
// The day is a short list of key moments. Each answer records its own time, so irregular habits show up.
const meal = (name) => (e) => e.type === "food" && e.meal === name;
const of = (...types) => (e) => types.includes(e.type);
const q = (title, match, type, preset = {}, no = null) => ({ title, match, type, preset, no });
const once = (item) => ({ ...item, once: true });
const PARTS = [
  ["Morning", [
    once(q("When did you sleep and wake up?", of("sleep"), "sleep")),
    once(q("Breakfast", meal("Breakfast"), "food", { meal: "Breakfast" })),
    q("Medicines", of("medicine"), "medicine", {}, "medicine")]],
  ["Day", [
    once(q("Lunch", meal("Lunch"), "food", { meal: "Lunch" })),
    q("Snacks or munching", (e) => e.type === "food" && ["Snack", "Drink"].includes(e.meal), "food", { meal: "Snack" }, "snack")]],
  ["Evening", [
    once(q("Dinner", meal("Dinner"), "food", { meal: "Dinner" })),
    q("Long talking, phone or in person", of("phone", "people"), "people", {}, "talk"),
    q("Me time, doing nothing", of("metime"), "metime", {}, "metime"),
    q("Any off moment?", of("attack"), "attack", {}, "offmoment")]],
];
const EXTRAS = [
  q("Exercise, yoga or neck moves", of("exercise", "breathing"), "exercise", {}, "exercise"),
  q("Screen or TV", of("screen"), "screen"),
  once(q("Head bath", of("shower"), "shower")),
  q("Note", of("note"), "note"),
];
const answered = (l, item) => l.some((e) => item.match(e) || (e.type === "none" && e.what === item.no));
const percent = (l, items) => Math.round((100 * items.filter((i) => answered(l, i)).length) / items.length);
const filled = (d) => percent(on(d), PARTS.flatMap(([, items]) => items));
const bar = (pct) => `<span class="bar"><span style="width:${pct}%"></span></span>`;
const clock = (e) => e.time || `${pad(e.hour)}:00`;
const at = (e) => {
  const [h, m] = clock(e).split(":").map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`;
};
const mins = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

let entries = load();
let day = today(), tab = "day", month = today().slice(0, 7), range = 7;

function load() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } }
function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(entries)); }
  catch { alert("Could not save on this phone. Is private browsing on?"); }
  Drive.queue();
}
const live = () => entries.filter((e) => !e.del);
const on = (d) => live().filter((e) => e.date === d).sort((a, b) => clock(a).localeCompare(clock(b)) || a.updated - b.updated);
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
    case "people": return `Talking in person, ${dur(e.minutes)}`;
    case "metime": return `Me time, ${dur(e.minutes)}`;
    case "sleep": return `Woke up. Slept ${dur(minutesSlept(e))} (${e.bed} to ${e.wake})`;
    case "attack": return `${e.what === "Head spinning" ? "Head spinning (vertigo)" : e.what === "Headache" ? "Headache (migraine)" : e.what}, ${e.severity.toLowerCase()}. ${e.start}. Vomiting: ${e.vomit.toLowerCase()}${e.text ? ". " + e.text : ""}`;
    case "none": return NONE[e.what];
    case "mood": return `Feeling: ${e.what}`;
    default: return e.text;
  }
}

/* Screens */
function render() {
  document.querySelectorAll("nav [data-tab]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab));
  $("#view").innerHTML = { day: dayView, history: historyView, trends: trendsView, share: shareView }[tab]();
  const on_ = tab === "day" && $(".dates [aria-pressed=true]");
  if (on_) { const s = on_.parentElement; s.scrollLeft += on_.getBoundingClientRect().left + on_.offsetWidth / 2 - s.getBoundingClientRect().left - s.clientWidth / 2; }
}

const ICONS = { Morning: "🌅", Day: "☀️", Evening: "🌙", Extra: "➕" };
let layout = "fill";
const FACES = [["Great", "😄"], ["Good", "🙂"], ["Okay", "😐"], ["Low", "😔"], ["Bad", "😣"]];
function greeting() {
  if (day !== today()) return "Looking back";
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
function feelingCard(l) {
  const mood = l.find((e) => e.type === "mood")?.what;
  return `<div class="card"><b>${day === today() ? "How are you feeling?" : "How did you feel?"}</b><div class="faces">${FACES.map(([name, face]) =>
    `<button data-mood="${name}" aria-pressed="${mood === name}"><span aria-hidden="true">${face}</span>${name}</button>`).join("")}</div></div>`;
}
function setMood(what) {
  const old = on(day).find((e) => e.type === "mood");
  const h = day === today() ? new Date().getHours() : 12;
  const m = day === today() ? new Date().getMinutes() : 0;
  if (!old) return add({ type: "mood", what, date: day, hour: h, time: `${pad(h)}:${pad(m)}` });
  Object.assign(old, { what, updated: Date.now() }); persist();
}
function timeline(l) {
  const rows = l.filter((e) => !["water", "none", "mood"].includes(e.type));
  if (!rows.length) return `<div class="card">Nothing added yet.</div>`;
  let ate = null;
  return `<ol class="line">${rows.map((e) => {
    let gap = "";
    if (e.type === "food" && MEALS.includes(e.meal)) {
      if (ate !== null && mins(clock(e)) - ate > 300) gap = `<li class="gap">${dur(mins(clock(e)) - ate)} between meals</li>`;
      ate = mins(clock(e));
    }
    return `${gap}<li><b>${at(e)}</b><button class="${e.type}" data-edit="${e.id}">${esc(label(e))}</button></li>`;
  }).join("")}</ol>`;
}
const left = (l, items) => {
  const n = items.filter((x) => !answered(l, x)).length;
  return n ? `${n} to fill` : "✓ Done";
};
function progress(l) {
  return `<div class="sticky"><b>${filled(day) === 100 ? "✓ Day complete" : `${filled(day)}% filled`}</b>${bar(filled(day))}
    <div class="three">${PARTS.map(([part, items]) => {
      const n = items.filter((x) => !answered(l, x)).length;
      return `<button data-jump="${part}" class="${n ? "todo" : "done"}">${part}<small>${n ? `● ${n} left` : "✓ Done"}</small></button>`;
    }).join("")}</div></div>`;
}
function card(l, part, item, i) {
  const mine = l.filter((e) => item.match(e) || (e.type === "none" && e.what === item.no));
  const add = `data-ask="${part}:${i}"`;
  return `<div class="card q${item.type === "attack" ? " off" : ""}${part !== "Extra" && !mine.length ? " todo" : ""}">${part === "Extra" ? "" : `<i class="mark">${mine.length ? "✓ Done" : "● To fill"}</i>`}<div class="title"><span aria-hidden="true">${LOOK[nameOf(item.type, item.preset.meal)][0]}</span><b>${item.title}</b></div>
    ${mine.map((e) => `<button class="${e.type}" data-edit="${e.id}">${e.type === "none" ? "" : `<b>${at(e)}</b> `}${esc(label(e))}</button>`).join("")}
    ${mine.length ? (item.once ? `<small class="change">Tap it to change</small>` : `<button class="more" ${add}>+ Add another</button>`) :
      `<div class="grid"><button class="go ${item.no ? "" : "wide"}" ${add}>+ Add</button>${item.no ? `<button data-none="${item.no}">None</button>` : ""}</div>`}</div>`;
}
// One part of the day on screen at a time, one row per activity.
const SHORT = ["Sleep and wake up", "Breakfast", "Medicines", "Lunch", "Snacks", "Dinner", "Long talking", "Me time", "Off moment", "Exercise", "Screen or TV", "Head bath", "Note"];
const ALL = () => [...keyItems(), ...EXTRAS];
const GROUPS = () => [...PARTS, ["Extra", EXTRAS]];
let picked = null; // the part of the day the person chose
const nowPart = () => { const h = new Date().getHours(); return h < 12 ? "Morning" : h < 17 ? "Day" : "Evening"; };
const mineOf = (l, item) => l.filter((e) => item.match(e) || (e.type === "none" && e.what === item.no));
function short(e) {
  if (e.type === "none") return "None";
  if (e.type === "sleep") return `Slept ${dur(minutesSlept(e))}`;
  return `${at(e)} · ${e.type === "food" ? e.text : label(e)}`;
}
function row(l, part, item, i) {
  const mine = mineOf(l, item), done = mine.length > 0;
  const text = !done ? "Tap to fill" : mine.length === 1 ? short(mine[0]) : `${mine.length} added`;
  return `<button class="row-tile${done ? " done" : ""}" data-row="${part}:${i}">
    <span class="ico" aria-hidden="true">${LOOK[nameOf(item.type, item.preset.meal)][0]}</span>
    <span class="txt"><b>${SHORT[ALL().indexOf(item)]}</b><small>${esc(text)}</small></span>
    <span class="end" aria-hidden="true">${done ? "✓" : "+"}</span></button>`;
}
function openRow(key) {
  const [part, i] = key.split(":");
  const item = GROUPS().find(([p]) => p === part)[1][Number(i)];
  const mine = mineOf(on(day), item);
  if (mine.length && item.once) return form(mine[0].type, mine[0]);
  if (!mine.length) {
    form(item.type, { ...item.preset });
    if (item.no) sheet.querySelector("[data-close]").insertAdjacentHTML("beforebegin", `<button type="button" data-formnone="${item.no}">None today</button>`);
    return;
  }
  sheet.className = part;
  sheet.innerHTML = `<div class="head"><span aria-hidden="true">${LOOK[nameOf(item.type, item.preset.meal)][0]}</span><div><h2>${SHORT[ALL().indexOf(item)]}</h2><small>${esc(nice(day))}</small></div></div>
    <form>${mine.map((e) => `<button type="button" data-edit="${e.id}">${esc(short(e))}</button>`).join("")}
    <button type="button" class="primary" data-more="${key}">+ Add another</button><button type="button" data-close>Close</button></form>`;
  if (!sheet.open) sheet.showModal();
}
function dayView() {
  const dates = [];
  for (let i = -14; i <= 3; i++) { const d = fromIso(day); d.setDate(d.getDate() + i); dates.push(iso(d)); }
  const l = on(day), part = picked || nowPart();
  const items = GROUPS().find(([p]) => p === part)[1];
  const water = l.filter((e) => e.type === "water").reduce((n, e) => n + e.glasses, 0);
  const toFill = missing(day).length;
  return `<header><h1>${day === today() ? "Today, " : ""}${esc(nice(day))}</h1><div class="dates">${dates.map((d) =>
    `<button data-day="${d}" ${d > today() ? "disabled" : ""} aria-pressed="${d === day}" aria-label="${esc(nice(d))}">${fromIso(d).toLocaleDateString("en-IN", { weekday: "narrow" })}<br>${fromIso(d).getDate()}${filled(d) === 100 ? " ✓" : ""}</button>`).join("")}</div></header>
  <div class="pad">
  <div class="parts">${GROUPS().map(([p, its]) => {
    const n = its.filter((x) => !answered(l, x)).length;
    return `<button data-part="${p}" aria-pressed="${p === part}" class="${p}">${p === "Extra" ? "More" : p}<small>${p === "Extra" ? "optional" : n ? `${n} left` : "✓ done"}</small></button>`;
  }).join("")}</div>
  <div class="list ${part}">${items.map((item, i) => row(l, part, item, i)).join("")}</div>
  ${part === "Evening" ? feelingCard(l) : ""}
  <div class="card water-row"><b>💧 Water: ${water}</b><button data-water>+ 1 glass</button></div>
  ${toFill ? `<button class="primary" data-complete>Complete my day (${toFill} left)</button>` : `<div class="card"><b>✓ Day complete</b></div>`}
  <button class="quiet" data-layout="${layout === "time" ? "fill" : "time"}">${layout === "time" ? "Hide timeline" : "See timeline"}</button>
  ${layout === "time" ? timeline(l) : ""}</div>`;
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
  ${attacks.map((e) => `<div class="card"><b>${esc(nice(e.date))}, ${at(e)}</b><br>${esc(label(e))}</div>`).join("")}</div>`;
}

// Each clue looks only at what happened before the first attack of the day.
const MEALS = ["Breakfast", "Lunch", "Dinner"];
function usual(name) {
  const t = live().filter(meal(name)).map((e) => mins(clock(e))).sort((a, b) => a - b);
  return t.length ? t[Math.floor(t.length / 2)] : null;
}
const CLUES = [
  ["A meal over 1 hour off the usual time", (l) => { const m = l.filter((e) => e.type === "food" && MEALS.includes(e.meal)); return m.length ? m.some((e) => Math.abs(mins(clock(e)) - usual(e.meal)) > 60) : null; }],
  ["Had snacks", (l) => l.some((e) => e.type === "food" && e.meal === "Snack") ? true : l.some((e) => e.type === "none" && e.what === "snack") ? false : null],
  ["Talking over 2 hours", (l) => l.filter((e) => e.type === "phone" || e.type === "people").reduce((n, e) => n + e.minutes, 0) > 120],
  ["No me time", (l) => l.some((e) => e.type === "metime") ? false : l.some((e) => e.type === "none" && e.what === "metime") ? true : null],
  ["Slept less than 6 hours", (l) => { const s = l.filter((e) => e.type === "sleep"); return s.length ? s.reduce((n, e) => n + minutesSlept(e), 0) < 360 : null; }],
  ["Felt low or bad", (l) => { const m = l.find((e) => e.type === "mood"); return m ? ["Low", "Bad"].includes(m.what) : null; }],
  ["Head bath", (l) => l.some((e) => e.type === "shower")],
  ["Screen or TV over 3 hours", (l) => l.filter((e) => e.type === "screen").reduce((n, e) => n + e.minutes, 0) > 180],
  ["Had dairy", (l) => { const f = l.filter((e) => e.type === "food"); return f.length ? f.some((e) => DAIRY.test(e.text)) : null; }],
];
function week() {
  const dates = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); dates.push(iso(d)); }
  const wd = (d) => fromIso(d).toLocaleDateString("en-IN", { weekday: "short" });
  const ticks = `<div class="card"><b>Last 7 days, completed</b><div class="ticks">${dates.map((d) => {
    const done = filled(d) === 100;
    return `<span class="${done ? "done" : ""}" aria-label="${esc(nice(d))}: ${done ? "complete" : "not complete"}"><i>${done ? "✓" : ""}</i>${wd(d)}</span>`;
  }).join("")}</div></div>`;
  const chart = (title, types, none, value) => {
    const vals = dates.map((d) => {
      const l = on(d), hit = l.filter((e) => types.includes(e.type));
      if (hit.length) return hit.reduce((n, e) => n + value(e), 0);
      return l.some((e) => e.type === "none" && e.what === none) ? 0 : null;
    });
    const top = Math.max(60, ...vals.filter((v) => v !== null));
    return `<div class="card"><b>${title}</b>${dates.map((d, i) => `<div class="row"><span>${wd(d)}${on(d).some((e) => e.type === "attack") ? " ⚠️" : ""}</span>
      <span class="bar"><span style="width:${vals[i] === null ? 0 : (100 * vals[i]) / top}%"></span></span>
      <span>${vals[i] === null ? "–" : vals[i] ? dur(vals[i]) : "None"}</span></div>`).join("")}</div>`;
  };
  return ticks + chart("Sleep", ["sleep"], null, minutesSlept) + chart("Talking", ["phone", "people"], "talk", (e) => e.minutes) +
    chart("Me time", ["metime"], "metime", (e) => e.minutes) + `<div class="small">⚠️ marks a day with an off moment. A dash means not filled.</div>`;
}
function trendsView() {
  const days = [...new Set(live().map((e) => e.date))];
  const bad = [], good = [];
  for (const d of days) {
    const l = on(d), a = l.find((e) => e.type === "attack");
    if (a) bad.push(l.filter((e) => e.type === "sleep" || e.type === "none" || clock(e) <= clock(a)));
    else if (d < today()) good.push(l);
  }
  const rate = (set, test) => { const r = set.map(test).filter((x) => x !== null); return `${r.filter(Boolean).length} of ${r.length}`; };
  const body = bad.length < 3 ? `<div class="card">Clues appear after 3 days with an off moment. So far: ${bad.length}.</div>` :
    CLUES.map(([name, test]) => `<div class="card"><b>${name}</b><br>Off-moment days: <span class="big">${rate(bad, test)}</span><br>Other days: ${rate(good, test)}</div>`).join("");
  return `<header><h1>Trends</h1></header><div class="pad">${week()}<h2>Possible causes</h2>${body}<div class="small">These are clues to discuss with a doctor, not a diagnosis.</div></div>`;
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
  ${days.length ? `<table><tr><th>Day</th><th>What happened</th></tr>${days.map((d) => `<tr><td>${esc(nice(d))}</td><td>${on(d).map((e) => `${e.type === "none" ? "" : at(e) + ": "}${esc(label(e))}`).join("<br>")}</td></tr>`).join("")}</table>` : `<div class="card">No entries yet.</div>`}</div>`;
}
function summary() {
  const days = reportDays(), attacks = days.flatMap(on).filter((e) => e.type === "attack");
  return `My Day, last ${range} days: ${attacks.length} off moment(s) on ${new Set(attacks.map((e) => e.date)).size} day(s).\n` +
    attacks.map((e) => `${nice(e.date)} ${at(e)}: ${label(e)}`).join("\n");
}

/* Forms */
const options = (list, now) => list.map((o) => `<option ${o === now ? "selected" : ""}>${esc(o)}</option>`).join("");
const select = (name, text, list, now) => `<label for="f-${name}">${text}</label><select id="f-${name}" name="${name}">${options(list, now)}</select>`;
const input = (name, text, value, extra = "") => `<label for="f-${name}">${text}</label><input id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>`;
const minutes = (now = 30) => `<label for="f-minutes">How many minutes?</label><input id="f-minutes" name="minutes" type="number" inputmode="numeric" min="1" max="1440" required value="${now}">`;
const FIELDS = {
  food: (e) => select("meal", "Which meal?", ["Snack", "Drink"], e.meal) +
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
  metime: (e) => minutes(e.minutes || 15),
  sleep: (e) => input("bed", "Went to bed", e.bed || "", 'type="time" required') + input("wake", "Woke up", e.wake || "", 'type="time" required'),
  note: (e) => input("text", "Note", e.text ?? "", "required"),
  attack: (e) => select("what", "What are you feeling?", ["Head spinning", "Headache", "Not feeling right"], e.what) +
    select("start", "How did it start?", ["Room spinning", "Turning my head", "Getting up", "Lying down", "Light-headed", "Not sure"], e.start) +
    select("severity", "How bad?", ["Mild", "Medium", "Severe"], e.severity) +
    select("vomit", "Feel like vomiting?", ["No", "Nausea", "Vomited"], e.vomit) +
    input("text", "What were you doing just before?", e.text ?? "") +
    `<div class="small">Sudden bad headache, weakness, numbness, double vision or trouble speaking: call 112 now.</div>`,
};

const sheet = $("#sheet");
let notice = ""; // what was just saved or skipped, shown on the next question
// Each activity has its own name, picture and colour, so it is clear what is being filled.
const LOOK = {
  Sleep: ["😴", "Morning"], Breakfast: ["🍳", "Morning"], Medicine: ["💊", "Morning"], Water: ["💧", "Day"],
  Lunch: ["🍛", "Day"], Snack: ["🍪", "Day"], Drink: ["🥤", "Day"], Dinner: ["🍲", "Evening"], Talking: ["🗣️", "Evening"],
  "Me time": ["🧘", "Evening"], "Off moment": ["⚠️", "Off"], Exercise: ["🤸", "Extra"], Breathing: ["🌬️", "Extra"],
  "Screen or TV": ["📱", "Extra"], "Head bath": ["🚿", "Extra"], Note: ["📝", "Extra"],
};
function nameOf(type, meal) {
  if (type === "food") return meal || "Snack";
  return { people: "Talking", phone: "Talking", attack: "Off moment", medicine: "Medicine" }[type] || TYPES[type];
}
let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2500);
}
let guide = null; // titles skipped while completing a day
const keyItems = () => PARTS.flatMap(([, items]) => items);
const missing = (d) => keyItems().filter((i) => !answered(on(d), i));
function nextStep() {
  const left = missing(day).filter((i) => !guide.has(i.title));
  if (!left.length) return finish();
  const item = left[0], all = keyItems();
  form(item.type, { ...item.preset });
  sheet.querySelector(".head").insertAdjacentHTML("beforebegin", `${notice ? `<div class="notice" role="status">${esc(notice)}. Next:</div>` : ""}
    <b>Question ${all.indexOf(item) + 1} of ${all.length}</b><div class="dots">${all.map((x) => `<i class="${x === item ? "now" : answered(on(day), x) ? "done" : ""}"></i>`).join("")}</div>`);
  notice = "";
  const stop = sheet.querySelector("[data-close]");
  stop.textContent = "Stop for now";
  stop.insertAdjacentHTML("beforebegin", `${item.no ? `<button type="button" data-guidenone="${item.no}">None</button>` : ""}<button type="button" data-skip="${esc(item.title)}">Skip this one</button>`);
}
function finish() {
  guide = null; notice = ""; sheet.className = "";
  const left = missing(day);
  const water = on(day).filter((e) => e.type === "water").reduce((n, e) => n + e.glasses, 0);
  sheet.innerHTML = `<h2>${left.length ? "Saved for now" : "✓ Day complete"}</h2>
    <p>${esc(nice(day))}: ${filled(day)}% filled. Water: ${water} glass${water === 1 ? "" : "es"}.</p>
    ${left.length ? `<p>Still to fill: ${left.map((i) => esc(i.title)).join(", ")}.</p>` : "<p>Everything important is captured. Well done.</p>"}
    <button type="button" class="primary" data-close>Done</button>`;
  if (!sheet.open) sheet.showModal();
}
sheet.addEventListener("cancel", () => { guide = null; });
function form(type, entry) {
  const e = entry || {};
  const now = new Date();
  // Times are left blank on purpose: a pre-filled time would hide irregular habits.
  const time = e.id ? clock(e) : type === "attack" && day === today() ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const hint = type === "food" && e.text ? `<div class="card food">Rough guess. Protein food: ${PROTEIN.test(e.text) ? "yes" : "not seen"}. Dairy: ${DAIRY.test(e.text) ? "yes" : "not seen"}.</div>` : "";
  const talk = type === "people" || type === "phone" ? select("kind", "How?", ["In person", "On the phone"], type === "phone" ? "On the phone" : "In person") : "";
  const name = nameOf(type, e.meal), [icon, part] = LOOK[name];
  const word = name.toLowerCase();
  let fields = FIELDS[type](e);
  // Opened from a meal card: the meal is already known, so do not ask again.
  if (type === "food" && MEALS.includes(e.meal)) fields = `<input type="hidden" name="meal" value="${esc(e.meal)}">` +
    input("text", `What did you have for ${word}?`, e.text ?? "", 'required placeholder="Egg, 2 idli"') + select("portion", "How much?", ["Small", "Normal", "Large"], e.portion || "Normal");
  const ask = type === "attack" ? "What time did it happen?" : `What time was ${type === "food" ? word : "it"}?`;
  sheet.className = part;
  sheet.innerHTML = `<div class="head"><span aria-hidden="true">${icon}</span><div><h2>${esc(name)}</h2><small>${part === "Extra" || part === "Off" ? "" : part + " · "}${esc(nice(e.date || day))}</small></div></div><form method="dialog" data-kind="${type}" data-id="${e.id || ""}">
    ${type === "sleep" ? "" : input("time", ask, time, 'type="time" required')}
    ${talk}${fields}${hint}<button class="primary">Save ${esc(word)}</button>
    ${e.id ? `<button type="button" class="danger" data-delete="${e.id}">Delete</button>` : ""}<button type="button" data-close>Cancel</button></form>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
}

/* Events */
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  if ("complete" in d) { guide = new Set(); notice = ""; return nextStep(); }
  if (d.skip) { guide.add(d.skip); notice = `Skipped ${sheet.querySelector(".head h2").textContent.toLowerCase()}`; return nextStep(); }
  if (d.guidenone) { notice = `✓ ${NONE[d.guidenone]}`; add({ type: "none", what: d.guidenone, date: day, hour: 23 }); render(); return nextStep(); }
  if (d.jump) {
    if (layout !== "fill") { layout = "fill"; render(); }
    return $(`section.${d.jump}`).scrollIntoView({ behavior: "auto", block: "start" });
  }
  if (d.part) { picked = d.part; return render(); }
  if (d.row) return openRow(d.row);
  if (d.more) { const [p, i] = d.more.split(":"); const item = GROUPS().find(([x]) => x === p)[1][Number(i)]; return form(item.type, { ...item.preset }); }
  if (d.formnone) { add({ type: "none", what: d.formnone, date: day, hour: 23 }); sheet.close(); return render(); }
  if (d.mood) { setMood(d.mood); return render(); }
  if (d.layout) { layout = d.layout; return render(); }
  if (d.tab) { tab = d.tab; if (tab === "day") day = today(); }
  else if (b.id === "attack") return form("attack");
  else if (d.day || d.open) { day = d.day || d.open; tab = "day"; }
  else if (d.ask) {
    const [part, i] = d.ask.split(":");
    const item = part === "Extra" ? EXTRAS[Number(i)] : PARTS.find(([p]) => p === part)[1][Number(i)];
    return form(item.type, { ...item.preset });
  } else if (d.none) { add({ type: "none", what: d.none, date: day, hour: 23 }); }
  else if (d.edit) { const e = entries.find((x) => x.id === d.edit);
    if (e.type !== "none") return form(e.type, e);
    if (!confirm("Remove this answer?")) return;
    Object.assign(e, { del: true, updated: Date.now() }); persist(); }
  else if ("close" in d) { guide = null; return sheet.close(); }
  else if (d.delete) {
    if (!confirm("Delete this entry?")) return;
    Object.assign(entries.find((x) => x.id === d.delete), { del: true, updated: Date.now() });
    persist(); sheet.close();
  } else if ("water" in d) { const h = day === today() ? new Date().getHours() : 12; add({ type: "water", glasses: 1, date: day, hour: h, time: `${pad(h)}:00` }); }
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
  for (const k of ["minutes", "glasses"]) if (k in data) data[k] = Number(data[k]);
  let type = f.dataset.kind;
  if (type === "people" || type === "phone") { type = data.kind === "On the phone" ? "phone" : "people"; delete data.kind; }
  if (type === "sleep") data.time = data.wake;
  data.hour = Number(data.time.slice(0, 2));
  const old = entries.find((x) => x.id === f.dataset.id);
  if (old) Object.assign(old, data, { type, updated: Date.now() });
  else add({ ...data, type, date: day });
  // A real answer replaces an earlier "none" for the same question.
  const item = [...PARTS.flatMap(([, i]) => i), ...EXTRAS].find((i) => i.match({ ...data, type }));
  for (const x of on(old ? old.date : day)) if (x.type === "none" && item?.no === x.what) Object.assign(x, { del: true, updated: Date.now() });
  persist(); sheet.close(); render();
  const done = `✓ ${nameOf(type, data.meal)} saved`;
  if (guide) { notice = done; nextStep(); } else toast(done);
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
const valid = (e) => e && typeof e.id === "string" && /^[\w-]+$/.test(e.id) && /^\d{4}-\d\d-\d\d$/.test(e.date) && Number.isInteger(e.hour) && (e.time === undefined || /^\d\d:\d\d$/.test(e.time)) && (e.type in TYPES || e.type === "attack" || (e.type === "none" && e.what in NONE));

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
