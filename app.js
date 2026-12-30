const MODEL = "claude-sonnet-5-5";
const SDK_URL = "https://esm.sh/@anthropic-ai/sdk@1.23.0";
const P = {
  id: "kohti", file: "kesakuntoon", name: "Kesäkuntoon", hello: "🌸 Hei Inka!",
  icons: { title: "🌸", weight: "🌷", kcal: "🍓" },
  countdown: "päivää kesälomaan", titleLabel: "Etusivun otsikko", titleHint: "", dateLabel: "Kesäloma alkaa",
  defaults: { title: "Kesäkuntoon!", sex: "f", age: 25, heightCm: 168, startKg: 75, goalKg: 65, goalDate: "2027-06-01" },
  colors: { main: "#4F86B5", deep: "#2E4A6B", over: "#D96C7B", goal: "#6BAF8F", pace: "#E6A0B8", workout: "#C2577A", grid: "#E9DCC4" },
  ...window.PROFILE
};
const C = P.colors;
const KEY = `${P.id}_key`;
const DATA = `${P.id}_data`;

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = n => Math.round(n).toLocaleString("fi-FI");
const kg = n => n.toLocaleString("fi-FI", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => iso(new Date());
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a, b) => Math.round((Date.UTC(...b.split("-").map((v, i) => i === 1 ? v - 1 : +v)) - Date.UTC(...a.split("-").map((v, i) => i === 1 ? v - 1 : +v))) / 86400000);
const monday = s => { const d = parse(s); const wd = (d.getDay() + 6) % 7; return addDays(s, -wd); };
const nextMonday = s => addDays(monday(s), 7);
const fiDate = s => { const d = parse(s); return `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`; };
const fiShort = s => { const d = parse(s); return `${["su", "ma", "ti", "ke", "to", "pe", "la"][d.getDay()]} ${d.getDate()}.${d.getMonth() + 1}.`; };

const defaults = () => ({ ...P.defaults, startDate: today() });

const SPORTS = P.sports || {
  sali: { emoji: "🏋️‍♀️", label: "Sali", net: 2.8, min: 60 },
  koti: { emoji: "🤸‍♀️", label: "Kotitreeni", net: 3.5, min: 30 },
  kavely: { emoji: "🚶‍♀️", label: "Kävely", net: 2.0, min: 30 },
  juoksu: { emoji: "🏃‍♀️", label: "Juoksu", net: 5.6, min: 30 },
  uinti: { emoji: "🏊‍♀️", label: "Uinti", net: 4.0, min: 60 },
  dance: { emoji: "💃", label: "Just Dance", net: 3.5, min: 30 },
  muu: { emoji: "✨", label: "Muu", net: 2.8, min: 60 }
};
const BASE_ACTIVITY = 1.4;
const RANGES = { week: ["1 vko", 7], month: ["1 kk", 30], all: ["Koko aika", null] };
const EFFORTS = {
  kevyt: { label: "Kevyt", hint: "Laskettelu, rauhallinen pyöräily, venyttely", net: 1.5 },
  keski: { label: "Keskiraskas", hint: "Reipas pyöräily, tanssi, vaellus", net: 2.8 },
  raskas: { label: "Raskas", hint: "Hiihto, kamppailulaji, kova intervalli", net: 4.5 }
};
const workoutTitle = w => `${(SPORTS[w.sport] || SPORTS.muu).label}${EFFORTS[w.effort] ? ` (${EFFORTS[w.effort].label.toLowerCase()})` : ""} ${durText(w.minutes)}`;
const sportKcal = (id, min, kgs, effort) => Math.round((EFFORTS[effort]?.net ?? SPORTS[id].net) * kgs * min / 60 / 10) * 10;
const durText = m => m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
const sum = (list, key) => list.reduce((a, x) => a + x[key], 0);

let db = normalize(load());
function load() {
  try { return JSON.parse(localStorage.getItem(DATA)) || {}; }
  catch { return {}; }
}
function normalize(d) {
  return {
    settings: d.settings || null, meals: d.meals || [], weighins: d.weighins || [], targets: d.targets || {},
    workouts: d.workouts || [], workoutsFrom: d.workoutsFrom || today(), weekSeen: d.weekSeen || null, favorites: d.favorites || [], lastBackup: d.lastBackup || null
  };
}
function save() { localStorage.setItem(DATA, JSON.stringify(db)); }
if (db.settings) save();
const apiKey = () => localStorage.getItem(KEY) || "";

const Calc = {
  minKcal: s => s.sex === "m" ? 1800 : 1300,
  protein: s => Math.round(s.goalKg * 1.8 / 5) * 5,
  bmr: (k, s) => 10 * k + 6.25 * s.heightCm - 5 * s.age + (s.sex === "m" ? 5 : -161),
  daysLeft: (s, t = today()) => Math.max(0, daysBetween(t, s.goalDate)),
  points(s, w) {
    return [{ date: s.startDate, kg: s.startKg }, ...w.filter(x => x.date > s.startDate).sort((a, b) => a.date < b.date ? -1 : 1)];
  },
  weekly(s, w) {
    const all = this.points(s, w);
    const groups = new Map();
    for (const p of all.slice(1)) groups.set(monday(p.date), p);
    return [all[0], ...[...groups.keys()].sort().map(k => groups.get(k))];
  },
  adjustments(s, w) {
    const pts = this.weekly(s, w.filter(x => x.date <= s.goalDate));
    const out = []; let total = 0, last = 0;
    for (let k = 1; k < pts.length; k++) {
      if (k - last < 2) continue;
      const fast = k >= 3 && [1, 2, 3].every(i => {
        const a = pts[k - i], b = pts[k - i + 1];
        const weeks = Math.max(1, daysBetween(a.date, b.date)) / 7;
        return (a.kg - b.kg) / weeks > 0.011 * s.startKg;
      });
      const drop2 = pts[k - 2].kg - pts[k].kg;
      if (fast && total + 150 <= 600) {
        total += 150; last = k;
        out.push({ date: pts[k].date, total, reason: "Pudotus on ollut kolmena viikkona peräkkäin liian nopeaa – lisätään 150 kcal lihasten ja jaksamisen suojaamiseksi." });
      } else if (!fast && drop2 < 0.3 && pts[k].kg > s.goalKg + 0.5 && total - 150 >= -600) {
        total -= 150; last = k;
        out.push({ date: pts[k].date, total, reason: `Paino laski vain ${kg(drop2)} kg kahden punnituksen aikana – vähennetään 150 kcal.` });
      }
    }
    return out;
  },
  plan(s, w, t = today()) {
    const latest = [...w].sort((a, b) => a.date < b.date ? 1 : -1)[0];
    const current = latest ? latest.kg : s.startKg;
    const tdee = this.bmr(current, s) * (t < db.workoutsFrom ? s.activity : BASE_ACTIVITY);
    const over = t > s.goalDate;
    const days = Math.max(28, this.daysLeft(s, t));
    const deficit = over ? 0 : Math.min(1000, Math.max(0, current - s.goalKg) * 7700 / days);
    const adj = this.adjustments(s, w);
    const adjTotal = adj.length ? adj[adj.length - 1].total : 0;
    const raw = Math.round(tdee - deficit + adjTotal);
    return { current, tdee: Math.round(tdee), deficit: Math.round(deficit), adjustment: adjTotal, lastAdj: adj[adj.length - 1] || null, target: Math.max(this.minKcal(s), raw), daysLeft: this.daysLeft(s, t), maintenance: over, floored: raw < this.minKcal(s) };
  },
  planFor(s, w, locked, date, t = today()) {
    const p = this.plan(s, w.filter(x => x.date <= date), date);
    const base = date >= t || locked[date] == null ? p.target : locked[date];
    const burned = sum(db.workouts.filter(x => x.date === date), "kcal");
    return { ...p, target: base + burned, burned };
  },
  weighDue(s, w, t = today()) {
    const m = monday(t);
    if (m < s.startDate) return false;
    return !w.some(x => x.date >= m);
  }
};

const Checks = {
  odd(value, date, known, limit) {
    const days = m => Math.abs(daysBetween(m.date, date));
    const near = known.filter(m => m.date !== date).sort((a, b) => days(a) - days(b))[0];
    return near && Math.abs(value - near.kg) > limit + Math.max(0, days(near) / 7 - 1) ? near : null;
  }
};

const Week = {
  summary(s, t) {
    const mon = monday(t), from = addDays(mon, -7), to = addDays(mon, -1);
    if (to < s.startDate) return null;
    const inWeek = x => x.date >= from && x.date <= to;
    const meals = db.meals.filter(m => inWeek(m) && m.kcal > 0), days = [...new Set(meals.map(m => m.date))], sport = db.workouts.filter(inWeek);
    const weight = this.change(Calc.points(s, db.weighins), from, t);
    if (!days.length && !sport.length && !weight) return null;
    const avg = n => days.length ? Math.round(n / days.length) : 0;
    return {
      from, to, days: days.length, kcal: avg(sum(meals, "kcal")), protein: avg(sum(meals, "protein")),
      target: avg(days.reduce((a, d) => a + Calc.planFor(s, db.weighins, db.targets, d, t).target, 0)),
      workouts: sport.length, minutes: sum(sport, "minutes"), weight
    };
  },
  change(all, from, t) {
    const groups = new Map();
    for (const p of all.filter(x => x.date <= t)) groups.set(monday(p.date), p);
    const [a, b] = [...groups.values()].slice(-2);
    return b && b.date >= from ? { from: a.date, to: b.date, delta: b.kg - a.kg } : null;
  }
};

const state = { tab: "log", date: today(), day: today(), draft: "", busy: false, msg: null, err: false, pending: null, pendingUrl: null, detail: "", ranges: { weight: "month", kcal: "month", workout: "month" } };

function render() {
  if (!db.settings || !apiKey()) return renderSetup();
  const s = db.settings, t = today();
  const plan = Calc.plan(s, db.weighins, t);
  if (db.targets[t] !== plan.target) { db.targets[t] = plan.target; save(); }
  const app = $("#app");
  app.innerHTML = (state.tab === "log" ? logView(s, plan, t) : state.tab === "favs" ? favsView(t) : state.tab === "charts" ? chartsView(s, plan, t) : settingsView(s)) + navView();
  bind(s, t);
  if (state.tab === "log") { drawHero($("#hero")); showSuggestions(); }
  if (state.tab === "charts") drawCharts(s, t);
}

function navView() {
  return `<nav>
    <button data-tab="log" class="${state.tab === "log" ? "on" : ""}"><i>✏️</i>Kirjaa</button>
    <button data-tab="favs" class="${state.tab === "favs" ? "on" : ""}"><i>⭐</i>Suosikit</button>
    <button data-tab="charts" class="${state.tab === "charts" ? "on" : ""}"><i>📈</i>Graafit</button>
    <button data-tab="settings" class="${state.tab === "settings" ? "on" : ""}"><i>⚙️</i>Asetukset</button>
  </nav>`;
}

