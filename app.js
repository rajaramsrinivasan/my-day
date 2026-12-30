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
  yoga: "Yoga", meditation: "Meditation", other: "Other activity",
};
const DAIRY = /milk|curd|paneer|cheese|butter|ghee|yog(h)?urt|lassi|payasam/i;
const PROTEIN = /egg|fish|chicken|mutton|meat|dal|dhal|sambar|paneer|curd|milk|bean|chickpea|chana|sprout|soya|tofu|nut|idli|dosa/i;

const NONE = { snack: "No snacks today", talk: "No long talking in person today", calls: "No phone calls today", metime: "No me time today", exercise: "No exercise today", medicine: "No medicine today", nightmed: "No night medicine", offmoment: "No off moment today" };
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
    once(q("Phone calls", of("phone"), "phone", {}, "calls")),
    q("Talking in person", of("people"), "people", {}, "talk"),
    q("Me time, doing nothing", of("metime"), "metime", {}, "metime"),
    q("Any off moment?", of("attack"), "attack", {}, "offmoment")]],
];
const EXTRAS = [
  q("Exercise or neck moves", (e) => e.type === "exercise" && !["Yoga", "Breathing"].includes(e.kind), "exercise", {}, "exercise"),
  once(q("Screen or TV", of("screen"), "screen")),
  once(q("Head bath", of("shower"), "shower")),
  once(q("Note", of("note"), "note")),
  q("Breathing exercise", (e) => e.type === "breathing" || (e.type === "exercise" && e.kind === "Breathing"), "breathing"),
  q("Yoga", (e) => e.type === "yoga" || (e.type === "exercise" && e.kind === "Yoga"), "yoga"),
  q("Meditation", of("meditation"), "meditation"),
  q("Other activity", of("other"), "other"),
];
const answered = (l, item) => l.some((e) => item.match(e) || (e.type === "none" && e.what === item.no));
const percent = (l, items) => Math.round((100 * items.filter((i) => answered(l, i)).length) / items.length);
const filled = (d) => percent(on(d), PARTS.flatMap(([, items]) => items));
const bar = (pct) => `<span class="bar"><span style="width:${pct}%"></span></span>`;
const clock = (e) => e.time || `${pad(e.hour)}:00`;
const ampm = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? "am" : "pm"}`; };
const at = (e) => (e.type === "mood" ? (whenOf(e) === "wake" ? "On waking" : "Before sleep") : e.allday ? "All day" : ampm(clock(e)));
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

// Calls are counted for the whole day: how many, and how long a usual one lasts.
const callText = (e) => (e.calls ? `${e.calls} call${e.calls > 1 ? "s" : ""}, about ${dur(e.avg)} each` : dur(e.minutes));
function attackText(e) {
  const what = e.what === "Head spinning" ? "Head spinning (vertigo)" : e.what === "Headache" ? "Headache (migraine)" : e.what;
  return [what + (e.severity ? `, ${e.severity.toLowerCase()}` : ""),
    e.start && e.start !== "Room spinning" && `Set off by: ${e.start}`,
    e.lasted && `Lasted: ${e.lasted.toLowerCase()}`,
    e.also && `Also: ${e.also}`,
    e.vomit && `Vomiting: ${e.vomit === "Nausea" ? "felt like it" : e.vomit.toLowerCase()}`,
    e.tablet && `Tablet to stop vomiting: ${e.tablet === "Yes" ? "yes" + (e.tabletName ? ` (${e.tabletName})` : "") : "no"}`,
    e.text && `Before: ${e.text}`].filter(Boolean).join(". ");
}
function label(e) {
  switch (e.type) {
    case "food": return `${e.meal}: ${e.text} (${e.portion})`;
    case "water": return `Water, ${e.glasses} glass${e.glasses > 1 ? "es" : ""}`;
    case "medicine": return `Medicine: ${e.text}`;
    case "exercise": return `${e.kind}, ${dur(e.minutes)}`;
    case "breathing": return `Breathing, ${dur(e.minutes)}`;
    case "yoga": case "meditation": return `${TYPES[e.type]}, ${dur(e.minutes)}`;
    case "shower": return "Head bath";
    case "phone": return `Phone: ${callText(e)}`;
    case "screen": return screenText(e);
    case "people": return `Talking in person, ${dur(e.minutes)}`;
    case "metime": return `Me time, ${dur(e.minutes)}`;
    case "sleep": return `Woke up. Slept ${dur(minutesSlept(e))} (${ampm(e.bed)} to ${ampm(e.wake)})`;
    case "attack": return attackText(e);
    case "none": return NONE[e.what];
    case "mood": return `Felt ${e.what.toLowerCase()}`;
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

const FACES = [["Great", "😄"], ["Good", "🙂"], ["Okay", "😐"], ["Low", "😔"], ["Bad", "😣"]];
function greeting() {
  if (day !== today()) return "Looking back";
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
// Feeling is asked twice: on waking and before sleep, so the two can be compared.
const SCORE = { Great: 5, Good: 4, Okay: 3, Low: 2, Bad: 1 };
const whenOf = (e) => e.when || (e.hour < 12 ? "wake" : "night");
const moodAt = (l, when) => l.filter((e) => e.type === "mood" && whenOf(e) === when).sort((x, y) => y.updated - x.updated)[0];
const face = (what) => FACES.find(([n]) => n === what)?.[1];
function feelingCard(l) {
  const wake = moodAt(l, "wake")?.what, night = moodAt(l, "night")?.what;
  const tile = (when, title, now) => `<button data-ask="${when}"><span>${title}</span><b>${now ? `${face(now)} ${now}` : "Not yet"}</b></button>`;
  const change = wake && night ? SCORE[night] - SCORE[wake] : null;
  return `<div class="card"><h3>How did you feel?</h3><div class="two feel">${tile("wake", "Woke up", wake)}${tile("night", "Before sleep", night)}</div>
    ${change === null ? "" : `<p class="compare">${change > 0 ? "The day ended better." : change < 0 ? "The day ended worse." : "About the same."}</p>`}</div>`;
}
// A day is complete only when the key moments and both feelings are in.
const dayDone = (d) => filled(d) === 100 && !!moodAt(on(d), "wake") && !!moodAt(on(d), "night");
function askMood(date, when, back) {
  const title = when === "wake" ? "How did you feel when you woke up?" : date === today() ? "How did your day go?" : `How did ${nice(date)} go?`;
  const hint = when === "wake" ? "One tap, then you can carry on." : "How you felt before going to sleep.";
  sheet.innerHTML = `<div class="in" data-moodbox><p>${esc(nice(date))}</p><h2 tabindex="-1" autofocus>${esc(title)}</h2><p>${hint}</p>
    <div class="moods">${FACES.map(([name, pic]) => `<button type="button" data-answer="${name}" data-when="${when}" data-date="${date}"><span aria-hidden="true">${pic}</span>${name}</button>`).join("")}</div>
    ${back ? `<button type="button" class="other" data-nightlater>${back}</button>` : `<button type="button" class="other" data-sos>I am having an off moment</button>`}</div>`;
  if (!sheet.open) sheet.showModal();
}
// What has to be asked before the main page: a missed evening first, then this morning.
function gate() {
  if (sheet.open || new Date().getHours() < 4) return;
  const d = new Date(); d.setDate(d.getDate() - 1);
  const before = iso(d);
  if (live().some((e) => e.date <= before) && !moodAt(on(before), "night")) return askMood(before, "night");
  if (!moodAt(on(today()), "wake")) return askMood(today(), "wake");
  if (new Date().getHours() >= 20 && !moodAt(on(today()), "night") && Date.now() >= remember("myday.night")) askMood(today(), "night", "My day is not over yet");
}
function setMood(what, when, date) {
  const old = moodAt(on(date), when);
  const data = { what, when, hour: when === "wake" ? 0 : 23, time: when === "wake" ? "00:01" : "23:59" };
  if (!old) return add({ type: "mood", date, ...data });
  Object.assign(old, data, { updated: Date.now() }); persist();
}
// The day so far: one colour and picture per kind of entry, split by time of day.
const KIND = { sleep: "sleep", medicine: "med", phone: "call", people: "talk", metime: "calm", exercise: "move", breathing: "move", screen: "screen", shower: "bath", note: "note", attack: "off", yoga: "move", meditation: "calm", other: "note" };
const NONE_LOOK = { snack: "Snack", talk: "Talking", calls: "Phone calls", metime: "Me time", exercise: "Exercise", medicine: "Medicine", offmoment: "Off moment" };
function detail(e) {
  switch (e.type) {
    case "food": return `${e.text} (${e.portion})`;
    case "medicine": case "note": return e.text;
    case "sleep": return `Slept ${dur(minutesSlept(e))}, from ${ampm(e.bed)}`;
    case "phone": return callText(e);
    case "people": return `In person, ${dur(e.minutes)}`;
    case "exercise": return `${e.kind}, ${dur(e.minutes)}`;
    case "screen": return screenText(e);
    case "breathing": case "metime": case "yoga": case "meditation": return dur(e.minutes);
    case "shower": return "Done";
    default: return label(e);
  }
}
function timelineRow(e) {
  const none = e.type === "none";
  const name = none ? NONE_LOOK[e.what] || "Night medicine" : e.type === "sleep" ? "Woke up" : nameOf(e.type, e.meal);
  const look = LOOK[none ? name : nameOf(e.type, e.meal)] || LOOK.Medicine;
  const kind = none ? "none" : e.type === "food" ? (MEALS.includes(e.meal) ? e.meal.toLowerCase() : "snack") : KIND[e.type];
  return `<li class="stop k-${kind}"><span class="dot">${window.ICON_SVG[look[0]]}</span>${none || e.allday ? "" : `<time>${at(e)}</time>`}
    <button class="entry" data-edit="${e.id}"><b>${esc(name)}</b><span>${esc(none ? "None" : detail(e))}</span></button></li>`;
}
function timeline(l) {
  const rows = l.filter((e) => !["water", "mood"].includes(e.type));
  if (!rows.length) return `<div class="card">Nothing added yet.</div>`;
  let ate = null;
  const groups = { Morning: [], Afternoon: [], Evening: [], "Whole day": [], "Marked as none": [] };
  for (const e of rows) {
    if (e.type === "none" || e.allday) { groups[e.allday ? "Whole day" : "Marked as none"].push(timelineRow(e)); continue; }
    const hour = Number(clock(e).slice(0, 2)), part = groups[hour < 12 ? "Morning" : hour < 17 ? "Afternoon" : "Evening"];
    if (e.type === "food" && MEALS.includes(e.meal)) {
      if (ate !== null && mins(clock(e)) - ate > 300) part.push(`<li class="gap">${dur(mins(clock(e)) - ate)} between meals</li>`);
      ate = mins(clock(e));
    }
    part.push(timelineRow(e));
  }
  return `<ol class="line">${Object.entries(groups).filter(([, list]) => list.length).map(([title, list]) => `<li class="part">${title}</li>${list.join("")}`).join("")}</ol>`;
}
const icon = (n) => window.ICON_SVG[n];
const keyItems = () => PARTS.flatMap(([, items]) => items);
const GROUPS = () => [...PARTS, ["Extra", EXTRAS]];
const itemAt = (key) => { const [p, i] = key.split(":"); return GROUPS().find(([x]) => x === p)[1][Number(i)]; };
const mineOf = (l, item) => l.filter((e) => item.match(e) || (e.type === "none" && e.what === item.no));
// Activities grouped by what they are. Only the key moments count towards "to fill".
const BOARD = [
  ["Meals and snacks", "meals", 4, [["Morning:1", "Breakfast", "Breakfast"], ["Day:0", "Lunch", "Lunch"], ["Evening:0", "Dinner", "Dinner"], ["Day:1", "Snack", "Snacks"]]],
  ["Health", "health", 3, [["Morning:2", "Medicine", "Medicines"], ["Extra:0", "Exercise", "Exercise"], ["Evening:4", "Off moment", "Off moment"]]],
  ["Calls and activities", "social", 3, [["Evening:1", "Phone calls", "Calls"], ["Evening:2", "Talking", "Talking"], ["Extra:1", "Screen or TV", "Screen"],
    ["Extra:2", "Head bath", "Head bath"], ["Extra:7", "Other activity", "Other"]]],
  ["Rest and calm", "calm", 3, [["Morning:0", "Sleep", "Sleep"], ["Evening:3", "Me time", "Me time"], ["Extra:4", "Breathing", "Breathing"],
    ["Extra:5", "Yoga", "Yoga"], ["Extra:6", "Meditation", "Meditation"]]],
];
const NEXT = ["How did you sleep?", "What did you eat for breakfast?", "Did you take your medicines?", "What did you eat for lunch?", "Any snacks or munching?",
  "What did you eat for dinner?", "How many phone calls today?", "Did you talk with people for long?", "Any quiet time for yourself?", "Any off moment today?"];
let later = [];
function shortValue(mine) {
  const e = mine[0];
  if (e.type === "none") return "None";
  if (e.type === "screen") return dur(mine.reduce((n, x) => n + x.minutes, 0));
  if (e.type === "phone") return `${e.calls || 1} call${(e.calls || 1) > 1 ? "s" : ""}`;
  if (mine.length > 1) return `${mine.length} times`;
  return (e.type === "sleep" ? ampm(e.wake) : at(e)).replace(/ [ap]m$/, "");
}
function board(l, next) {
  return BOARD.map(([part, tone, cols, list]) => {
    const n = list.filter(([key]) => !key.startsWith("Extra") && !mineOf(l, itemAt(key)).length).length;
    return `<section class="band ${tone}"><div class="band-head"><h3>${part}</h3><span>${n ? `${n} to fill` : "✓ Done"}</span></div>
      <div class="dots-row" style="--n:${cols}">${list.map(([key, look, name]) => {
        const item = itemAt(key), mine = mineOf(l, item);
        const again = mine.length && !item.once && mine[0].type !== "none";
        return `<button class="moment${mine.length ? " done" : ""}${item === next ? " next" : ""}" data-row="${key}" aria-label="${name}, ${mine.length ? "filled, " + esc(shortValue(mine)) : "not filled"}${again ? ", add another" : ""}">
          <i>${icon(LOOK[look][0])}<em>${mine.length && !again ? "✓" : "+"}</em></i><b>${name}</b><small>${mine.length ? esc(shortValue(mine)) : ""}</small></button>`;
      }).join("")}</div></section>`;
  }).join("");
}
function openRow(key) {
  const item = itemAt(key), mine = mineOf(on(day), item);
  if (mine.length && (item.once || mine[0].type === "none")) {
    if (mine[0].type !== "none") return form(mine[0].type, mine[0]);
    if (!confirm("Change this from None?")) return;
    Object.assign(mine[0], { del: true, updated: Date.now() }); persist(); render();
    return form(item.type, { ...item.preset });
  }
  if (!mine.length) {
    form(item.type, { ...item.preset });
    if (item.no) sheet.querySelector("form").insertAdjacentHTML("beforeend", `<button type="button" class="other" data-formnone="${item.no}">None today</button>`);
    return;
  }
  const name = nameOf(item.type, item.preset.meal);
  shell(name, day, `<h2>Your ${name.toLowerCase()} so far</h2><form>${mine.map((e) => `<button type="button" class="other" data-edit="${e.id}">${at(e)} · ${esc(label(e))}</button>`).join("")}
    <button type="button" class="primary" data-more="${key}">Add another</button></form>`);
}
function dayView() {
  const dates = [];
  for (let i = -14; i <= 3; i++) { const d = fromIso(day); d.setDate(d.getDate() + i); dates.push(iso(d)); }
  const l = on(day), all = keyItems(), left = missing(day);
  const next = left.find((i) => !later.includes(day + i.title)) || left[0];
  const water = l.filter((e) => e.type === "water").reduce((n, e) => n + e.glasses, 0);
  const key = next && GROUPS().flatMap(([p, items]) => items.map((x, i) => [x, `${p}:${i}`])).find(([x]) => x === next)[1];
  const got = all.length - left.length;
  return `<div class="progress"><button data-next aria-label="${got} of ${all.length} filled. Go to the next one">
      <span><b>${got} of ${all.length}</b> ${left.length ? "filled" : "✓ all filled"}${day === today() ? "" : ` · ${esc(nice(day))}`}</span>
      <i>${all.map((x) => `<u class="${answered(l, x) ? "on" : ""}"></u>`).join("")}</i></button>
    <button class="arrow" data-scroll="-1" aria-label="Scroll up">▲</button><button class="arrow" data-scroll="1" aria-label="Scroll down">▼</button></div>
  <div class="sky"><div class="hi"><div><h1>${greeting()}</h1><p>${esc(nice(day))}</p></div>
      <label class="pick">${icon("calendar-days")}<input type="date" id="jump" max="${today()}" value="${day}" aria-label="Pick any date"></label></div>
    <div class="dates">${dates.map((d) => `<button data-day="${d}" ${d > today() ? "disabled" : ""} aria-pressed="${d === day}" aria-label="${esc(nice(d))}">${fromIso(d).toLocaleDateString("en-IN", { weekday: "narrow" })}<b>${fromIso(d).getDate()}</b>${dayDone(d) ? "✓" : ""}</button>`).join("")}</div></div>
  <div class="pad">${next ? `<div class="card ask-next"><span class="tab">Next question</span><div class="ask-head"><i>${icon(LOOK[BOARD.flatMap((b) => b[3]).find(([k]) => k === key)[1]][0])}</i><h2>${all.indexOf(next) ? NEXT[all.indexOf(next)] : day === today() ? "How did you sleep last night?" : `How did you sleep on the night of ${esc(nice(dayBefore(day)))}?`}</h2></div><button class="primary" data-row="${key}">Answer</button>
      <div class="two">${next.no ? `<button data-none="${next.no}">None today</button>` : ""}<button class="${next.no ? "" : "wide"}" data-later="${esc(next.title)}">Later</button></div>
      <button class="link" data-complete>Fill all ${left.length}, one by one</button></div>`
      : dayDone(day) ? `<div class="card ask-next complete"><h2>Your day is complete</h2><p>Everything important is captured. Well done.</p></div>`
      : `<div class="card ask-next"><h2>One last thing</h2><p>Your day is complete once you say how it went.</p><button class="primary" data-ask="night">How did your day go?</button></div>`}
    ${board(l, next)}
    ${feelingCard(l)}
    <div class="water">${icon("glass-water")}<b>${water} glass${water === 1 ? "" : "es"}</b><button data-water aria-label="Add one glass of water">${icon("plus")}</button></div>
    <button class="daynote" data-row="Extra:3">${icon("notebook-pen")}<span><b>Notes for the day</b>${esc(l.filter((e) => e.type === "note").map((e) => e.text).join("\n") || "Anything else worth remembering?")}</span></button>
    <h3>${day === today() ? "Your day so far" : "That day"}</h3>${timeline(l)}</div>`;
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
  ["10 or more phone calls", (l) => { const c = l.filter((e) => e.type === "phone" && e.calls); return c.length ? c.some((e) => e.calls >= 10) : l.some((e) => e.type === "none" && e.what === "calls") ? false : null; }],
  ["Talking over 2 hours", (l) => l.filter((e) => e.type === "phone" || e.type === "people").reduce((n, e) => n + e.minutes, 0) > 120],
  ["No me time", (l) => l.some((e) => e.type === "metime") ? false : l.some((e) => e.type === "none" && e.what === "metime") ? true : null],
  ["Slept less than 6 hours", (l) => { const s = l.filter((e) => e.type === "sleep"); return s.length ? s.reduce((n, e) => n + minutesSlept(e), 0) < 360 : null; }],
  ["Woke up feeling low or bad", (l) => { const m = moodAt(l, "wake"); return m ? ["Low", "Bad"].includes(m.what) : null; }],
  ["Head bath", (l) => l.some((e) => e.type === "shower")],
  ["Screen or TV over 3 hours", (l) => l.filter((e) => e.type === "screen").reduce((n, e) => n + e.minutes, 0) > 180],
  ["Had dairy", (l) => { const f = l.filter((e) => e.type === "food"); return f.length ? f.some((e) => DAIRY.test(e.text)) : null; }],
];
function week() {
  const dates = [];
  for (let i = 6; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); dates.push(iso(d)); }
  const wd = (d) => fromIso(d).toLocaleDateString("en-IN", { weekday: "short" });
  const ticks = `<div class="card"><b>Last 7 days, completed</b><div class="ticks">${dates.map((d) => {
    const done = dayDone(d);
    return `<span class="${done ? "done" : ""}" aria-label="${esc(nice(d))}: ${done ? "complete" : "not complete"}"><i>${done ? "✓" : ""}</i>${wd(d)}</span>`;
  }).join("")}</div></div>`;
  const chart = (title, types, none, value, fmt = dur) => {
    const vals = dates.map((d) => {
      const l = on(d), hit = l.filter((e) => types.includes(e.type));
      if (hit.length) return hit.reduce((n, e) => n + value(e), 0);
      return l.some((e) => e.type === "none" && e.what === none) ? 0 : null;
    });
    const known = vals.filter((v) => v !== null);
    const top = Math.max(fmt === dur ? 60 : 1, ...known);
    const mean = known.length ? Math.round(known.reduce((n, v) => n + v, 0) / known.length) : null;
    return `<div class="card"><b>${title}</b>${mean === null ? "" : `<div class="small">Average on filled days: ${mean ? fmt(mean) : "none"}</div>`}${dates.map((d, i) => `<div class="row"><span>${wd(d)}${on(d).some((e) => e.type === "attack") ? " ⚠️" : ""}</span>
      <span class="bar"><span style="width:${vals[i] === null ? 0 : (100 * vals[i]) / top}%"></span></span>
      <span>${vals[i] === null ? "–" : vals[i] ? fmt(vals[i]) : "None"}</span></div>`).join("")}</div>`;
  };
  const feel = `<div class="card"><b>Waking → before sleep</b>${dates.map((d) => {
    const l = on(d), w = moodAt(l, "wake")?.what, n = moodAt(l, "night")?.what;
    return `<div class="row mood"><span>${wd(d)}${l.some((e) => e.type === "attack") ? " ⚠️" : ""}</span><span>${w ? `${face(w)} ${w}` : "–"} → ${n ? `${face(n)} ${n}` : "–"}</span></div>`;
  }).join("")}</div>`;
  return ticks + feel + chart("Sleep", ["sleep"], null, minutesSlept) + chart("Number of phone calls", ["phone"], "calls", (e) => e.calls || 1, String) +
    chart("Time on calls", ["phone"], "calls", (e) => e.minutes) +
    chart("Talking in person", ["people"], "talk", (e) => e.minutes) +
    chart("Me time", ["metime"], "metime", (e) => e.minutes) + `<div class="small">⚠️ marks a day with an off moment. A dash means not filled.</div>`;
}
function trendsView() {
  const days = [...new Set(live().map((e) => e.date))];
  const bad = [], good = [];
  for (const d of days) {
    const l = on(d), a = l.find((e) => e.type === "attack");
    if (a) bad.push(l.filter((e) => e.type === "sleep" || e.type === "none" || e.allday || clock(e) <= clock(a)));
    else if (d < today()) good.push(l);
  }
  const rate = (set, test) => { const r = set.map(test).filter((x) => x !== null); return `${r.filter(Boolean).length} of ${r.length}`; };
  const body = bad.length < 3 ? `<div class="card">Clues appear after 3 days with an off moment. So far: ${bad.length}.</div>` :
    CLUES.map(([name, test]) => `<div class="card"><b>${name}</b><br>Off-moment days: <span class="big">${rate(bad, test)}</span><br>Other days: ${rate(good, test)}</div>`).join("");
  const worse = [], steady = [];
  for (const d of days) {
    const l = on(d), w = moodAt(l, "wake")?.what, n = moodAt(l, "night")?.what;
    if (w && n) (SCORE[n] < SCORE[w] ? worse : steady).push(l);
  }
  const turn = worse.length < 3 ? `<div class="card">This appears after 3 days that ended worse than they began. So far: ${worse.length}.</div>` :
    CLUES.filter(([name]) => !name.startsWith("Woke up")).map(([name, test]) => `<div class="card"><b>${name}</b><br>Days that ended worse: <span class="big">${rate(worse, test)}</span><br>Other days: ${rate(steady, test)}</div>`).join("");
  return `<header><h1>Trends</h1></header><div class="pad">${week()}<h2>What made a day worse?</h2>${turn}<h2>Possible causes</h2>${body}<div class="small">These are clues to discuss with a doctor, not a diagnosis.</div></div>`;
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
const radios = (name, list, now) => `<div class="chips">${list.map((o) => `<label class="chip"><input type="radio" name="${name}" value="${esc(o)}" ${o === now ? "checked" : ""}><span>${esc(o)}</span></label>`).join("")}</div>`;
const select = (name, text, list, now) => `<fieldset><legend>${text}</legend>${radios(name, list, list.includes(now) ? now : list[0])}</fieldset>`;
const input = (name, text, value, extra = "") => `<label for="f-${name}">${text}</label><input id="f-${name}" name="${name}" value="${esc(value)}" ${extra}>`;
const same = (list) => list.map((x) => [x, x]);
// One tap choice with nothing chosen in advance: [stored value, words shown].
const ask1 = (name, text, pairs, now, required) => `<fieldset><legend>${text}</legend><div class="chips">${pairs.map(([v, t]) => `<label class="chip"><input type="radio" name="${name}" value="${v}" ${v === now ? "checked" : ""} ${required ? "required" : ""}><span>${t}</span></label>`).join("")}</div></fieldset>`;
// Tapping a choice fills the box below it, so typing is only needed for something new.
const setters = (id, pairs) => `<div class="chips">${pairs.map(([v, t]) => `<button type="button" class="chip" data-set="f-${id}" data-v="${v}" aria-pressed="false">${t}</button>`).join("")}</div>`;
const adders = (id, list) => `<div class="chips">${list.map((v) => `<button type="button" class="chip" data-add="f-${id}" data-v="${esc(v)}" aria-pressed="false">${esc(v)}</button>`).join("")}</div>`;
const timeField = (name, text, value, quick) => `<fieldset><legend>${text}</legend>${setters(name, quick.map((t) => [t, ampm(t).replace(":00", "")]))}
  <input id="f-${name}" name="${name}" type="time" required value="${value}" aria-label="${text} Other time"></fieldset>`;
const minutes = (now = 30) => `<fieldset><legend>For how long?</legend>${setters("minutes", [[10, "10 min"], [15, "15 min"], [30, "30 min"], [60, "1 hour"], [120, "2 hours"], [180, "3 hours"]])}
  <input id="f-minutes" name="minutes" type="number" inputmode="numeric" min="1" max="1440" required value="${now}" aria-label="Minutes"></fieldset>`;
// What this person usually has comes first, then common choices.
function usualItems(match, extra) {
  const count = new Map();
  for (const e of live().filter(match)) for (const w of String(e.text || "").split(",")) if (w.trim()) count.set(w.trim(), (count.get(w.trim()) || 0) + 1);
  const mine = [...count].sort((a, b) => b[1] - a[1]).map(([w]) => w);
  return [...new Map([...mine, ...extra].map((w) => [w.toLowerCase(), w])).values()].slice(0, 9);
}
const EATS = {
  Breakfast: ["Idli", "Dosa", "Upma", "Pongal", "Bread", "Egg"], Lunch: ["Rice", "Sambar", "Curd", "Fish", "Egg", "Chapati"],
  Dinner: ["Chapati", "Dosa", "Idli", "Rice", "Curd", "Fruit"], Snack: ["Coffee", "Tea", "Biscuits", "Fried snack", "Fruit", "Nuts"],
};
const eats = (meal, value) => `<fieldset><legend>Tap what you had</legend>${adders("text", usualItems((x) => x.type === "food" && x.meal === meal, EATS[meal] || EATS.Snack))}
  <input id="f-text" name="text" value="${esc(value)}" required placeholder="Or type here" aria-label="What you had"></fieldset>`;
const DEVICES = [["phone", "Phone", ["Phone screen", "Social media"]], ["tv", "TV", ["TV", "Movie"]], ["laptop", "Laptop", ["Laptop"]]];
// "Phone 1 hr, TV 30 min". Older entries have one kind and one total.
const screenText = (e) => DEVICES.filter(([id]) => e[id]).map(([id, label]) => `${label} ${dur(e[id])}`).join(", ") || `${e.kind || "Screen"}, ${dur(e.minutes || 0)}`;
const dayBefore = (d) => { const x = fromIso(d); x.setDate(x.getDate() - 1); return iso(x); };
const FIELDS = {
  food: (e) => select("meal", "Which one?", ["Snack", "Drink"], e.meal) + eats("Snack", e.text ?? "") + select("portion", "How much?", ["Small", "Normal", "Large"], e.portion || "Normal"),
  water: (e) => `<label for="f-glasses">How many glasses?</label><input id="f-glasses" name="glasses" type="number" min="1" max="20" required value="${e.glasses || 1}">`,
  medicine: (e) => `<fieldset><legend>Tap each one</legend>${adders("text", usualItems((x) => x.type === "medicine", ["Vitamin D", "Calcium", "B12"]))}
    <input id="f-text" name="text" value="${esc(e.text ?? "")}" required placeholder="Or type the name" aria-label="Medicine name"></fieldset>`,
  exercise: (e) => select("kind", "What kind?", ["Walk", "Neck exercise", "Mild workout", "Strength training"], e.kind) + minutes(e.minutes),
  breathing: (e) => minutes(e.minutes || 10),
  shower: () => "",
  phone: (e) => `<fieldset><legend>Number of calls</legend>${setters("calls", [1, 2, 3, 5, 8, 10, 15, 20].map((n) => [n, n]))}
    <input id="f-calls" name="calls" type="number" inputmode="numeric" min="1" max="200" required value="${e.calls || (e.minutes ? 1 : "")}" placeholder="Or type the number" aria-label="Number of calls"></fieldset>
    <fieldset><legend>A usual call lasts</legend>${setters("avg", [[2, "2 min"], [5, "5 min"], [10, "10 min"], [15, "15 min"], [30, "30 min"], [60, "1 hour"]])}
    <input id="f-avg" name="avg" type="number" inputmode="numeric" min="1" max="600" required value="${e.avg || e.minutes || ""}" placeholder="Or type minutes" aria-label="Minutes in a usual call"></fieldset>`,
  // One box per device, so each gets its own total for the day.
  screen: (e) => DEVICES.map(([id, label, kinds]) => {
    const now = e[id] ?? (kinds.includes(e.kind) ? e.minutes : "");
    return `<fieldset><legend>${label}</legend>${setters(id, [[0, "None"], [15, "15 min"], [30, "30 min"], [60, "1 hour"], [120, "2 hours"], [180, "3 hours"]])}
      <input id="f-${id}" name="${id}" type="number" inputmode="numeric" min="0" max="1440" value="${now}" placeholder="Or type minutes" aria-label="Minutes on ${label}"></fieldset>`;
  }).join("") + `<p class="warn" id="screen-empty" hidden>Tap a time for at least one, or tap Go back.</p>`,
  people: (e) => minutes(e.minutes),
  metime: (e) => minutes(e.minutes || 15),
  // A night spans two dates, so name both: bed time belongs to the evening before.
  sleep: (e) => { const d = e.date || day, eve = dayBefore(d), now = d === today();
    return timeField("bed", now ? `Last night (${esc(nice(eve))}), what time did you go to bed?` : `Went to bed on ${esc(nice(eve))} night`, e.bed || "", ["21:30", "22:00", "22:30", "23:00", "23:30", "00:00"]) +
      timeField("wake", now ? `Today (${esc(nice(d))}), what time did you wake up?` : `Woke up on ${esc(nice(d))} morning`, e.wake || "", ["05:30", "06:00", "06:30", "07:00", "07:30", "08:00"]); },
  note: (e) => { const all = on(e.date || day).filter((x) => x.type === "note").map((x) => x.text).join("\n");
    return `<textarea id="f-text" name="text" rows="9" required aria-label="Notes for the day" placeholder="Write as much as you like about the day">${esc(all)}</textarea>`; },
  yoga: (e) => minutes(e.minutes || 20),
  meditation: (e) => minutes(e.minutes || 10),
  other: (e) => input("text", "What did you do?", e.text ?? "", "required"),
  attack: (e) => ask1("what", "What did you feel?", [["Head spinning", "Head or room spinning"], ["Headache", "Headache"], ["Not feeling right", "Not feeling right"]], e.what, true) +
    ask1("severity", "How bad?", same(["Mild", "Medium", "Severe"]), e.severity) +
    ask1("start", "What set it off?", same(["Turning my head", "Turning in bed", "Lying down", "Getting up", "Bending down", "Looking up", "Walking", "Sitting still", "Not sure"]), e.start) +
    ask1("lasted", "How long did it last?", same(["Seconds", "A few minutes", "About an hour", "Some hours", "A day or more", "Still going"]), e.lasted) +
    `<fieldset><legend>Anything else with it?</legend>${adders("also", ["Ringing in ear", "Blocked ear", "Hearing less", "Headache", "Light or noise bothers", "Feeling unsteady"])}
      <input id="f-also" name="also" value="${esc(e.also ?? "")}" placeholder="Or type here" aria-label="Anything else with it"></fieldset>` +
    ask1("vomit", "Any vomiting?", [["No", "No feeling of it"], ["Nausea", "Felt like it"], ["Vomited", "Vomited"]], e.vomit, true) +
    ask1("tablet", "Tablet to stop vomiting?", [["No", "No tablet"], ["Yes", "Took a tablet"]], e.tablet, true) +
    input("tabletName", "Tablet name, if you know it", e.tabletName ?? "", 'autocomplete="off"') +
    `<fieldset><legend>What were you doing just before?</legend>${adders("text", ["On the phone", "Screen", "Talking", "Walking", "Resting", "Head bath"])}
      <input id="f-text" name="text" value="${esc(e.text ?? "")}" placeholder="Or type here" aria-label="Just before"></fieldset>` +
    `<p class="warn">Sudden bad headache, weakness, numbness, double vision or trouble speaking: call 112 now.</p>`,
};
const QUICK = {
  Breakfast: ["07:30", "08:00", "08:30", "09:00", "09:30", "10:00"], Lunch: ["12:30", "13:00", "13:30", "14:00", "14:30", "15:00"],
  Dinner: ["19:30", "20:00", "20:30", "21:00", "21:30", "22:00"], Snack: ["11:00", "16:00", "17:00", "18:00", "21:00", "22:00"],
  Medicine: ["08:00", "09:00", "10:00", "14:00", "20:00", "21:00"], Other: ["07:00", "09:00", "13:00", "17:00", "19:00", "21:00"],
};
const TITLES = {
  Sleep: "Your sleep last night", Breakfast: "What did you eat for breakfast?", Lunch: "What did you eat for lunch?", Dinner: "What did you eat for dinner?",
  Snack: "Any snacks or drinks?", Drink: "Any snacks or drinks?", Medicine: "Which medicines did you take?", Talking: "How long did you talk in person?", "Phone calls": "How many calls today?",
  "Me time": "Any quiet time for yourself?", "Off moment": "Tell us about it", Exercise: "Any exercise or neck moves?", Breathing: "How long did you do breathing?",
  "Screen or TV": "How long on each today?", "Head bath": "When was your head bath?", Note: "Notes for the day",
  Yoga: "How long was your yoga?", Meditation: "How long did you meditate?", "Other activity": "What else did you do?",
};
// The full-screen frame every question uses.
function shell(name, date, body) {
  const [pic, part] = LOOK[name];
  sheet.innerHTML = `<div class="in"><div class="top"><span>${esc(name)} · ${esc(nice(date))}</span><button type="button" data-close>Go back</button></div>
    <div class="badge ${part}">${icon(pic)}</div>${body}</div>`;
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  sheet.querySelectorAll("input[id]").forEach(mark);
  // Start on the question, so no button looks chosen.
  const title = sheet.querySelector("h2");
  if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
}
// The off moment has many questions, so show one at a time.
let step = null;
function stepper(editing) {
  const f = sheet.querySelector("form"), kids = [...f.children], pages = [];
  const warn = kids.find((k) => k.matches("p.warn"));
  for (const k of kids) {
    if (k === warn || k.matches("button")) continue;
    // The tablet name sits with the tablet question.
    if (k.matches("label, input")) pages[pages.length - 1].push(k);
    else pages.push([k]);
  }
  const boxes = pages.map((list) => { const box = document.createElement("div"); box.className = "step"; box.append(...list); return box; });
  boxes[0].append(warn);
  const save = f.querySelector(".primary"), nav = document.createElement("div");
  nav.className = "stepnav";
  nav.innerHTML = `<button type="button" class="other" data-step="-1">Back</button><button type="button" class="primary" data-step="1">Next</button>`;
  const count = document.createElement("div");
  count.className = "stepcount";
  f.prepend(count, ...boxes, nav);
  let at = 0;
  const show = (n) => {
    at = Math.max(0, Math.min(n, boxes.length - 1));
    boxes.forEach((b, i) => (b.hidden = i !== at));
    const last = at === boxes.length - 1;
    count.innerHTML = `<b>${at + 1} of ${boxes.length}</b><i>${boxes.map((_, i) => `<u class="${i <= at ? "on" : ""}"></u>`).join("")}</i>`;
    nav.children[0].hidden = at === 0;
    nav.children[1].hidden = last;
    save.hidden = !last && !editing;
    sheet.scrollTop = 0;
  };
  const next = () => { if ([...boxes[at].querySelectorAll("input")].every((i) => i.reportValidity())) show(at + 1); };
  step = { move: (d) => (d > 0 ? next() : show(at - 1)) };
  // A single choice moves on by itself. "Took a tablet" stays, to type its name.
  f.addEventListener("click", (ev) => {
    const r = ev.target;
    if (r.type !== "radio" || ev.detail === 0 || (r.name === "tablet" && r.value === "Yes")) return;
    const from = at;
    setTimeout(() => { if (at === from && at < boxes.length - 1) show(at + 1); }, 250);
  });
  show(0);
}

const sheet = $("#sheet");
let notice = ""; // what was just saved or skipped, shown on the next question
// Each activity has its own name, picture and colour, so it is clear what is being filled.
const LOOK = {
  Sleep: ["alarm-clock", "Morning"], Breakfast: ["utensils", "Morning"], Medicine: ["pill", "Morning"], Water: ["glass-water", "Day"],
  Lunch: ["soup", "Day"], Snack: ["cookie", "Day"], Drink: ["cup-soda", "Day"], Dinner: ["moon", "Evening"], Talking: ["messages-square", "Evening"],
  "Me time": ["armchair", "Evening"], "Off moment": ["activity", "Off"], "Phone calls": ["phone", "Evening"], Exercise: ["dumbbell", "Extra"], Breathing: ["wind", "Extra"],
  "Screen or TV": ["monitor-smartphone", "Extra"], "Head bath": ["shower-head", "Extra"], Note: ["notebook-pen", "Extra"],
  Yoga: ["person-standing", "Extra"], Meditation: ["flower-2", "Extra"], "Other activity": ["shapes", "Extra"],
};
function nameOf(type, meal) {
  if (type === "food") return meal || "Snack";
  return { people: "Talking", phone: "Phone calls", attack: "Off moment", medicine: "Medicine" }[type] || TYPES[type];
}
let toastTimer;
function toast(text) {
  const t = $("#toast");
  t.textContent = text; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2500);
}
let guide = null; // titles skipped while completing a day
const missing = (d) => keyItems().filter((i) => !answered(on(d), i));
function nextStep() {
  const left = missing(day).filter((i) => !guide.has(i.title));
  if (!left.length) return finish();
  const item = left[0], all = keyItems();
  form(item.type, { ...item.preset });
  sheet.querySelector(".top").insertAdjacentHTML("beforebegin", `${notice ? `<div class="notice" role="status">${esc(notice)}. Next:</div>` : ""}
    <div class="dots">${all.map((x) => `<i class="${x === item ? "now" : answered(on(day), x) ? "done" : ""}"></i>`).join("")}</div>
    <b>Question ${all.indexOf(item) + 1} of ${all.length}</b>`);
  notice = "";
  sheet.querySelector("[data-close]").textContent = "Stop for now";
  sheet.querySelector("form").insertAdjacentHTML("beforeend", `${item.no ? `<button type="button" class="other" data-guidenone="${item.no}">None today</button>` : ""}<button type="button" class="other" data-skip="${esc(item.title)}">Skip this one</button>`);
}
function finish() {
  guide = null; notice = "";
  const left = missing(day);
  if (!left.length && !moodAt(on(day), "night")) return askMood(day, "night", "My day is not over yet");
  const water = on(day).filter((e) => e.type === "water").reduce((n, e) => n + e.glasses, 0);
  sheet.innerHTML = `<div class="in"><h2>${left.length ? "Saved for now" : "Your day is complete"}</h2>
    <p>${esc(nice(day))}: ${filled(day)}% filled. Water: ${water} glass${water === 1 ? "" : "es"}.</p>
    ${left.length ? `<p>Still to fill: ${left.map((i) => esc(i.title)).join(", ")}.</p>` : "<p>Everything important is captured. Well done.</p>"}
    <button type="button" class="primary" data-close>Done</button></div>`;
  if (!sheet.open) sheet.showModal();
}
// The required questions cannot be dismissed; if the phone closes one anyway, it comes back.
sheet.addEventListener("cancel", (ev) => { if (sheet.querySelector("[data-sos]")) return ev.preventDefault(); guide = null; });
sheet.addEventListener("close", () => { if (!sheet.open) gate(); });
function form(type, entry) {
  const e = entry || {};
  const now = new Date();
  // Times are left blank on purpose: a pre-filled time would hide irregular habits.
  const time = e.id ? clock(e) : type === "attack" && day === today() ? `${pad(now.getHours())}:${pad(now.getMinutes())}` : "";
  const hint = type === "food" && e.text ? `<p class="warn">Rough guess. Protein food: ${PROTEIN.test(e.text) ? "yes" : "not seen"}. Dairy: ${DAIRY.test(e.text) ? "yes" : "not seen"}.</p>` : "";
  const name = nameOf(type, e.meal);
  const word = name.toLowerCase();
  let fields = FIELDS[type](e);
  // Opened from a meal: the meal is already known, so do not ask again.
  if (type === "food" && MEALS.includes(e.meal)) fields = `<input type="hidden" name="meal" value="${esc(e.meal)}">` +
    eats(e.meal, e.text ?? "") + select("portion", "How much?", ["Small", "Normal", "Large"], e.portion || "Normal");
  const ask = type === "people" ? "What time was it?" : type === "attack" ? "What time did it happen?" : `What time was ${type === "food" ? word : "it"}?`;
  shell(name, e.date || day, `<h2>${name === "Sleep" && (e.date || day) !== today() ? "Your sleep the night before" : TITLES[name] || esc(name)}</h2><form method="dialog" data-kind="${type}" data-id="${e.id || ""}">
    ${type === "attack" ? fields + timeField("time", ask, time, QUICK.Other) : fields + (["sleep", "phone", "screen", "note"].includes(type) ? "" : timeField("time", ask, time, QUICK[name] || QUICK.Other))}
    ${hint}<button class="primary">Save ${esc(word)}</button>
    ${e.id ? `<button type="button" class="other" data-delete="${e.id}">Delete</button>` : ""}</form>`);
  if (type === "attack") stepper(!!e.id);
}

/* Events */
document.addEventListener("click", async (ev) => {
  const b = ev.target.closest("button");
  if (!b) return;
  const d = b.dataset;
  const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
  if (d.scroll) return window.scrollBy({ top: Number(d.scroll) * window.innerHeight * 0.7, behavior });
  if ("next" in d) return document.querySelector(".moment.next")?.scrollIntoView({ block: "center", behavior });
  if ("complete" in d) { guide = new Set(); notice = ""; return nextStep(); }
  if (d.skip) { guide.add(d.skip); notice = "Skipped"; return nextStep(); }
  if (d.guidenone) { notice = `✓ ${NONE[d.guidenone]}`; add({ type: "none", what: d.guidenone, date: day, hour: 23 }); render(); return nextStep(); }
  if (d.set) { const f = document.getElementById(d.set); f.value = d.v; return mark(f); }
  if (d.add) {
    const f = document.getElementById(d.add), words = f.value.split(",").map((w) => w.trim()).filter(Boolean);
    const has = words.some((w) => w.toLowerCase() === d.v.toLowerCase());
    f.value = (has ? words.filter((w) => w.toLowerCase() !== d.v.toLowerCase()) : [...words, d.v]).join(", ");
    return mark(f);
  }
  if (d.row) return openRow(d.row);
  if (d.more) return form(itemAt(d.more).type, { ...itemAt(d.more).preset });
  if (d.formnone) { add({ type: "none", what: d.formnone, date: day, hour: 23 }); sheet.close(); return render(); }
  if (d.later) { later = [...later.filter((k) => k !== day + d.later), day + d.later]; if (missing(day).every((i) => later.includes(day + i.title))) later = [day + d.later]; return render(); }
  if (d.step) return step.move(Number(d.step));
  if (d.answer) {
    setMood(d.answer, d.when, d.date); sheet.close(); render();
    return toast(dayDone(d.date) ? "✓ Your day is complete" : "✓ Saved");
  }
  if (d.ask) return askMood(day, d.ask, "Go back");
  if ("nightlater" in d) { remember("myday.night", Date.now() + SNOOZE); return sheet.close(); }
  if ("sos" in d) { day = today(); tab = "day"; render(); return form("attack"); }
  if (d.tab) { tab = d.tab; if (tab === "day") day = today(); }
  else if (b.id === "attack") return form("attack");
  else if (d.day || d.open) { day = d.day || d.open; tab = "day"; }
  else if (d.none) { add({ type: "none", what: d.none, date: day, hour: 23 }); }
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
// Show which choices are already in a box.
function mark(f) {
  const words = f.value.split(",").map((w) => w.trim().toLowerCase());
  sheet.querySelectorAll(`[data-set="${f.id}"]`).forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === f.value));
  sheet.querySelectorAll(`[data-add="${f.id}"]`).forEach((b) => b.setAttribute("aria-pressed", words.includes(b.dataset.v.toLowerCase())));
}
document.addEventListener("input", (ev) => { if (sheet.contains(ev.target) && ev.target.id) mark(ev.target); });
function add(data) { entries.push({ ...data, id: crypto.randomUUID(), updated: Date.now() }); persist(); }
document.addEventListener("submit", (ev) => {
  ev.preventDefault();
  const f = ev.target, data = Object.fromEntries(new FormData(f));
  for (const k of ["minutes", "glasses", "calls", "avg"]) if (k in data) data[k] = Number(data[k]);
  let type = f.dataset.kind;
  if (type === "phone") Object.assign(data, { minutes: data.calls * data.avg, allday: true, time: "23:00" });
  if (type === "screen") {
    for (const [id] of DEVICES) data[id] = Number(data[id]) || 0;
    const minutes = DEVICES.reduce((n, [id]) => n + data[id], 0);
    // All "None" is a real answer; all left blank is not.
    if (!DEVICES.some(([id]) => f.elements[id].value !== "")) return (f.querySelector("#screen-empty").hidden = false);
    Object.assign(data, { minutes, kind: "", allday: true, time: "23:00" });
  }
  if (type === "note") Object.assign(data, { allday: true, time: "23:00" });
  if (type === "sleep") data.time = data.wake;
  data.hour = Number(data.time.slice(0, 2));
  const old = entries.find((x) => x.id === f.dataset.id);
  if (old) Object.assign(old, data, { type, updated: Date.now() });
  else add({ ...data, type, date: day });
  if (type === "note" && old) for (const x of on(old.date)) if (x.type === "note" && x !== old) Object.assign(x, { del: true, updated: Date.now() });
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

/* While the page is open: refresh when left alone, and nudge if nothing has been filled for a while. */
const IDLE = 15 * 60000, QUIET = 3 * 3600000, SNOOZE = 3600000;
let touched = Date.now();
for (const name of ["pointerdown", "keydown", "input", "scroll"]) document.addEventListener(name, () => (touched = Date.now()), { capture: true, passive: true });
const remember = (key, value) => { try { if (value === undefined) return Number(localStorage.getItem(key)) || 0; localStorage.setItem(key, value); } catch {} return 0; };
if (!remember("myday.since")) remember("myday.since", Date.now());
function nudge() {
  const now = Date.now(), hour = new Date().getHours();
  const last = Math.max(remember("myday.since"), ...live().map((e) => e.updated));
  // Never at night, never over a question that is being filled, and not once the day is complete.
  if (sheet.open || hour < 7 || hour >= 22 || now - last < QUIET || now < remember("myday.snooze") || !missing(today()).length) return;
  tab = "day"; day = today(); render();
  sheet.innerHTML = `<div class="in"><div class="badge">${icon("alarm-clock")}</div><h2>Time is passing</h2>
    <p>Nothing has been added for over ${Math.floor((now - last) / 3600000)} hours. Please enter your details while you still remember them.</p>
    <button type="button" class="primary" data-complete>Fill now</button><button type="button" class="other" data-snooze>Remind me in 1 hour</button></div>`;
  sheet.showModal();
}
function tick() {
  if (document.hidden) return;
  if ((!sheet.open || sheet.querySelector("[data-moodbox]")) && Date.now() - touched >= IDLE) return location.reload();
  gate();
  nudge();
}
setInterval(tick, 60000);
document.addEventListener("visibilitychange", tick);
// Closing the nudge any way counts as "later", so it does not come straight back.
sheet.addEventListener("close", () => { if (sheet.querySelector("[data-snooze]")) remember("myday.snooze", Date.now() + SNOOZE); });
document.addEventListener("click", (ev) => { if (ev.target.closest("[data-snooze]")) sheet.close(); });

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
render();
gate();
nudge();