function logView(s, plan, t) {
  const date = state.date;
  const meals = db.meals.filter(m => m.date === date).sort((a, b) => a.time === b.time ? b.id - a.id : a.time < b.time ? 1 : -1);
  const dp = Calc.planFor(s, db.weighins, db.targets, date, t);
  const kcal = meals.reduce((a, m) => a + m.kcal, 0);
  const prot = meals.reduce((a, m) => a + m.protein, 0);
  const pg = Calc.protein(s);
  const over = kcal > dp.target;
  const pct = Math.min(100, kcal / dp.target * 100);
  const label = date === t ? "Tänään" : date === addDays(t, -1) ? "Eilen" : fiShort(date);
  const due = Calc.weighDue(s, db.weighins, t);
  const lastW = [...db.weighins].sort((a, b) => a.date < b.date ? 1 : -1);
  return `
  <header class="hero"><canvas id="hero"></canvas>
    <div class="txt"><div class="t1">${P.icons.title}&nbsp; ${esc(s.title)}</div><div class="t2">${plan.daysLeft}</div><div class="t3">${P.countdown}</div></div>
    <svg class="waves" viewBox="0 0 400 34" preserveAspectRatio="none"><path d="M0 18 Q50 4 100 16 T200 16 T300 16 T400 14 V34 H0Z" fill="rgba(255,255,255,.5)"/><path d="M0 24 Q60 12 120 22 T240 22 T400 20 V34 H0Z" style="fill:var(--sand)"/></svg>
  </header>
  <main>
    ${state.pending ? `<section class="card">
      <h3>📸 Lisää tarkennus (valinnainen)</h3>
      <img src="${state.pendingUrl}" alt="" style="width:100%;height:200px;object-fit:cover;border-radius:16px">
      <textarea class="tin" id="detail" rows="2" placeholder="esim. söin puolet, kastikkeessa kermaa, iso annos" style="width:100%;margin-top:10px;border-radius:16px;font-size:16px;resize:none">${esc(state.detail)}</textarea>
      <div class="row"><button class="btn ghost" id="pCancel" style="flex:1">Peruuta</button><button class="btn" id="pGo" style="flex:1.4">Analysoi</button></div>
      ${state.msg ? `<div class="msg ${state.err ? "err" : ""}">${esc(state.msg)}</div>` : ""}
    </section>` : `<section class="card">
      <button class="cam" id="camBtn" ${state.busy ? "disabled" : ""}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="#fff"><path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z"/></svg>
        <div><b>Kuvaa ruoka</b><span>Claude arvioi kalorit ja proteiinin</span></div>
      </button>
      <input type="file" id="camIn" accept="image/*" capture="environment" class="hidden">
      <input type="file" id="galIn" accept="image/*" class="hidden">
      <div class="row" style="margin-top:12px">
        <input class="tin" id="txt" placeholder="…tai kirjoita mitä söit" autocomplete="off" value="${esc(state.draft)}" ${state.busy ? "disabled" : ""}>
        <button class="send" id="sendBtn" ${state.draft && !state.busy ? "" : "disabled"} aria-label="Lähetä">➤</button>
      </div>
      <button class="link" id="galBtn" ${state.busy ? "disabled" : ""}>🖼️ Valitse kuva galleriasta</button>
      <div class="sugs" id="sugs"></div>
      ${state.busy ? `<div class="busy"><div class="spin"></div>Claude arvioi ateriaa…</div>` : ""}
      ${state.msg && !state.weighMsg ? `<div class="msg ${state.err ? "err" : ""}">${esc(state.msg)}</div>` : ""}
    </section>`}
    ${db.weekSeen !== monday(t) ? weekCard(Week.summary(s, t), s) : ""}
    ${backupDue(t) ? `<section class="card due"><h3>💾 Viikon varmuuskopio</h3>
      <p class="hint" style="margin:0">Tallenna tiedot tiedostoon, niin ne säilyvät, vaikka puhelin vaihtuisi. Paikaksi sopii iCloud Drive tai OneDrive.</p>
      <button class="btn" id="backupNow">Tallenna varmuuskopio</button></section>` : ""}
    <section class="card">
      <div class="dayhead"><button id="prev">‹</button><span>${label}&nbsp; ${fiDate(date)}</span><button id="next" ${date >= t ? "disabled" : ""}>›</button></div>
      <div class="big"><span class="k ${over ? "over" : ""}">${fmt(kcal)}</span><span class="g">/ ${fmt(dp.target)} kcal</span>
        <span class="p"><small>Proteiini</small><b class="${prot >= pg ? "ok" : ""}">${prot} / ${pg} g</b></span></div>
      <div class="bar"><i class="${over ? "over" : ""}" style="width:${pct}%"></i></div>
      <div class="barl"><span>${Math.round(kcal / dp.target * 100)} % tavoitteesta</span>${over ? `<b class="over">${fmt(kcal - dp.target)} kcal yli tavoitteen</b>` : `<b>jäljellä ${fmt(dp.target - kcal)} kcal</b>`}</div>
      ${dp.lastAdj ? `<div class="adj">${P.icons.title} Tavoitetta säädetty ${dp.adjustment > 0 ? "+" : "−"}${Math.abs(dp.adjustment)} kcal: ${esc(dp.lastAdj.reason)}</div>` : ""}
      ${dp.maintenance ? `<div class="adj">🏁 Tavoitepäivä on ohi. Tavoite on nyt ylläpitokalorit. Voit asettaa uuden tavoitepäivän asetuksista.</div>` : ""}
      ${workoutView(date, dp)}
      ${meals.length ? `<div class="daysum"><span>Syöty <b>${fmt(kcal)} kcal</b></span>${over ? `<span class="over"><b>${fmt(kcal - dp.target)} kcal</b> yli</span>` : `<span>Jäljellä <b>${fmt(dp.target - kcal)} kcal</b></span>`}</div>` : `<p class="hint" style="margin-top:14px">Ei vielä ruokakirjauksia.</p>`}
      ${meals.map(m => `<article class="meal">
        <div class="mtop"><span class="mtime">${m.time}</span><button class="star${Favs.has(m.name) ? " on" : ""}" data-star="${m.id}" aria-label="${Favs.has(m.name) ? "Poista suosikeista" : "Lisää suosikkeihin"}">${Favs.has(m.name) ? "★" : "☆"}</button><button class="pen" data-edit="${m.id}" aria-label="Muokkaa">✏️</button><button class="del" data-del="${m.id}" aria-label="Poista">🗑</button></div>
        <b class="mname">${esc(m.name)}</b>
        ${m.note ? `<p class="mnote">${esc(m.note)}</p>` : ""}
        <div class="mnums"><span><b>${fmt(m.kcal)}</b> kcal</span><span><b>${m.protein} g</b> proteiinia</span></div>
      </article>`).join("")}
      ${meals.length ? `<p class="hint">Kynästä voit muokata ruokien painoa, kaloreita ja proteiinia.</p>` : ""}
    </section>
    <section class="card ${due ? "due" : ""}">
      <h3>⚖️ Punnitus${due ? " – maanantai, punnitse nyt!" : ""}</h3>
      <div class="row"><input class="tin" id="wkg" inputmode="decimal" placeholder="Paino (kg)" style="border-radius:12px"><input class="tin" id="wdate" type="date" value="${t}" max="${t}" style="border-radius:12px;flex:.9"></div>
      <button class="btn" id="wsave">Tallenna punnitus</button>
      ${state.msg && state.weighMsg ? `<div class="msg ${state.err ? "err" : ""}">${esc(state.msg)}</div>` : ""}
      <div class="wlist">${lastW.slice(0, 5).map(w => `<div><span>${fiDate(w.date)}</span><b>${kg(w.kg)} kg</b><button class="del" data-wdel="${w.date}">🗑</button></div>`).join("")}</div>
      <p class="hint">Lähtöpaino ${kg(s.startKg)} kg · seuraava punnitus ma ${fiDate(nextMonday(t)).slice(0, -4)}</p>
    </section>
  </main>`;
}

const dayMonth = s => fiDate(s).slice(0, -4);
function weekCard(w, s) {
  if (!w) return "";
  const cell = (label, value, extra) => `<div>${label}<b>${value}</b>${extra}</div>`;
  const d = w.weight?.delta;
  return `<section class="card" id="week"><h3>📊 Viime viikko ${dayMonth(w.from)}–${dayMonth(w.to)}</h3>
    <div class="stat">
      ${w.days ? cell("Kalorit päivässä", `${fmt(w.kcal)} kcal`, `tavoite ${fmt(w.target)}`) + cell("Proteiini päivässä", `${w.protein} g`, `tavoite ${Calc.protein(s)}`) : ""}
      ${cell("Treenit", w.workouts ? `${w.workouts} kpl` : "Ei treenejä", w.workouts ? `yhteensä ${kg(w.minutes / 60)} h` : "")}
      ${w.weight ? cell("Paino", `${d > .04 ? "+" : d < -.04 ? "−" : "±"}${kg(Math.abs(d))} kg`, `${dayMonth(w.weight.from)} → ${dayMonth(w.weight.to)}`) : ""}
    </div>
    <p class="hint">${!w.days ? "Ei ruokakirjauksia viime viikolla." : w.days === 7 ? "Keskiarvo koko viikolta." : `Keskiarvo niiltä päiviltä, joille on kirjauksia (${w.days}/7).`}</p>
    <button class="btn ghost" id="weekOk">Selvä</button></section>`;
}
function workoutView(date, dp) {
  const list = db.workouts.filter(w => w.date === date);
  return `<div class="wohead"><b>💪 Treenit</b>${dp.burned ? `<span>+${fmt(dp.burned)} kcal tavoitteeseen</span>` : ""}</div>
    <div class="sports">${Object.entries(SPORTS).map(([id, p]) => `<button data-sport="${id}"><i>${p.emoji}</i>${p.label}</button>`).join("")}</div>
    ${list.map(w => { const p = SPORTS[w.sport] || SPORTS.muu; return `<div class="wo"><button class="woedit" data-wo="${w.id}"><span>${p.emoji} ${workoutTitle(w)}</span><b>+${fmt(w.kcal)} kcal</b></button><button class="del" data-wodel="${w.id}" aria-label="Poista treeni">🗑</button></div>`; }).join("")}`;
}

function workoutDlg(id, existing) {
  const s = db.settings, p = SPORTS[id], date = state.date;
  const kgs = Calc.planFor(s, db.weighins, db.targets, date).current;
  let minutes = existing ? existing.minutes : p.min;
  const WHEEL = 44;
  const wheel = (part, count, label) => `<div class="wheel" data-wheel="${part}" tabindex="0" role="spinbutton" aria-label="${label}" aria-valuemin="0" aria-valuemax="${count - 1}">${Array.from({ length: count }, (_, i) => `<div>${i}</div>`).join("")}</div>`;
  const place = () => d.querySelectorAll("[data-wheel]").forEach(w => { w.scrollTop = WHEEL * (w.dataset.wheel === "h" ? Math.floor(minutes / 60) : minutes % 60); });
  const readTime = () => [...d.querySelectorAll("[data-wheel]")].reduce((a, w) => a + (w.dataset.wheel === "h" ? 60 : 1) * Math.max(0, Math.min(w.children.length - 1, Math.round(w.scrollTop / WHEEL))), 0);
  const showTime = () => {
    d.querySelectorAll("[data-wheel]").forEach(w => {
      const v = w.dataset.wheel === "h" ? Math.floor(minutes / 60) : minutes % 60;
      w.setAttribute("aria-valuenow", v);
      [...w.children].forEach((x, i) => x.classList.toggle("on", i === v));
    });
    $("#timeSum").textContent = minutes ? `${durText(minutes)} · +${fmt(sportKcal(id, minutes, kgs, effort))} kcal` : "Valitse aika";
    $("#timeSave").disabled = !minutes;
  };
  const d = $("#dlg");
  let effort = EFFORTS[existing?.effort] ? existing.effort : null;
  const show = () => {
    const ask = id === "muu" && !effort;
    d.innerHTML = `<h2>${p.emoji} ${p.label}</h2>${effort ? `<div class="effort"><b>Teho: ${EFFORTS[effort].label.toLowerCase()}</b><button id="chEffort">Vaihda</button></div>` : ""}
      <div>${ask ? "Kuinka raskas?" : "Kuinka kauan?"}</div>
      ${ask
        ? `<div class="durs">${Object.entries(EFFORTS).map(([k, e]) => `<button class="eff" data-effort="${k}"><b>${e.label}</b><small>${e.hint}</small></button>`).join("")}</div>`
        : `<div class="wheels">${wheel("h", 24, "Tunnit")}<b>h</b>${wheel("m", 60, "Minuutit")}<b>min</b></div><div class="wsum" id="timeSum" aria-live="polite"></div>`}
      <div class="dbtn"><button id="dc">Peruuta</button>${ask ? "" : `<button id="timeSave">Tallenna</button>`}</div>`;
    d.scrollTop = 0;
    $("#dc").onclick = () => d.close();
    if (effort) $("#chEffort").onclick = () => { effort = null; show(); };
    d.querySelectorAll("[data-effort]").forEach(b => b.onclick = () => { effort = b.dataset.effort; show(); });
    if (ask) return;
    d.querySelectorAll("[data-wheel]").forEach(w => {
      w.onscroll = () => {
        if (!d.open) return;
        const next = readTime();
        if (next !== minutes) { minutes = next; showTime(); }
      };
      [...w.children].forEach((x, i) => x.onclick = () => w.scrollTo({ top: i * WHEEL, behavior: "smooth" }));
    });
    $("#timeSave").onclick = () => {
      minutes = readTime();
      if (!minutes) return showTime();
      const w = { minutes, kcal: sportKcal(id, minutes, kgs, effort), ...(effort ? { effort } : {}) };
      if (existing) Object.assign(existing, w);
      else db.workouts.push({ id: Date.now(), date, sport: id, ...w });
      save(); d.close(); render();
    };
    place();
    showTime();
  };
  show();
  d.showModal();
  place();
}

function pageHead(title, sub = "") {
  return `<header class="page"><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}
    <svg class="waves" viewBox="0 0 400 34" preserveAspectRatio="none"><path d="M0 18 Q50 4 100 16 T200 16 T300 16 T400 14 V34 H0Z" fill="rgba(255,255,255,.5)"/><path d="M0 24 Q60 12 120 22 T240 22 T400 20 V34 H0Z" style="fill:var(--sand)"/></svg></header>`;
}

function chartHead(title, key) {
  return `<div class="chead"><h3>${title}</h3>${Object.entries(RANGES).map(([r, [label]]) => `<button data-chart="${key}" data-range="${r}" class="${state.ranges[key] === r ? "on" : ""}">${label}</button>`).join("")}</div>`;
}

function chartsView(s, plan, t) {
  const cur = plan.current, m = monday(t);
  const hours = (from, until) => kg(sum(db.workouts.filter(w => w.date >= from && w.date < until), "minutes") / 60);
  return `${pageHead("Graafit", `${plan.daysLeft} ${P.countdown} · ${kg(cur)} → ${kg(s.goalKg)} kg`)}<main class="wide">
    <section class="card">${chartHead(`${P.icons.weight} Paino`, "weight")}
      <canvas id="wchart" style="width:100%;height:220px"></canvas>
      <div class="legend"><span style="--c:${C.main}">Punnitukset</span><span style="--c:${C.pace}">Tavoitetahti</span></div>
      <p class="hint">${cur > s.startKg ? "Noussut" : "Pudotettu"} ${kg(Math.abs(s.startKg - cur))} kg · jäljellä ${kg(Math.max(0, cur - s.goalKg))} kg</p>
    </section>
    <section class="card">${chartHead(`${P.icons.kcal} Kalorit`, "kcal")}
      <canvas id="kchart" style="width:100%;height:200px"></canvas>
      <div class="legend"><span style="--c:${C.main}">Alle tavoitteen</span><span style="--c:${C.over}">Yli</span><span style="--c:${C.goal}">Päivän tavoite</span></div>
    </section>
    <section class="card">${chartHead("💪 Treenitunnit", "workout")}
      <canvas id="tchart" style="width:100%;height:160px"></canvas>
      <div class="legend"><span style="--c:${C.workout}">Kaikki lajit yhteensä, tuntia päivässä</span></div>
      <p class="hint">Tällä viikolla ${hours(m, addDays(m, 7))} h · viime viikolla ${hours(addDays(m, -7), m)} h</p>
    </section>
  </main>`;
}

function settingsView(s) {
  return `${pageHead("Asetukset")}<main>
    ${state.msg ? `<div class="msg ${state.err ? "err" : ""}">${esc(state.msg)}</div>` : ""}
    <section class="card"><h3>⚙️ Omat tiedot</h3>${settingsForm(s)}
      <button class="btn" id="saveSet">Tallenna asetukset</button>
    </section>
    <section class="card"><h3>🔑 API-avain</h3>
      <p class="hint" style="margin:0">Avain on tallessa vain tässä puhelimessa.</p>
      <button class="btn ghost" id="chKey">Vaihda API-avain</button>
    </section>
    <section class="card"><h3>💾 Varmuuskopio</h3>
      <p class="hint" style="margin:0 0 4px">Tallenna tiedot tiedostoon iCloud Driveen, OneDriveen tai puhelimeen. ${db.lastBackup ? `Viimeksi tallennettu ${fiDate(db.lastBackup)}.` : "Varmuuskopiota ei ole vielä tehty."}</p>
      <button class="btn" id="backup">Tallenna varmuuskopio</button>
      <button class="btn ghost" id="restore">Palauta varmuuskopiosta</button>
    </section>
  </main>`;
}

function settingsForm(s) {
  return `
  <label class="f">${P.titleLabel}<input id="s_title" value="${esc(s.title)}" placeholder="${P.titleHint}" maxlength="28"></label>
  <label class="f">Sukupuoli<select id="s_sex"><option value="f" ${s.sex === "f" ? "selected" : ""}>Nainen</option><option value="m" ${s.sex === "m" ? "selected" : ""}>Mies</option></select></label>
  <label class="f">Ikä<input id="s_age" inputmode="numeric" value="${s.age ?? ""}"></label>
  <label class="f">Pituus (cm)<input id="s_height" inputmode="numeric" value="${s.heightCm ?? ""}"></label>
  <label class="f">Lähtöpaino (kg)<input id="s_start" inputmode="decimal" value="${String(s.startKg ?? "").replace(".", ",")}"></label>
  <label class="f">Aloituspäivä<input id="s_startDate" type="date" value="${s.startDate}"></label>
  <label class="f">Tavoitepaino (kg)<input id="s_goal" inputmode="decimal" value="${String(s.goalKg ?? "").replace(".", ",")}"></label>
  <label class="f">${P.dateLabel}<input id="s_goalDate" type="date" value="${s.goalDate ?? ""}"></label>`;
}

function readSettings() {
  const num = id => parseFloat($(id).value.replace(",", "."));
  const s = {
    title: $("#s_title").value.trim() || P.defaults.title, sex: $("#s_sex").value,
    age: Math.round(num("#s_age")), heightCm: Math.round(num("#s_height")), activity: db.settings?.activity ?? BASE_ACTIVITY,
    startKg: num("#s_start"), startDate: $("#s_startDate").value, goalKg: num("#s_goal"), goalDate: $("#s_goalDate").value
  };
  if (!s.title) return "Kirjoita, mihin laskuri laskee päiviä.";
  if (!(s.age >= 14 && s.age <= 99)) return "Tarkista ikä.";
  if (!(s.heightCm >= 120 && s.heightCm <= 230)) return "Tarkista pituus.";
  if (!(s.startKg >= 35 && s.startKg <= 300)) return "Tarkista lähtöpaino.";
  if (!(s.goalKg >= 35 && s.goalKg < s.startKg)) return "Tavoitepainon pitää olla lähtöpainoa pienempi.";
  if (!s.startDate || !s.goalDate) return "Valitse aloituspäivä ja tavoitepäivä.";
  if (s.startDate > today()) return "Aloituspäivä ei voi olla tulevaisuudessa.";
  if ( s.goalDate <= s.startDate) return "Tavoitepäivän pitää olla aloituspäivän jälkeen.";
  return s;
}

function renderSetup() {
  const s = db.settings || defaults();
  const needKey = !apiKey();
  $("#app").innerHTML = `<div class="setup">
    <h1>${P.hello}</h1>
    <p>Täytä tietosi kerran. Sovellus laskee niistä päivittäisen kaloritavoitteen, joka päivittyy punnitusten mukaan. Tiedot tallentuvat vain tähän puhelimeen.</p>
    ${db.settings ? "" : `<section class="card">${settingsForm(s)}</section>`}
    ${needKey ? `<section class="card"><h3>🔑 Claude API -avain</h3><p class="hint" style="margin:0">Ruokakuvien arviointiin tarvitaan avain. Se tallennetaan vain tähän puhelimeen.</p>
      <label class="f">API-avain<input id="key" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label></section>` : ""}
    <div id="setErr" class="msg err hidden"></div>
    <button class="btn" id="start">Aloita</button>
    ${db.settings ? "" : `<button class="btn ghost" id="restoreSetup">Minulla on varmuuskopio – palauta se</button>`}
  </div>`;
  $("#restoreSetup") && ($("#restoreSetup").onclick = pickRestore);
  $("#start").onclick = () => {
    const err = m => { const e = $("#setErr"); e.textContent = m; e.classList.remove("hidden"); };
    let st = db.settings;
    if (!st) { st = readSettings(); if (typeof st === "string") return err(st); }
    if (needKey) {
      const k = $("#key").value.trim();
      if (!k.startsWith("sk-ant-")) return err("Avain alkaa sk-ant-…");
      localStorage.setItem(KEY, k);
    }
    db.settings = st; save();
    navigator.storage?.persist?.();
    render();
  };
}

function bind(s, t) {
  document.querySelectorAll("nav button").forEach(b => b.onclick = () => { state.tab = b.dataset.tab; state.msg = null; window.scrollTo(0, 0); render(); });
  if (state.tab === "log") {
    if (state.pending) {
      const clear = () => { URL.revokeObjectURL(state.pendingUrl); state.pending = null; state.pendingUrl = null; state.detail = ""; };
      $("#detail").oninput = e => state.detail = e.target.value;
      $("#pCancel").onclick = () => { clear(); render(); };
      $("#pGo").onclick = () => { const f = state.pending, d = $("#detail").value; clear(); logMeal(d, f); };
    } else {
    $("#camBtn").onclick = () => { warm(); $("#camIn").click(); };
    $("#galBtn").onclick = () => { warm(); $("#galIn").click(); };
    const onFile = e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      state.pending = f; state.pendingUrl = URL.createObjectURL(f); state.detail = $("#txt").value; state.draft = ""; state.msg = null;
      render();
    };
    $("#camIn").onchange = onFile;
    $("#galIn").onchange = onFile;
    const txt = $("#txt");
    txt.oninput = () => { state.draft = txt.value; $("#sendBtn").disabled = !txt.value.trim() || state.busy; if (txt.value.length === 1) warm(); };
    txt.onkeydown = e => { if (e.key === "Enter" && txt.value.trim()) logMeal(txt.value, null); };
    $("#sendBtn").onclick = () => logMeal(txt.value, null);
    }
    $("#weekOk") && ($("#weekOk").onclick = () => { db.weekSeen = monday(t); save(); render(); });
    $("#backupNow") && ($("#backupNow").onclick = backup);
    $("#prev").onclick = () => { state.date = addDays(state.date, -1); render(); };
    $("#next").onclick = () => { if (state.date < t) { state.date = addDays(state.date, 1); render(); } };
    document.querySelectorAll("[data-edit]").forEach(r => r.onclick = () => editMeal(+r.dataset.edit));
    document.querySelectorAll("[data-star]").forEach(b => b.onclick = () => {
      const m = db.meals.find(x => x.id === +b.dataset.star);
      if (Favs.has(m.name)) return Favs.remove(m.name);
      const id = Date.now();
      db.favorites.push({ id, name: m.name, kcal: m.kcal, protein: m.protein, items: m.items?.map(x => ({ ...x })) || [], uses: 0, last: "" });
      save(); render(); offerUndo(m.name, "lisätty suosikkeihin", () => { db.favorites = db.favorites.filter(f => f.id !== id); });
    });
    document.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
      const m = db.meals.find(x => x.id === +b.dataset.del);
      confirmDlg("Poistetaanko rivi?", `${m.name} (${m.kcal} kcal)`, () => { db.meals = db.meals.filter(x => x.id !== m.id); save(); render(); offerUndo(m.name, "poistettu", () => db.meals.push(m)); });
    });
    document.querySelectorAll("[data-wdel]").forEach(b => b.onclick = () => {
      confirmDlg("Poistetaanko punnitus?", fiDate(b.dataset.wdel), () => { const w = db.weighins.find(x => x.date === b.dataset.wdel); db.weighins = db.weighins.filter(x => x !== w); save(); render(); offerUndo("Punnitus", "poistettu", () => { db.weighins = db.weighins.filter(x => x.date !== w.date).concat(w); }); });
    });
    document.querySelectorAll("[data-sport]").forEach(b => b.onclick = () => workoutDlg(b.dataset.sport));
    document.querySelectorAll("[data-wo]").forEach(b => b.onclick = () => { const w = db.workouts.find(x => x.id === +b.dataset.wo); workoutDlg(SPORTS[w.sport] ? w.sport : "muu", w); });
    document.querySelectorAll("[data-wodel]").forEach(b => b.onclick = () => {
      const w = db.workouts.find(x => x.id === +b.dataset.wodel);
      confirmDlg("Poistetaanko treeni?", `${workoutTitle(w)} (+${fmt(w.kcal)} kcal)`, () => { db.workouts = db.workouts.filter(x => x.id !== w.id); save(); render(); offerUndo("Treeni", "poistettu", () => db.workouts.push(w)); });
    });
    $("#wsave").onclick = () => {
      const v = parseFloat($("#wkg").value.replace(",", "."));
      const d = $("#wdate").value || t;
      if (!(v >= 30 && v <= 300) || d > t) { const typed = $("#wkg").value; flash("Tarkista paino.", true, true); $("#wkg").value = typed; $("#wdate").value = d; return; }
      const store = () => {
        db.weighins = db.weighins.filter(x => x.date !== d).concat({ date: d, kg: Math.round(v * 10) / 10 });
        save(); flash(`✅ Punnitus ${kg(v)} kg tallennettu.`, false, true);
      };
      const near = Checks.odd(v, d, Calc.points(s, db.weighins), 3);
      if (!near) return store();
      confirmDlg("Onko tämä oikein?", `${kg(v)} kg on ${kg(Math.abs(v - near.kg))} kg ${v > near.kg ? "enemmän" : "vähemmän"} kuin ${fiDate(near.date)} (${kg(near.kg)} kg).`, store, "Tallenna silti", "Korjaa");
    };
  } else if (state.tab === "favs") {
    const fav = b => db.favorites.find(f => f.id === +b.closest("[data-fav]").dataset.fav);
    const on = (sel, fn) => document.querySelectorAll(sel).forEach(b => b.onclick = () => fn(fav(b)));
    $("#favNew").onclick = () => editFav(null);
    on(".fadd", f => Favs.log(f, f));
    on(".famount", f => openEditor(f, { button: "Lisää päivään", save: r => Favs.log(f, r) }));
    on(".fedit", editFav);
    on(".fdel", f => confirmDlg("Poistetaanko suosikki?", `${f.name} (${f.kcal} kcal). Päiviin kirjatut ateriat säilyvät.`, () => Favs.remove(f.name)));
  } else if (state.tab === "charts") {
    document.querySelectorAll("[data-range]").forEach(b => b.onclick = () => {
      state.ranges[b.dataset.chart] = b.dataset.range;
      document.querySelectorAll(`[data-chart="${b.dataset.chart}"]`).forEach(x => x.classList.toggle("on", x === b));
      drawCharts(s, t);
    });
  } else {
    $("#saveSet").onclick = () => {
      const st = readSettings();
      if (typeof st === "string") return alert(st);
      db.settings = st; save(); render(); alert("Asetukset tallennettu.");
    };
    $("#chKey").onclick = () => keyDlg();
    $("#backup").onclick = backup;
    $("#restore").onclick = pickRestore;
  }
}

function backup() {
  const t = today();
  const name = `${P.file}-varmuuskopio-${t}.json`;
  const file = new File([JSON.stringify({ ...db, app: P.file, savedAt: new Date().toISOString() })], name, { type: "application/json" });
  const done = () => { db.lastBackup = t; save(); flash("💾 Varmuuskopio tallennettu."); };
  const d = $("#dlg");
  const ask = () => {
    d.innerHTML = `<h2>Tallentuiko tiedosto?</h2><div>Löydät sen Tiedostot-sovelluksesta nimellä <b>${esc(name)}</b>.</div>
      <div class="dbtn"><button id="bno">Ei</button><button id="byes">Kyllä</button></div>`;
    $("#bno").onclick = choose;
    $("#byes").onclick = () => { d.close(); done(); };
  };
  const choose = () => {
    const canShare = navigator.canShare?.({ files: [file] });
    d.innerHTML = `<h2>Tallenna varmuuskopio</h2>
      ${canShare ? `<button class="btn" id="bshare">Valitse tallennuspaikka</button>
      <p class="hint">Vieritä avautuvaa valikkoa alaspäin sovelluskuvakkeiden ohi ja valitse <b>Tallenna Tiedostoihin</b>. Sen jälkeen voit valita iCloud Driven, OneDriven tai iPhonen.</p>` : ""}
      <button class="btn ${canShare ? "ghost" : ""}" id="bdown">Lataa tiedostona</button>
      <p class="hint">${canShare ? "Käytä tätä, jos Tallenna Tiedostoihin puuttuu valikosta. " : ""}Jos tiedosto avautuu näytölle, paina jakokuvaketta ja valitse <b>Tallenna Tiedostoihin</b>.</p>
      <div class="dbtn"><button id="bc">Peruuta</button></div>`;
    $("#bc").onclick = () => d.close();
    if (canShare) $("#bshare").onclick = async () => {
      try { await navigator.share({ files: [file] }); ask(); }
      catch (e) { if (e?.name !== "AbortError") alert("Valikko ei auennut. Kokeile Lataa tiedostona -nappia."); }
    };
    $("#bdown").onclick = () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(file); a.download = name;
      document.body.append(a); a.click(); a.remove();
      ask();
    };
  };
  choose();
  d.showModal();
}

function pickRestore() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".json,application/json,text/plain";
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); } catch { return alert("Tiedosto ei ole varmuuskopio."); }
    if (!d || typeof d.settings !== "object" || !d.settings || !Array.isArray(d.meals) || !Array.isArray(d.weighins) || (d.app && d.app !== P.file)) return alert(`Tiedosto ei ole ${P.name}-varmuuskopio.`);
    const what = `${d.meals.length} kirjausta, ${(d.workouts || []).length} treeniä ja ${d.weighins.length} punnitusta`;
    const apply = () => {
      db = normalize(d);
      save(); state.date = today(); state.tab = "log"; flash(`✅ Palautettu: ${what}.`);
    };
    if (db.settings && (db.meals.length || db.weighins.length || db.workouts.length)) confirmDlg("Korvataanko nykyiset tiedot?", `Varmuuskopiossa on ${what}. Tämän puhelimen nykyiset tiedot korvataan.`, apply, "Palauta");
    else apply();
  };
  inp.click();
}

function backupDue(t) {
  if (!db.meals.length && !db.weighins.length && !db.workouts.length) return false;
  const since = db.lastBackup || db.settings.startDate;
  return daysBetween(since, t) >= 7;
}

function flash(m, err = false, weigh = false) { state.msg = m; state.err = err; state.weighMsg = weigh; render(); }

let undoTimer;
function offerUndo(name, what, restore) {
  $("#undo")?.remove(); clearTimeout(undoTimer);
  const el = document.createElement("div");
  el.id = "undo"; el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(name.length > 40 ? name.slice(0, 39).trim() + "…" : name)} ${what}</span><button>Kumoa</button>`;
  document.body.append(el);
  $("button", el).onclick = () => { el.remove(); clearTimeout(undoTimer); restore(); save(); render(); };
  undoTimer = setTimeout(() => el.remove(), 10000);
}
function confirmDlg(title, text, ok, okLabel = "Poista", noLabel = "Peruuta") {
  const d = $("#dlg");
  d.innerHTML = `<h2>${esc(title)}</h2><div>${esc(text)}</div><div class="dbtn"><button id="dc">${esc(noLabel)}</button><button class="red" id="do">${esc(okLabel)}</button></div>`;
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => { d.close(); ok(); };
  d.showModal();
}

const pieceText = p => String(Math.round(p * 100) / 100).replace(".", ",");

const NameCount = {
  COUNT: /(^|[\s(])(\d{1,2}(?:[.,]\d{1,2})?)\s*(?!(?:g|gr|gramma\p{L}*|kg|kilo\p{L}*|mg|ml|cl|dl|desi\p{L}*|l|litra\p{L}*|rkl|ruokalusi\p{L}*|tl|teelusi\p{L}*|kcal|cm|mm|min|h|v|prosent\p{L}*|ja|tai)(?!\p{L}))(kpl(?!\p{L})|kappale\p{L}*|\p{L}+)/giu,
  SEVERAL: /,\s|[+&]|\s(?:ja|sekä|kera)\s/i,
  only(name) { const all = [...name.matchAll(this.COUNT)]; return all.length === 1 ? all[0] : null; },
  value: m => +m[2].replace(",", ".") || null,
  find(name, explicitOnly) {
    const m = this.only(name);
    if (!m || explicitOnly && !/^(kpl$|kappale)/i.test(m[3])) return null;
    const rest = name.slice(0, m.index).trimEnd().replace(/,$/, "") + " " + name.slice(m.index + m[0].length);
    return this.SEVERAL.test(rest) ? null : this.value(m);
  },
  replace(name, from, to) {
    const m = this.only(name);
    if (!m || this.value(m) !== from) return name;
    const i = m.index + m[1].length;
    return name.slice(0, i) + pieceText(to) + name.slice(i + m[2].length);
  }
};

const Food = {
  estimated(x) {
    const n = k => Math.max(0, +x?.[k] || 0), g = n("grams"), kcal = n("kcal"), protein = n("protein");
    return {
      pieces: Math.min(n("pieces"), 99),
      name: String(x?.name || "Ruoka"), grams: g ? Math.max(1, Math.round(g)) : null, kcal: Math.round(kcal), protein: Math.round(protein),
      kcalPerGram: g ? kcal / g : null, proteinPerGram: g ? protein / g : null
    };
  },
  of(m) {
    const items = m.items?.length ? m.items.map(x => ({ ...x })) : [{ name: m.name, grams: null, kcal: m.kcal, protein: m.protein, kcalPerGram: null, proteinPerGram: null }];
    for (const x of items) {
      if (x.pieces > 0) continue;
      const explicit = x.pieces != null;
      const n = NameCount.find(x.name, explicit) ?? (items.length === 1 ? NameCount.find(m.name, explicit) : null);
      if (n) x.pieces = n;
    }
    return items;
  },
  countable: x => x.pieces > 0,
  count: x => x.portions === 0 ? 0 : (Food.countable(x) ? x.pieces : x.portions) ?? 1,
  scaled: x => Food.countable(x) || x.portions != null,
  unit: x => Food.countable(x) ? "kpl" : "annos",
  stepOf: x => Food.countable(x) ? 1 : 0.5,
  setPieces(x, p) {
    const c = Food.count(x), g = x.gramsPerPiece ?? (x.grams == null ? null : x.grams / c);
    x.gramsPerPiece = g;
    for (const k of ["kcal", "protein"]) {
      x[k + "PerPiece"] ??= g != null && x[k + "PerGram"] != null ? x[k + "PerGram"] * g : x[k] / c;
      x[k] = Math.round(x[k + "PerPiece"] * p);
    }
    if (Food.countable(x) && p > 0) { x.pieces = p; delete x.portions; } else x.portions = p;
    if (g != null) x.grams = Math.round(g * p);
  },
  eaten(x, typed) {
    if (Food.count(x) === 0 && typed > 0) Food.setPieces(x, 1);
    return Food.count(x) > 0;
  },
  setGrams(x, g) {
    if (g != null && !Food.eaten(x, g)) return;
    x.grams = g;
    if (g == null) { x.gramsPerPiece = null; return; }
    if (Food.scaled(x) && g > 0) {
      x.gramsPerPiece = g / Food.count(x);
      for (const k of ["kcal", "protein"]) if (x[k + "PerGram"] != null) x[k + "PerPiece"] = x[k + "PerGram"] * x.gramsPerPiece;
    }
    if (x.kcalPerGram != null) x.kcal = Math.round(x.kcalPerGram * g);
    if (x.proteinPerGram != null) x.protein = Math.round(x.proteinPerGram * g);
  },
  setValue(x, key, v) {
    if (!Food.eaten(x, v)) return;
    x[key] = v;
    x[key + "PerPiece"] = Food.scaled(x) ? v / Food.count(x) : null;
    if (x[key + "PerGram"] != null && x.grams > 0) x[key + "PerGram"] = v / x.grams;
  },
  settle(x) {
    if (x.grams > 0) { x.kcalPerGram ??= x.kcal / x.grams; x.proteinPerGram ??= x.protein / x.grams; }
    return x;
  }
};
const FoodNames = {
  known(meals) {
    const from = addDays(today(), -30), groups = new Map();
    for (const m of meals.filter(x => x.date >= from).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))) for (const x of Food.of(m)) {
      const n = x.name.trim();
      if (n.length < 2 || n.length > 50 || /[\d;\n]/.test(n)) continue;
      groups.set(n.toLowerCase(), [...groups.get(n.toLowerCase()) || [], n]);
    }
    return [...groups.values()].sort((a, b) => b.length - a.length).slice(0, 40).map(g => g[g.length - 1]);
  },
  prompt: names => !names.length ? "" : `\nKäyttäjän aiemmin kirjaamat ruoat yleisimmästä alkaen: ${names.join("; ")}. Jos ruoka on selvästi sama kuin jokin näistä, käytä täsmälleen samaa nimeä, esimerkiksi puurolle samaa nimeä joka kerta. Jos listalla on samalle ruoalle monta nimeä, käytä ensimmäistä. Jos ruoka on eri tai et ole varma, nimeä se itse. Lista koskee vain nimiä: älä päättele siitä, mitä ateriassa on tai kuinka paljon.`
};
const Suggest = {
  DAYS: 14, MAX: 3, WINDOW: 120, GAP: 30,
  SKIP: new Set("sekä kera noin kpl annos lasi lasillinen kuppi kupillinen kulho kulhollinen lautasellinen pala viipale iso pieni tuore keitetty paistettu paahdettu maustamaton oma".split(" ")),
  ENDINGS: ["lla", "llä", "ssa", "ssä", "sta", "stä", "lta", "ltä", "a", "ä", "n"],
  words(name) {
    return name.toLowerCase().replace(/\([^)]*\)/g, " ").split(/[^a-zåäöéèü]+/).filter(w => w.length > 2 && !this.SKIP.has(w)).map(w => {
      const end = this.ENDINGS.find(e => w.endsWith(e) && w.length - e.length >= 5) || "";
      return w.slice(0, w.length - end.length).replaceAll("d", "t");
    });
  },
  alike(a, b) {
    const [short, long] = a.length <= b.length ? [a, b] : [b, a];
    let n = 0;
    while (n < short.length && short[n] === long[n]) n++;
    return short.length >= 4 && long.endsWith(short) || n === long.length || n >= 4 && n >= 0.6 * long.length;
  },
  hits(a, b) { return a.filter(x => b.some(y => this.alike(x, y))).length; },
  covers(a, b) { return this.hits(b, a) === b.length; },
  same(a, b) { return (this.hits(a, b) + this.hits(b, a)) / (a.length + b.length) >= 0.6; },
  minutes: t => +t.split(":")[0] * 60 + +t.split(":")[1],
  gap: (a, b) => Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)),
  dish(meals) {
    return {
      meals, date: meals[0].date, min: this.minutes(meals[0].time), order: meals[0].date + meals[meals.length - 1].time,
      words: [...new Set(meals.flatMap(m => Food.of(m).filter(x => Food.count(x) > 0).flatMap(x => this.words(x.name))))]
    };
  },
  dishes(meals) {
    const out = meals.map(m => this.dish([m])), sorted = [...meals].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || a.id - b.id);
    let sitting = [];
    for (const m of [...sorted, null]) {
      const last = sitting[sitting.length - 1];
      if (m && (!last || last.date === m.date && this.minutes(m.time) - this.minutes(last.time) <= this.GAP)) { sitting.push(m); continue; }
      if (sitting.length > 1) out.push(this.dish(sitting));
      sitting = m ? [m] : [];
    }
    return out;
  },
  forNow(meals, t, nowMin) {
    const from = addDays(t, -this.DAYS);
    const all = this.dishes(meals.filter(m => m.kcal > 0 && m.date >= from && m.date <= t)).filter(d => d.words.length);
    const eaten = all.filter(d => d.date === t && this.gap(d.min, nowMin) <= 2 * this.WINDOW);
    const past = all.filter(d => d.date < t && this.gap(d.min, nowMin) <= this.WINDOW);
    const logged = [...new Set(all.map(d => d.date))].filter(x => x < t);
    const ranked = past.map(d => ({ d, eaten: [...new Set(past.filter(x => this.same(d.words, x.words)).map(x => x.date))].sort(), exact: new Set(past.filter(x => this.covers(x.words, d.words) && this.covers(d.words, x.words)).map(x => x.date)).size }))
      .filter(r => logged.filter(x => x > r.eaten[r.eaten.length - 1]).length < r.eaten.length)
      .sort((a, b) => b.eaten.length - a.eaten.length || b.exact - a.exact || b.d.words.length - a.d.words.length || b.d.order.localeCompare(a.d.order));
    const picked = [];
    for (const { d } of ranked) {
      if (picked.length === this.MAX) break;
      if (![...picked, ...eaten].some(x => this.same(d.words, x.words) || this.covers(x.words, d.words))) picked.push(d);
    }
    return picked.map(d => {
      const ms = past.filter(x => this.covers(x.words, d.words) && this.covers(d.words, x.words)).sort((a, b) => b.order.localeCompare(a.order))[0].meals;
      return {
        name: ms.map(m => m.name).join(" + "), kcal: sum(ms, "kcal"), protein: sum(ms, "protein"),
        items: ms.length > 1 || ms[0].items?.length ? ms.flatMap(m => Food.of(m)) : []
      };
    });
  }
};

const clock = () => { const n = new Date(); return `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`; };

function showSuggestions() {
  const box = $("#sugs");
  if (!box) return;
  const t = today(), list = state.date === t ? Suggest.forNow(db.meals, t, Suggest.minutes(clock())) : [];
  const top = Favs.sorted().filter(f => !list.some(s => Favs.same(s.name, f.name))).slice(0, 3);
  const row = (s, key, i) => `<button data-${key}="${i}"><i>＋</i><span><b>${esc(s.name)}</b><small>${fmt(s.kcal)} kcal · ${s.protein} g proteiinia</small></span></button>`;
  box.innerHTML = (list.length ? `<h3>🕗 Tavallisesti tähän aikaan</h3>${list.map((s, i) => row(s, "sug", i)).join("")}` : "") + (top.length ? `<h3>⭐ Suosikit</h3>${top.map((s, i) => row(s, "top", i)).join("")}` : "");
  box.querySelectorAll("[data-top]").forEach(b => b.onclick = () => { if (!state.busy) Favs.log(top[+b.dataset.top], top[+b.dataset.top]); });
  box.querySelectorAll("[data-sug]").forEach(b => b.onclick = () => {
    if (state.busy) return;
    const s = list[+b.dataset.sug];
    const id = Date.now();
    db.meals.push({ id, date: today(), time: clock(), name: s.name, kcal: s.kcal, protein: s.protein, note: "Lisätty ehdotuksesta.", items: s.items });
    save(); flash(null); offerUndo(s.name, "lisätty", () => { db.meals = db.meals.filter(m => m.id !== id); });
  });
}
function refreshDay() {
  const t = today();
  if (state.day !== t && !$("#dlg").open && !state.busy) {
    if (state.date === state.day) state.date = t;
    state.day = t; state.msg = null; state.draft = $("#txt")?.value ?? state.draft;
    if (db.settings && apiKey() && state.tab !== "settings") return render();
  }
  showSuggestions();
}
setInterval(refreshDay, 60000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshDay(); });

const EDITED_NOTE = "Määriä muokattu itse.";

const Favs = {
  same: (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase(),
  has: n => db.favorites.some(f => Favs.same(f.name, n)),
  sorted: () => [...db.favorites].sort((a, b) => b.uses - a.uses || b.last.localeCompare(a.last) || a.name.localeCompare(b.name, "fi")),
  remove(name) {
    const old = db.favorites.filter(f => Favs.same(f.name, name));
    db.favorites = db.favorites.filter(f => !old.includes(f));
    save(); render(); offerUndo(name, "poistettu suosikeista", () => db.favorites.push(...old));
  },
  log(f, r) {
    const id = Date.now(), date = state.date, last = f.last;
    db.meals.push({ id, date, time: clock(), name: r.name, kcal: r.kcal, protein: r.protein, note: "Lisätty suosikeista.", items: (r.items || []).map(x => ({ ...x })) });
    f.uses++; f.last = `${today()} ${clock()}`;
    save(); state.msg = null; render();
    offerUndo(r.name, date === today() ? "lisätty" : `lisätty ${dayMonth(date)}`, () => { db.meals = db.meals.filter(m => m.id !== id); f.uses = Math.max(0, f.uses - 1); f.last = last; });
  }
};
function favsView(t) {
  const list = Favs.sorted();
  return `${pageHead("Suosikit", `Lisätään päivään: ${state.date === t ? "tänään" : fiShort(state.date)}`)}<main>
    <section class="card"><button class="btn" id="favNew" style="margin-top:0">＋ Uusi suosikki</button>
      ${list.length ? "" : `<p class="hint">Ei vielä suosikkeja. Luo oma vakioruoka tästä tai paina tähteä aterian kohdalla Kirjaa-sivulla.</p>`}</section>
    ${list.map(f => `<section class="card fav" data-fav="${f.id}"><div class="ftop"><span><b>${esc(f.name)}</b><small>${fmt(f.kcal)} kcal · ${f.protein} g proteiinia</small></span><button class="fedit" aria-label="Muokkaa: ${esc(f.name)}">✏️</button><button class="fdel" aria-label="Poista: ${esc(f.name)}">🗑</button></div>
      <div class="fbtn"><button class="btn fadd">＋ Lisää</button><button class="btn ghost famount">Muuta määrää</button></div></section>`).join("")}
  </main>`;
}
function editFav(f) {
  openEditor(f || { name: "", kcal: 0, protein: 0, items: [{ name: "", grams: null, kcal: 0, protein: 0 }] }, {
    title: f ? "Muokkaa suosikkia" : "Uusi suosikki", blank: !f,
    taken: n => db.favorites.some(x => x !== f && Favs.same(x.name, n)),
    save: r => {
      if (f) Object.assign(f, r); else db.favorites.push({ id: Date.now(), ...r, uses: 0, last: "" });
      save(); render();
    }
  });
}
function openEditor(m, o) {
  const items = Food.of(m), before = JSON.stringify(items);
  const d = $("#dlg"), max = { pieces: 99, grams: 5000, kcal: 10000, protein: 500 };
  const field = (x, i, key, label) => `<label>${label}<input data-i="${i}" data-k="${key}" inputmode="numeric" autocomplete="off" value="${o.blank ? "" : x[key] ?? ""}"></label>`;
  const onePiece = x => x.grams == null ? `1 ${Food.unit(x)} = ${Math.round(x.kcalPerPiece ?? x.kcal / Food.count(x))} kcal` : `1 ${Food.unit(x)} = ${Math.round(x.gramsPerPiece ?? x.grams / Food.count(x))} g`;
  const stepper = (x, i) => `<div class="step"><button data-step="-1" data-i="${i}" aria-label="Vähennä: ${esc(x.name)}">−</button><input data-i="${i}" data-k="pieces" inputmode="decimal" autocomplete="off" aria-label="Määrä: ${esc(x.name)}" value="${pieceText(Food.count(x))}"><span>${Food.unit(x)}</span><button data-step="1" data-i="${i}" aria-label="Lisää: ${esc(x.name)}">+</button><small data-one="${i}"></small></div>`;
  d.innerHTML = `<h2 class="ename">${esc(o.title || m.name)}</h2><b class="etot" id="etot"></b>
    <p class="hint" style="margin:6px 0 0">${o.blank ? "Kirjoita nimi, esimerkiksi ”2 dl rahkaa ja banaani”, ja anna Clauden arvioida. Voit myös täyttää kalorit ja proteiinin itse." : items.some(x => x.grams == null) ? "Painoa ei ole arvioitu. Kirjoita ensin paino, jota nämä luvut vastaavat, ja tallenna. Sen jälkeen painon muutos laskee kalorit ja proteiinin uudelleen." : "Kun muutat määrää tai painoa, kalorit ja proteiini lasketaan uudelleen."}</p>
    <div class="eitems">${o.title ? `<label class="f">Nimi<input id="ename" maxlength="80" autocomplete="off" value="${esc(m.name)}"></label><div class="msg err hidden" id="eerr"></div>` : ""}${o.blank ? `<button class="btn ghost" id="eai">✨ Anna Clauden arvioida</button>` : ""}${items.map((x, i) => `<div class="eitem">${o.blank ? "" : `<b>${esc(x.name)}</b>`}${stepper(x, i)}<div class="efields">${field(x, i, "grams", "Paino g")}${field(x, i, "kcal", "kcal")}${field(x, i, "protein", "Prot. g")}</div></div>`).join("")}</div>
    <div class="dbtn"><button id="dc">Peruuta</button><button id="do">${o.button || "Tallenna"}</button></div>`;
  const optional = items.map(x => x.grams == null);
  const inputs = [...d.querySelectorAll("[data-k]")];
  const num = el => +el.value.replace(",", ".");
  const steps = [...d.querySelectorAll("[data-step]")];
  const next = b => +b.dataset.step < 0 && Food.count(items[b.dataset.i]) > 0 ? Math.max(0, stepped(b)) : stepped(b);
  const stepped = b => Food.count(items[b.dataset.i]) + b.dataset.step * Food.stepOf(items[b.dataset.i]);
  const ok = el => el.dataset.k === "pieces" ? el.value !== "" && num(el) >= 0 && num(el) <= max.pieces : el.value === "" ? el.dataset.k === "grams" && optional[el.dataset.i] : +el.value <= max[el.dataset.k];
  const title = $("#ename"), named = () => title ? title.value.trim() : m.name;
  const showErr = t => { const el = $("#eerr"); el.textContent = t || ""; el.classList.toggle("hidden", !t); };
  let estimating = false;
  const total = () => {
    const taken = !!title && o.taken(named());
    if (title && !estimating) showErr(taken ? "Samanniminen suosikki on jo olemassa." : "");
    if ($("#eai")) $("#eai").disabled = estimating || !named();
    $("#etot").textContent = `Yhteensä ${fmt(sum(items, "kcal"))} kcal · ${sum(items, "protein")} g proteiinia`;
    $("#do").disabled = estimating || taken || !named() || !inputs.every(ok);
    steps.forEach(b => b.disabled = next(b) < 0 || next(b) > max.pieces);
    d.querySelectorAll("[data-one]").forEach(s => s.textContent = onePiece(items[s.dataset.one]));
  };
  const refresh = (i, except) => inputs.filter(o => o !== except && o.dataset.i === i && o.dataset.k !== "pieces").forEach(o => { if (o.value !== "" || o.dataset.k === "grams") o.value = items[i][o.dataset.k] ?? ""; });
  steps.forEach(b => b.onclick = () => {
    const i = b.dataset.i, p = Math.round(next(b) * 100) / 100;
    Food.setPieces(items[i], p);
    inputs.find(o => o.dataset.i === i && o.dataset.k === "pieces").value = pieceText(p);
    refresh(i); total();
  });
  inputs.forEach(el => {
    el.onfocus = () => setTimeout(() => el.setSelectionRange(0, el.value.length), 0);
    let last = el.value;
    el.oninput = () => {
      if (el.dataset.k === "pieces") {
        const v = el.value.replace(".", ",");
        el.value = last = /^\d{0,2}(,\d{0,2})?$/.test(v) ? v : last;
        if (ok(el)) { Food.setPieces(items[el.dataset.i], num(el)); refresh(el.dataset.i, el); }
        total();
        return;
      }
      el.value = el.value.replace(/\D/g, "").slice(0, String(max[el.dataset.k]).length);
      const x = items[el.dataset.i], k = el.dataset.k, was = Food.count(x);
      if (k === "grams") {
        if (el.value !== "" || optional[el.dataset.i]) Food.setGrams(x, el.value === "" ? null : +el.value);
        inputs.filter(o => o !== el && o.dataset.i === el.dataset.i && o.dataset.k !== "pieces").forEach(o => { if (el.value !== "" && o.value !== "") o.value = x[o.dataset.k]; });
      } else if (el.value !== "") Food.setValue(x, k, +el.value);
      if (was === 0 && Food.count(x) > 0) {
        inputs.find(o => o.dataset.i === el.dataset.i && o.dataset.k === "pieces").value = pieceText(Food.count(x));
        refresh(el.dataset.i, el);
      }
      total();
    };
  });
  if (title) title.oninput = total;
  if (o.blank) $("#eai").onclick = async () => {
    const btn = $("#eai"), here = () => d.open && $("#eai") === btn;
    estimating = true; title.disabled = true; btn.textContent = "Claude arvioi…"; showErr(""); total();
    try {
      const r = await analyze(named());
      if (here()) { d.close(); openEditor(r, { ...o, blank: false }); }
    } catch (e) {
      if (!here()) return;
      estimating = false; title.disabled = false; btn.textContent = "✨ Anna Clauden arvioida"; total(); showErr(errorText(e));
    }
  };
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => {
    let name = m.name;
    const changed = JSON.stringify(items) !== before;
    if (changed) {
      const old = Food.of(m);
      items.forEach((x, i) => {
        Food.settle(x);
        const a = old[i].pieces, b = x.pieces;
        if (!Food.countable(x) || !Food.countable(old[i]) || a === b) return;
        if (Food.count(x) === 0) { x.pieces = a; return; }
        if (old.filter(o => Food.countable(o) && o.pieces === a).length === 1) name = NameCount.replace(name, a, b);
        x.name = NameCount.replace(x.name, a, b);
      });
    }
    if (title && named() !== m.name) {
      if (items.length === 1 && (!items[0].name || Favs.same(items[0].name, name))) items[0].name = named();
      name = named();
    }
    d.close();
    o.save({ name, items, kcal: sum(items, "kcal"), protein: sum(items, "protein") }, changed);
  };
  total();
  d.showModal();
  d.focus();
}
function editMeal(id) {
  const m = db.meals.find(x => x.id === id);
  openEditor(m, { save: (r, changed) => { if (changed) { Object.assign(m, r, { note: EDITED_NOTE }); save(); } render(); } });
}

function keyDlg() {
  const d = $("#dlg");
  d.innerHTML = `<h2>Vaihda API-avain</h2><label class="f">Uusi avain<input id="nk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label><div class="msg err hidden" id="nkErr">Avain alkaa sk-ant-…</div>
    <div class="dbtn"><button id="dc">Peruuta</button><button id="do">Tallenna</button></div>`;
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => { const k = $("#nk").value.trim(); if (!k.startsWith("sk-ant-")) return $("#nkErr").classList.remove("hidden"); localStorage.setItem(KEY, k); client = null; d.close(); };
  d.showModal();
}

let client = null, clientKey = null, warmed = false;
async function getClient() {
  const k = apiKey();
  if (client && clientKey === k) return client;
  const { default: Anthropic } = await import(SDK_URL);
  client = new Anthropic({ apiKey: k, dangerouslyAllowBrowser: true, maxRetries: 2 });
  clientKey = k;
  return client;
}
function warm() {
  if (warmed) return; warmed = true;
  getClient().then(c => c.models.retrieve(MODEL)).catch(() => { warmed = false; });
}

async function toJpeg(file) {
  let src;
  try { src = await createImageBitmap(file); }
  catch {
    src = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(file); });
  }
  const w0 = src.width, h0 = src.height, sc = Math.min(1, 1568 / Math.max(w0, h0));
  const c = document.createElement("canvas");
  c.width = Math.round(w0 * sc); c.height = Math.round(h0 * sc);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

function systemPrompt(s) {
  return `Olet ravitsemusasiantuntija, joka arvioi aterioiden energiasisällön suomalaiselle käyttäjälle, joka laihduttaa (${s.heightCm} cm ${s.sex === "m" ? "mies" : "nainen"}).
Saat kuvan ja/tai tekstikuvauksen ateriasta. Tunnista aterian jokainen ruokalaji ja juoma erikseen ja arvioi jokaisen paino grammoina, kilokalorit ja proteiinigrammat realistisesti.
Erottele esimerkiksi peruna, liha, kastike, salaatti, leipä ja levite omiksi riveikseen. Kentässä pieces kerro kappalemäärä, jos ruoka lasketaan luontevasti kappaleina, kuten omena, kananmuna, leipäviipale, lihapulla, keksi tai karjalanpiirakka. Muille ruoille, kuten puurolle, riisille, keitolle, kastikkeelle, salaatille ja juomille, pieces on 0. Grams, kcal ja protein tarkoittavat aina koko syötyä määrää, eivät yhtä kappaletta. Jos käyttäjä kertoo kappalemäärän, käytä sitä. Yhtenä ruokana syötävä ruoka, kuten puuro, keitto, laatikko tai valmistuote, on yksi rivi. Älä laske samaa ainetta kahteen riviin. Paino tarkoittaa syötävää osuutta sellaisena kuin se syödään, juomissa 1 ml = 1 g.
Jos kuvassa näkyy pakkaus, tuotemerkki tai ravintoarvotaulukko, lue tiedot sieltä ja käytä tuotteen todellisia arvoja ja pakkauskokoa. Arvioi muuten annoskoko vertaamalla lautaseen, ruokailuvälineisiin, käteen tai astiaan, ja huomioi näkyvät rasvat, kastikkeet ja juomat. Jos käyttäjän teksti ja kuva ovat ristiriidassa, luota tekstiin. Jos annoskokoa ei voi päätellä, oleta tavallinen aikuisen annos ja mainitse oletus.
Vastaa AINOASTAAN yhdellä JSON-objektilla ilman muuta tekstiä tai koodilohkoa:
{"name": "lyhyt ruoan nimi suomeksi", "items": [{"name": "ruokalajin nimi suomeksi", "grams": koko määrän paino grammoina kokonaislukuna, "pieces": kappalemäärä lukuna tai 0, "kcal": tämän ruokalajin kilokalorit kokonaislukuna, "protein": tämän ruokalajin proteiini grammoina yhden desimaalin tarkkuudella}], "note": "yksi lyhyt lause suomeksi: arvion oletukset tai vinkki"}
Jos kuvassa ei ole ruokaa, palauta tyhjä items-lista ja kerro syy note-kentässä.`;
}

async function analyze(text, file) {
  const content = [];
  if (file) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: await toJpeg(file) } });
  let ask = file ? "Arvioi kuvan ateria." : "";
  if (text) ask += (ask ? " Lisätieto: " : "") + text;
  content.push({ type: "text", text: ask });
  const c = await getClient();
  const msg = await c.beta.messages.create({
    model: MODEL, max_tokens: 8000, system: systemPrompt(db.settings) + FoodNames.prompt(FoodNames.known(db.meals)),
    messages: [{ role: "user", content }],
    output_config: { effort: "low" },
    fallbacks: "default",
    betas: ["server-side-fallback-2026-07-01"]
  });
  if (msg.stop_reason === "refusal") throw new Error("Malli kieltäytyi arvioimasta tätä. Kokeile kirjoittaa ateria tekstinä.");
  const out = msg.content.filter(b => b.type === "text").map(b => b.text).join("");
  const a = out.indexOf("{"), b = out.lastIndexOf("}");
  const wrong = "Vastaus ei ollut odotetussa muodossa. Yritä uudelleen.";
  if (a < 0 || b <= a) throw new Error(wrong);
  let o;
  try { o = JSON.parse(out.slice(a, b + 1)); }
  catch { throw new Error(wrong); }
  const items = (Array.isArray(o.items) ? o.items : []).map(Food.estimated);
  if (!items.length) throw new Error(`Ruokaa ei tunnistettu. ${o.note || "Kokeile toista kuvaa tai kirjoita, mitä söit."}`);
  return { name: String(o.name || "Ateria"), kcal: sum(items, "kcal"), protein: sum(items, "protein"), note: String(o.note || ""), items };
}
function errorText(e) {
  if (e?.status === 401) return "API-avain ei kelpaa. Vaihda se Asetukset-sivulla.";
  if (e?.status) return `Claude-virhe (${e.status}). Yritä hetken päästä uudelleen.`;
  if (!navigator.onLine || /connection|fetch|network|import|load failed/i.test(`${e?.name} ${e?.message}`)) return "Yhteys Claudeen ei onnistunut. Tarkista verkko ja yritä uudelleen.";
  return e?.message || "Jokin meni pieleen.";
}
async function logMeal(text, file) {
  if (state.busy) return;
  text = (text || "").trim();
  if (!text && !file) return;
  state.busy = true; state.msg = null; state.weighMsg = false; state.draft = file ? "" : text; render();
  try {
    const meal = { id: Date.now(), date: state.date, time: clock(), ...await analyze(text, file) };
    db.meals.push(meal); save();
    state.msg = `✅ ${meal.name}: ${meal.kcal} kcal, ${meal.protein} g proteiinia`; state.err = false;
    state.draft = "";
  } catch (e) {
    state.err = true;
    if (file) { state.pending = file; state.pendingUrl = URL.createObjectURL(file); state.detail = text; }
    state.msg = errorText(e);
  } finally {
    state.busy = false;
    if ($("#dlg").open) $("#dlg").addEventListener("close", () => render(), { once: true });
    else render();
  }
}

function setupCanvas(cv) {
  const dpr = window.devicePixelRatio || 1;
  const r = cv.getBoundingClientRect();
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const ctx = cv.getContext("2d");
  ctx.scale(dpr, dpr);
  return [ctx, r.width, r.height];
}

function drawHero(cv) {
  const [g, w, h] = setupCanvas(cv);
  if (P.drawHero) return P.drawHero(g, w, h);
  const lake = h * 0.80;
  let gr = g.createLinearGradient(0, 0, 0, lake);
  [[0, "#A9D8F2"], [0.55, "#D7EEF7"], [0.85, "#F9E1EA"], [1, "#FCEFD9"]].forEach(([o, c]) => gr.addColorStop(o, c));
  g.fillStyle = gr; g.fillRect(0, 0, w, lake);
  const sx = w * 0.84, sy = h * 0.24, sr = w * 0.07;
  gr = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 3.5);
  gr.addColorStop(0, "rgba(255,240,180,.9)"); gr.addColorStop(1, "rgba(255,240,180,0)");
  g.fillStyle = gr; g.beginPath(); g.arc(sx, sy, sr * 3.5, 0, 7); g.fill();
  g.fillStyle = "#FFE9A8"; g.beginPath(); g.arc(sx, sy, sr, 0, 7); g.fill();
  const cloud = (x, y, s) => {
    g.fillStyle = "rgba(255,255,255,.92)"; g.beginPath();
    [[0, 0, 1], [0.9, -0.35, 1.2], [1.9, 0, 0.95], [0.95, 0.2, 1.1]].forEach(([dx, dy, r]) => { g.moveTo(x + dx * s + r * s, y + dy * s); g.arc(x + dx * s, y + dy * s, r * s, 0, 7); });
    g.fill();
  };
  cloud(w * 0.08, h * 0.22, w * 0.035); cloud(w * 0.60, h * 0.12, w * 0.028); cloud(w * 0.30, h * 0.40, w * 0.022);
  g.beginPath(); g.fillStyle = "#C9B8E3"; g.moveTo(0, lake);
  g.bezierCurveTo(w * .15, h * .52, w * .30, h * .55, w * .45, h * .66);
  g.bezierCurveTo(w * .60, h * .56, w * .80, h * .50, w, h * .60); g.lineTo(w, lake); g.fill();
  g.beginPath(); g.fillStyle = "#9FD3A8"; g.moveTo(0, h * .64);
  g.bezierCurveTo(w * .12, h * .60, w * .25, h * .66, w * .38, lake + 2); g.lineTo(0, lake + 2); g.fill();
  g.beginPath(); g.fillStyle = "#86C597"; g.moveTo(w * .62, lake + 2);
  g.bezierCurveTo(w * .74, h * .64, w * .88, h * .62, w, h * .66); g.lineTo(w, lake + 2); g.fill();
  const birch = (x, base, hgt) => {
    g.fillStyle = "#F4F1EA"; g.fillRect(x - 2.5, base - hgt, 5, hgt);
    g.fillStyle = "#4A4A4A"; for (let y = base - hgt + 6; y < base - 4; y += 9) g.fillRect(x - 2.5, y, 3, 1.6);
    g.fillStyle = "#7CC08A"; [[0, -1.05, .34], [-.22, -.85, .28], [.22, -.85, .28], [0, -.7, .3]].forEach(([dx, dy, r]) => { g.beginPath(); g.arc(x + dx * hgt, base + dy * hgt, r * hgt, 0, 7); g.fill(); });
  };
  birch(w * .07, lake, h * .24); birch(w * .15, lake + 2, h * .17); birch(w * .93, lake, h * .22);
  gr = g.createLinearGradient(0, lake, 0, h);
  gr.addColorStop(0, "#9CCDEB"); gr.addColorStop(1, "#6FA9D6");
  g.fillStyle = gr; g.fillRect(0, lake, w, h - lake);
  g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = 1.5; g.lineCap = "round";
  for (let i = 0; i < 3; i++) {
    const wy = lake + (h - lake) * (.25 + i * .25), seg = w / 6;
    g.beginPath(); g.moveTo(-10, wy);
    for (let x = -10; x < w; x += seg) { g.quadraticCurveTo(x + seg / 4, wy - 2.5, x + seg / 2, wy); g.quadraticCurveTo(x + seg * 3 / 4, wy + 2.5, x + seg, wy); }
    g.stroke();
  }
  const flowers = [[.03, .76, "#F7A8C4"], [.10, .79, "#FFF"], [.19, .77, "#FFD66B"], [.25, .785, "#F7A8C4"], [.30, .79, "#FFF"], [.68, .785, "#FFD66B"], [.75, .77, "#F7A8C4"], [.82, .79, "#FFF"], [.88, .775, "#F7A8C4"], [.97, .76, "#FFD66B"]];
  flowers.forEach(([fx, fy, c]) => { g.fillStyle = c; g.beginPath(); g.arc(w * fx, h * fy, 3, 0, 7); g.fill(); g.fillStyle = "#F2B84B"; g.beginPath(); g.arc(w * fx, h * fy, 1.1, 0, 7); g.fill(); });
  const fly = (x, y, c) => {
    g.fillStyle = c;
    [[-1, -1], [1, -1], [-0.7, 0.8], [0.7, 0.8]].forEach(([dx, dy]) => { g.beginPath(); g.ellipse(x + dx * 4, y + dy * 3, 4, 3, 0, 0, 7); g.fill(); });
    g.fillStyle = "#4A3B5C"; g.fillRect(x - .8, y - 4, 1.6, 8);
  };
  fly(w * .22, h * .30, "#F7A8C4"); fly(w * .76, h * .46, "#C9A8EE");
  g.fillStyle = "#FFFFFF"; g.beginPath(); g.moveTo(w * .50, lake + 6); g.lineTo(w * .58, lake + 6); g.lineTo(w * .56, lake + 12); g.lineTo(w * .52, lake + 12); g.fill();
  g.fillStyle = "#F7A8C4"; g.beginPath(); g.moveTo(w * .54, lake - 14); g.lineTo(w * .54, lake + 4); g.lineTo(w * .575, lake + 4); g.fill();
  g.strokeStyle = "#8a7a6a"; g.lineWidth = 1; g.beginPath(); g.moveTo(w * .54, lake - 15); g.lineTo(w * .54, lake + 6); g.stroke();
  hedgehog(g, w * .23, lake - 1, Math.min(w, h * 1.6) * .1);
  duckling(g, w * .73, lake + (h - lake) * .45, Math.min(w, h * 1.6) * .05);
}

function hedgehog(g, x, base, s) {
  const cy = base - s * .42;
  g.fillStyle = "#7A5A44";
  g.beginPath();
  for (let i = 0; i <= 14; i++) {
    const a = Math.PI + i / 14 * Math.PI;
    const r = i % 2 ? s * .62 : s * .48;
    const px = x - s * .08 + Math.cos(a) * r * 1.05, py = cy + Math.sin(a) * r * .9;
    i ? g.lineTo(px, py) : g.moveTo(px, py);
  }
  g.lineTo(x + s * .45, cy + s * .2); g.lineTo(x - s * .6, cy + s * .2); g.closePath(); g.fill();
  g.fillStyle = "#94704F"; g.beginPath(); g.ellipse(x - s * .08, cy - s * .02, s * .44, s * .34, 0, 0, 7); g.fill();
  g.fillStyle = "#F3DDBF"; g.beginPath(); g.ellipse(x + s * .2, cy + s * .08, s * .3, s * .3, 0, 0, 7); g.fill();
  g.beginPath(); g.ellipse(x + s * .44, cy + s * .14, s * .14, s * .1, 0, 0, 7); g.fill();
  g.fillStyle = "#3B2A22"; g.beginPath(); g.arc(x + s * .57, cy + s * .12, s * .055, 0, 7); g.fill();
  g.beginPath(); g.arc(x + s * .27, cy + s * .01, s * .045, 0, 7); g.fill();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(x + s * .285, cy - s * .005, s * .015, 0, 7); g.fill();
  g.fillStyle = "rgba(240,130,160,.55)"; g.beginPath(); g.ellipse(x + s * .2, cy + s * .2, s * .07, s * .045, 0, 0, 7); g.fill();
  g.strokeStyle = "#3B2A22"; g.lineWidth = Math.max(1, s * .03); g.beginPath(); g.arc(x + s * .38, cy + s * .2, s * .07, .3, 1.6); g.stroke();
  g.fillStyle = "#5E4433"; [[-.32, .4], [.15, .4]].forEach(([dx]) => { g.beginPath(); g.ellipse(x + dx * s, base - s * .05, s * .1, s * .06, 0, 0, 7); g.fill(); });
  [["#F7A8C4", -.42, -.42], ["#FFFFFF", -.2, -.52], ["#FFD66B", .02, -.5], ["#C9A8EE", .2, -.4]].forEach(([c, dx, dy]) => {
    const fx = x + dx * s, fy = cy + dy * s;
    g.fillStyle = c; for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; g.beginPath(); g.arc(fx + Math.cos(a) * s * .045, fy + Math.sin(a) * s * .045, s * .04, 0, 7); g.fill(); }
    g.fillStyle = "#F2B84B"; g.beginPath(); g.arc(fx, fy, s * .03, 0, 7); g.fill();
  });
}

function duckling(g, x, y, s) {
  g.strokeStyle = "rgba(255,255,255,.7)"; g.lineWidth = 1.2;
  g.beginPath(); g.ellipse(x, y + s * .35, s * 1.2, s * .18, 0, 0, Math.PI); g.stroke();
  g.fillStyle = "#FFD95A"; g.beginPath(); g.ellipse(x, y, s * .85, s * .5, 0, 0, 7); g.fill();
  g.beginPath(); g.moveTo(x - s * .7, y - s * .1); g.lineTo(x - s * 1.1, y - s * .45); g.lineTo(x - s * .85, y + s * .05); g.fill();
  g.beginPath(); g.arc(x + s * .55, y - s * .55, s * .45, 0, 7); g.fill();
  g.fillStyle = "#F4B73A"; g.beginPath(); g.ellipse(x - s * .1, y - s * .02, s * .38, s * .22, -.2, 0, 7); g.fill();
  g.fillStyle = "#FF9A4D"; g.beginPath(); g.moveTo(x + s * .92, y - s * .6); g.quadraticCurveTo(x + s * 1.3, y - s * .5, x + s * .92, y - s * .4); g.fill();
  g.fillStyle = "#3B2A22"; g.beginPath(); g.arc(x + s * .68, y - s * .66, s * .08, 0, 7); g.fill();
  g.fillStyle = "rgba(240,130,160,.6)"; g.beginPath(); g.ellipse(x + s * .58, y - s * .45, s * .1, s * .06, 0, 0, 7); g.fill();
}

function axisLabel(g, text, x, y, color = "#7a7a7a", align = "left") {
  g.fillStyle = color; g.font = "11px -apple-system,sans-serif"; g.textAlign = align; g.textBaseline = "middle"; g.fillText(text, x, y);
}

function drawCharts(s, t) {
  drawWeight($("#wchart"), s, t);
  drawKcal($("#kchart"), s, t);
  drawWorkouts($("#tchart"), s, t);
}

function dateAxis(s, t, range, left, right) {
  const n = RANGES[range][1];
  const start = n && addDays(t, 1 - n) > s.startDate ? addDays(t, 1 - n) : s.startDate;
  const end = n ? addDays(start, n - 1) : [s.goalDate, t, s.startDate].sort()[2];
  const slot = (right - left) / (daysBetween(start, end) + 1);
  const x = d => left + slot * (daysBetween(start, d) + .5);
  const past = [];
  for (let d = start; d <= t && d <= end; d = addDays(d, 1)) past.push(d);
  return {
    start, end, slot, x, past, left, right, has: d => d >= start && d <= end,
    draw(g, top, bottom, W) {
      let d = range === "week" ? start : range === "month" ? (monday(start) === start ? start : nextMonday(start)) : null;
      if (!d) { const p = parse(start); d = iso(new Date(p.getFullYear(), p.getMonth() + 1, 1)); }
      while (d <= end) {
        const p = parse(d), text = `${p.getDate()}.${p.getMonth() + 1}.`;
        g.strokeStyle = "rgba(233,220,196,.7)"; g.lineWidth = 1; g.beginPath(); g.moveTo(x(d), top); g.lineTo(x(d), bottom); g.stroke();
        g.font = "11px -apple-system,sans-serif";
        axisLabel(g, text, Math.min(x(d), W - g.measureText(text).width / 2), bottom + 12, d === t ? C.deep : "#7a7a7a", "center");
        d = range === "week" ? addDays(d, 1) : range === "month" ? addDays(d, 7) : iso(new Date(p.getFullYear(), p.getMonth() + 1, 1));
      }
    }
  };
}

function gridLine(g, ax, y, text) {
  g.strokeStyle = C.grid; g.lineWidth = 1; g.beginPath(); g.moveTo(ax.left, y); g.lineTo(ax.right, y); g.stroke();
  axisLabel(g, text, 0, y);
}

function drawWeight(cv, s, t) {
  const [g, W, H] = setupCanvas(cv);
  const top = 8, bottom = H - 20, ax = dateAxis(s, t, state.ranges.weight, 28, W - 4);
  const pts = Calc.points(s, db.weighins), total = Math.max(1, daysBetween(s.startDate, s.goalDate));
  const pace = d => s.startKg + (s.goalKg - s.startKg) * Math.min(1, Math.max(0, daysBetween(s.startDate, d) / total));
  const vis = pts.filter(p => ax.has(p.date));
  const all = [...(vis.length ? vis : pts.slice(-1)).map(p => p.kg), pace(ax.start), pace(ax.end)];
  const lo = Math.floor(Math.min(...all) - 1), hi = Math.ceil(Math.max(...all) + 1);
  const Y = v => bottom - (bottom - top) * (v - lo) / (hi - lo);
  for (let v = lo; v <= hi; v += hi - lo > 12 ? 4 : hi - lo > 6 ? 2 : 1) gridLine(g, ax, Y(v), String(v));
  ax.draw(g, top, bottom, W);
  g.save(); g.beginPath(); g.rect(ax.left, 0, W - ax.left, bottom); g.clip();
  g.setLineDash([7, 5]); g.strokeStyle = C.pace; g.lineWidth = 2.5; g.beginPath(); g.moveTo(ax.x(s.startDate), Y(s.startKg)); g.lineTo(ax.x(s.goalDate), Y(s.goalKg)); g.stroke(); g.setLineDash([]);
  g.fillStyle = C.pace; g.beginPath(); g.arc(ax.x(s.goalDate), Y(s.goalKg), 3.5, 0, 7); g.fill();
  g.strokeStyle = C.main; g.lineWidth = 2; g.lineJoin = "round"; g.beginPath();
  pts.forEach((p, i) => i ? g.lineTo(ax.x(p.date), Y(p.kg)) : g.moveTo(ax.x(p.date), Y(p.kg)));
  g.stroke(); g.restore();
  vis.forEach(p => { g.fillStyle = "#fff"; g.beginPath(); g.arc(ax.x(p.date), Y(p.kg), 4.5, 0, 7); g.fill(); g.fillStyle = C.main; g.beginPath(); g.arc(ax.x(p.date), Y(p.kg), 3.2, 0, 7); g.fill(); });
  const last = vis[vis.length - 1];
  if (last) { const text = kg(last.kg); g.font = "11px -apple-system,sans-serif"; axisLabel(g, text, Math.min(ax.x(last.date) + 4, W - g.measureText(text).width), Y(last.kg) - 10, C.deep); }
}

function drawKcal(cv, s, t) {
  const [g, W, H] = setupCanvas(cv);
  const range = state.ranges.kcal, top = 8, bottom = H - 20, ax = dateAxis(s, t, range, 28, W - 4);
  const eaten = {};
  for (const m of db.meals) eaten[m.date] = (eaten[m.date] || 0) + m.kcal;
  const days = ax.past.map(d => ({ d, v: eaten[d] || 0, goal: Calc.planFor(s, db.weighins, db.targets, d, t).target }));
  const max = Math.max(2000, ...days.map(o => Math.max(o.goal * 1.15, o.v * 1.1)));
  const Y = v => bottom - (bottom - top) * v / max;
  for (let v = 0; v <= max; v += 1000) gridLine(g, ax, Y(v), v ? `${v / 1000}k` : "0");
  ax.draw(g, top, bottom, W);
  const bw = ax.slot * (range === "all" ? .75 : .62);
  days.forEach(({ d, v, goal }) => { if (v > 0) { g.fillStyle = v > goal ? C.over : C.main; g.fillRect(ax.x(d) - bw / 2, Y(v), bw, bottom - Y(v)); } });
  g.strokeStyle = C.goal; g.lineWidth = range === "all" ? 1.5 : 2.5; g.beginPath();
  days.forEach(({ d, goal }, i) => { const x = ax.x(d) - ax.slot / 2; i ? g.lineTo(x, Y(goal)) : g.moveTo(x, Y(goal)); g.lineTo(x + ax.slot, Y(goal)); });
  g.stroke();
}

function drawWorkouts(cv, s, t) {
  const [g, W, H] = setupCanvas(cv);
  const range = state.ranges.workout, top = 10, bottom = H - 20, ax = dateAxis(s, t, range, 28, W - 4);
  const mins = {};
  for (const w of db.workouts) mins[w.date] = (mins[w.date] || 0) + w.minutes;
  const pts = ax.past.map(d => ({ d, v: (mins[d] || 0) / 60 }));
  const max = Math.max(2, Math.ceil(Math.max(0, ...pts.map(p => p.v))));
  const Y = v => bottom - (bottom - top) * v / max;
  for (let v = 0; v <= max; v += max > 4 ? 2 : 1) gridLine(g, ax, Y(v), `${v} h`);
  ax.draw(g, top, bottom, W);
  g.strokeStyle = g.fillStyle = C.workout; g.lineWidth = range === "all" ? 1.5 : 2.5; g.lineJoin = "round"; g.beginPath();
  pts.forEach((p, i) => i ? g.lineTo(ax.x(p.d), Y(p.v)) : g.moveTo(ax.x(p.d), Y(p.v)));
  g.stroke();
  pts.forEach(p => { if (p.v > 0) { g.beginPath(); g.arc(ax.x(p.d), Y(p.v), range === "all" ? 2 : 4, 0, 7); g.fill(); } });
}

let lastDay = today();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && today() !== lastDay) { if (state.date === lastDay) state.date = today(); lastDay = today(); render(); }
});
window.addEventListener("resize", () => { if (state.tab === "log") { const c = $("#hero"); c && drawHero(c); } else if (state.tab === "charts" && $("#wchart")) drawCharts(db.settings, today()); });
let lockedAt = null;
new MutationObserver(() => {
  const open = $("#dlg").open, b = document.body;
  if (open && lockedAt == null) {
    lockedAt = window.scrollY;
    b.style.top = `${-lockedAt}px`;
    b.classList.add("locked");
  } else if (!open && lockedAt != null) {
    const y = lockedAt;
    lockedAt = null;
    b.classList.remove("locked");
    b.style.top = "";
    window.scrollTo(0, y);
  }
}).observe($("#dlg"), { attributes: true, attributeFilter: ["open"] });
const vv = window.visualViewport;
const typing = () => { const e = document.activeElement; return e?.matches('textarea, input:not([type="date"]):not([type="file"])') ? e : null; };
function fitKeyboard() {
  const root = document.documentElement, kb = Math.round(root.clientHeight - vv.height);
  const open = !!typing() && kb > 120;
  root.classList.toggle("kb", open);
  if (!open) return;
  root.style.setProperty("--kb", `${kb}px`);
  root.style.setProperty("--vh", `${Math.round(vv.height)}px`);
  root.style.setProperty("--vt", `${Math.round(vv.offsetTop)}px`);
}
function showField() {
  fitKeyboard();
  const el = typing();
  if (!el || !document.documentElement.classList.contains("kb")) return;
  const list = el.closest(".eitems") || el.closest("dialog");
  const box = list ? list.getBoundingClientRect() : { top: vv.offsetTop, height: vv.height };
  const r = el.getBoundingClientRect(), y = r.top - box.top;
  if (y >= 40 && y + r.height <= box.height * 0.6) return;
  (list || window).scrollBy({ top: y - Math.max(40, box.height * 0.25), behavior: "instant" });
}
if (vv) {
  let timer;
  const later = ms => { clearTimeout(timer); timer = setTimeout(showField, ms); };
  vv.addEventListener("resize", () => { fitKeyboard(); later(80); });
  vv.addEventListener("scroll", fitKeyboard);
  document.addEventListener("focusin", () => later(350));
  document.addEventListener("focusout", () => setTimeout(fitKeyboard, 50));
}
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
render();
