const MODEL = "claude-sonnet-5-5";
const SDK_URL = "https://esm.sh/@anthropic-ai/sdk@1.23.0";
const KEY = "kohti_key";
const DATA = "kohti_data";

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

const defaults = () => ({
  title: "Kesäkuntoon!", sex: "f", age: 25, heightCm: 168, activity: 1.45,
  startKg: 75, startDate: today(), goalKg: 65, goalDate: "2027-06-01"
});

let db = load();
function load() {
  try { return JSON.parse(localStorage.getItem(DATA)) || { settings: null, meals: [], weighins: [], targets: {} }; }
  catch { return { settings: null, meals: [], weighins: [], targets: {} }; }
}
function save() { localStorage.setItem(DATA, JSON.stringify(db)); }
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
    const pts = this.weekly(s, w);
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
      } else if (!fast && drop2 < 0.3 && total - 150 >= -600) {
        total -= 150; last = k;
        out.push({ date: pts[k].date, total, reason: `Paino laski vain ${kg(drop2)} kg kahden punnituksen aikana – vähennetään 150 kcal.` });
      }
    }
    return out;
  },
  plan(s, w, t = today()) {
    const latest = [...w].sort((a, b) => a.date < b.date ? 1 : -1)[0];
    const current = latest ? latest.kg : s.startKg;
    const tdee = this.bmr(current, s) * s.activity;
    const days = Math.max(1, this.daysLeft(s, t));
    const deficit = Math.min(1000, Math.max(0, current - s.goalKg) * 7700 / days);
    const adj = this.adjustments(s, w);
    const adjTotal = adj.length ? adj[adj.length - 1].total : 0;
    const raw = Math.round(tdee - deficit + adjTotal);
    return { current, tdee: Math.round(tdee), deficit: Math.round(deficit), adjustment: adjTotal, lastAdj: adj[adj.length - 1] || null, target: Math.max(this.minKcal(s), raw), daysLeft: this.daysLeft(s, t), floored: raw < this.minKcal(s) };
  },
  planFor(s, w, locked, date, t = today()) {
    const p = this.plan(s, w.filter(x => x.date <= date), date);
    if (date >= t || locked[date] == null) return p;
    return { ...p, target: locked[date] };
  },
  weighDue(s, w, t = today()) {
    const m = monday(t);
    if (m < s.startDate) return false;
    return !w.some(x => x.date >= m);
  }
};

const state = { tab: "log", date: today(), busy: false, msg: null, err: false, pending: null, pendingUrl: null, detail: "" };

function render() {
  if (!db.settings || !apiKey()) return renderSetup();
  const s = db.settings, t = today();
  const plan = Calc.plan(s, db.weighins, t);
  if (db.targets[t] !== plan.target) { db.targets[t] = plan.target; save(); }
  const app = $("#app");
  app.innerHTML = (state.tab === "log" ? logView(s, plan, t) : chartsView(s, plan, t)) + navView();
  bind(s, t);
  if (state.tab === "log") drawHero($("#hero"));
  else { drawWeight($("#wchart"), s); drawKcal($("#kchart"), s, t); }
}

function navView() {
  return `<nav>
    <button data-tab="log" class="${state.tab === "log" ? "on" : ""}"><i>✏️</i>Kirjaa</button>
    <button data-tab="charts" class="${state.tab === "charts" ? "on" : ""}"><i>📈</i>Graafit</button>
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
    <div class="txt"><div class="t1">🌸&nbsp; ${esc(s.title)}</div><div class="t2">${plan.daysLeft}</div><div class="t3">päivää kesälomaan</div></div>
    <svg class="waves" viewBox="0 0 400 34" preserveAspectRatio="none"><path d="M0 18 Q50 4 100 16 T200 16 T300 16 T400 14 V34 H0Z" fill="rgba(255,255,255,.5)"/><path d="M0 24 Q60 12 120 22 T240 22 T400 20 V34 H0Z" fill="#F7F1E6"/></svg>
  </header>
  <main>
    ${state.pending ? `<section class="card">
      <h3>📸 Lisää tarkennus (valinnainen)</h3>
      <img src="${state.pendingUrl}" alt="" style="width:100%;height:200px;object-fit:cover;border-radius:16px">
      <textarea class="tin" id="detail" rows="2" placeholder="esim. söin puolet, kastikkeessa kermaa, iso annos" style="width:100%;margin-top:10px;border-radius:16px;font-size:16px;resize:none">${esc(state.detail)}</textarea>
      <div class="row"><button class="btn ghost" id="pCancel" style="flex:1">Peruuta</button><button class="btn" id="pGo" style="flex:1.4">Analysoi</button></div>
    </section>` : `<section class="card">
      <button class="cam" id="camBtn" ${state.busy ? "disabled" : ""}>
        <svg width="48" height="48" viewBox="0 0 24 24" fill="#fff"><path d="M9 3 7.2 5H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-3.2L15 3H9zm3 15a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-2.2a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6z"/></svg>
        <div><b>Kuvaa ruoka</b><span>Claude arvioi kalorit ja proteiinin</span></div>
      </button>
      <input type="file" id="camIn" accept="image/*" capture="environment" class="hidden">
      <input type="file" id="galIn" accept="image/*" class="hidden">
      <div class="row" style="margin-top:12px">
        <input class="tin" id="txt" placeholder="…tai kirjoita mitä söit" autocomplete="off" ${state.busy ? "disabled" : ""}>
        <button class="send" id="sendBtn" disabled aria-label="Lähetä">➤</button>
      </div>
      <button class="link" id="galBtn" ${state.busy ? "disabled" : ""}>🖼️ Valitse kuva galleriasta</button>
      ${state.busy ? `<div class="busy"><div class="spin"></div>Claude arvioi ateriaa…</div>` : ""}
      ${state.msg ? `<div class="msg ${state.err ? "err" : ""}">${esc(state.msg)}</div>` : ""}
    </section>`}
    ${backupDue(t) ? `<section class="card due"><h3>💾 Viikon varmuuskopio</h3>
      <p class="hint" style="margin:0">Tallenna tiedot iCloud Driveen, niin ne säilyvät, vaikka puhelin vaihtuisi. Valitse <b>Tallenna Tiedostoihin</b> → <b>iCloud Drive</b>.</p>
      <button class="btn" id="backupNow">Tallenna varmuuskopio</button></section>` : ""}
    <section class="card">
      <div class="dayhead"><button id="prev">‹</button><span>${label}&nbsp; ${fiDate(date)}</span><button id="next" ${date >= t ? "disabled" : ""}>›</button></div>
      <div class="big"><span class="k ${over ? "over" : ""}">${fmt(kcal)}</span><span class="g">/ ${fmt(dp.target)} kcal</span>
        <span class="p"><small>Proteiini</small><b class="${prot >= pg ? "ok" : ""}">${prot} / ${pg} g</b></span></div>
      <div class="bar"><i class="${over ? "over" : ""}" style="width:${pct}%"></i></div>
      <div class="barl"><span>${Math.round(kcal / dp.target * 100)} % tavoitteesta</span>${over ? `<b class="over">${fmt(kcal - dp.target)} kcal yli tavoitteen</b>` : `<b>jäljellä ${fmt(dp.target - kcal)} kcal</b>`}</div>
      ${dp.lastAdj ? `<div class="adj">🌸 Tavoitetta säädetty ${dp.adjustment > 0 ? "+" : "−"}${Math.abs(dp.adjustment)} kcal: ${esc(dp.lastAdj.reason)}</div>` : ""}
      <table><tr><th>Klo</th><th>Ruoka</th><th style="text-align:right">kcal</th><th style="text-align:right">Prot.</th><th></th></tr>
      ${meals.length ? meals.map(m => `<tr data-edit="${m.id}"><td class="t">${m.time}</td><td class="n"><b>${esc(m.name)}</b>${m.note ? `<small>${esc(m.note)}</small>` : ""}</td><td class="r">${fmt(m.kcal)}</td><td class="r">${m.protein} g</td><td><button class="del" data-del="${m.id}" aria-label="Poista">🗑</button></td></tr>`).join("") : `<tr><td colspan="5" style="color:var(--gray)">Ei vielä kirjauksia.</td></tr>`}
      </table>
      ${meals.length ? `<p class="hint">Napauta riviä muokataksesi kaloreita tai proteiinia.</p>` : ""}
    </section>
    <section class="card ${due ? "due" : ""}">
      <h3>⚖️ Punnitus${due ? " – maanantai, punnitse nyt!" : ""}</h3>
      <div class="row"><input class="tin" id="wkg" inputmode="decimal" placeholder="Paino (kg)" style="border-radius:12px"><input class="tin" id="wdate" type="date" value="${t}" max="${t}" style="border-radius:12px;flex:.9"></div>
      <button class="btn" id="wsave">Tallenna punnitus</button>
      <div class="wlist">${lastW.slice(0, 5).map(w => `<div><span>${fiDate(w.date)}</span><b>${kg(w.kg)} kg</b><button class="del" data-wdel="${w.date}">🗑</button></div>`).join("")}</div>
      <p class="hint">Lähtöpaino ${kg(s.startKg)} kg · seuraava punnitus ma ${fiDate(nextMonday(t)).slice(0, -4)}</p>
    </section>
  </main>`;
}

function chartsView(s, plan, t) {
  const pts = Calc.points(s, db.weighins);
  const cur = plan.current;
  const lost = s.startKg - cur;
  return `<main class="charts-top">
    <section class="card"><h3>🌷 Paino</h3>
      <div class="stat"><div>Nyt<b>${kg(cur)} kg</b></div><div>Pudotettu<b>${kg(lost)} kg</b></div><div>Tavoitteeseen<b>${kg(Math.max(0, cur - s.goalKg))} kg</b></div><div>Päiviä jäljellä<b>${plan.daysLeft}</b></div></div>
      <canvas id="wchart" style="width:100%;height:220px;margin-top:12px"></canvas>
      <div class="legend"><span style="--c:var(--ocean)">Punnitukset</span><span style="--c:#E6A0B8">Tavoitetahti</span></div>
    </section>
    <section class="card"><h3>🍓 Kalorit 14 pv</h3>
      <canvas id="kchart" style="width:100%;height:200px"></canvas>
      <div class="legend"><span style="--c:var(--ocean)">Syöty</span><span style="--c:var(--coral)">Yli tavoitteen</span><span style="--c:var(--lagoon)">Päivän tavoite</span></div>
    </section>
    <section class="card"><h3>🎯 Tämän päivän tavoite</h3>
      <div class="stat"><div>Kulutus (TDEE)<b>${fmt(plan.tdee)} kcal</b></div><div>Alijäämä<b>${fmt(plan.deficit)} kcal</b></div><div>Säätö<b>${plan.adjustment > 0 ? "+" : ""}${plan.adjustment} kcal</b></div><div>Tavoite<b>${fmt(plan.target)} kcal</b></div></div>
      ${plan.floored ? `<p class="hint">Tavoite on nostettu turvalliseen minimiin ${fmt(Calc.minKcal(s))} kcal.</p>` : ""}
      <p class="hint">Proteiinitavoite ${Calc.protein(s)} g/päivä.</p>
    </section>
    <section class="card"><h3>⚙️ Asetukset</h3>${settingsForm(s)}
      <button class="btn" id="saveSet">Tallenna asetukset</button>
      <button class="btn ghost" id="chKey">Vaihda API-avain</button>
    </section>
    <section class="card"><h3>💾 Varmuuskopio</h3>
      <p class="hint" style="margin:0 0 4px">Tallenna varmuuskopio iCloud Driveen: paina nappia ja valitse <b>Tallenna Tiedostoihin</b> → <b>iCloud Drive</b>. ${db.lastBackup ? `Viimeksi tallennettu ${fiDate(db.lastBackup)}.` : "Varmuuskopiota ei ole vielä tehty."}</p>
      <button class="btn" id="backup">Tallenna varmuuskopio</button>
      <button class="btn ghost" id="restore">Palauta varmuuskopiosta</button>
    </section>
  </main>`;
}

function settingsForm(s) {
  return `
  <label class="f">Otsikko<input id="s_title" value="${esc(s.title)}" maxlength="28"></label>
  <label class="f">Sukupuoli<select id="s_sex"><option value="f" ${s.sex === "f" ? "selected" : ""}>Nainen</option><option value="m" ${s.sex === "m" ? "selected" : ""}>Mies</option></select></label>
  <label class="f">Ikä<input id="s_age" inputmode="numeric" value="${s.age}"></label>
  <label class="f">Pituus (cm)<input id="s_height" inputmode="numeric" value="${s.heightCm}"></label>
  <label class="f">Aktiivisuus<select id="s_act">${[[1.2, "Istumatyö, vähän liikuntaa"], [1.375, "Kevyt (1–3 treeniä/vko)"], [1.45, "Kohtalainen (2–4 treeniä/vko)"], [1.55, "Aktiivinen (3–5 treeniä/vko)"], [1.725, "Erittäin aktiivinen (6–7/vko)"]].map(([v, l]) => `<option value="${v}" ${Math.abs(s.activity - v) < 0.01 ? "selected" : ""}>${l}</option>`).join("")}</select></label>
  <label class="f">Lähtöpaino (kg)<input id="s_start" inputmode="decimal" value="${String(s.startKg).replace(".", ",")}"></label>
  <label class="f">Aloituspäivä<input id="s_startDate" type="date" value="${s.startDate}"></label>
  <label class="f">Tavoitepaino (kg)<input id="s_goal" inputmode="decimal" value="${String(s.goalKg).replace(".", ",")}"></label>
  <label class="f">Kesäloma alkaa<input id="s_goalDate" type="date" value="${s.goalDate}"></label>`;
}

function readSettings() {
  const num = id => parseFloat($(id).value.replace(",", "."));
  const s = {
    title: $("#s_title").value.trim() || "Kesäkuntoon!", sex: $("#s_sex").value,
    age: Math.round(num("#s_age")), heightCm: Math.round(num("#s_height")), activity: num("#s_act"),
    startKg: num("#s_start"), startDate: $("#s_startDate").value, goalKg: num("#s_goal"), goalDate: $("#s_goalDate").value
  };
  if (!(s.age >= 14 && s.age <= 99)) return "Tarkista ikä.";
  if (!(s.heightCm >= 120 && s.heightCm <= 230)) return "Tarkista pituus.";
  if (!(s.startKg >= 35 && s.startKg <= 300)) return "Tarkista lähtöpaino.";
  if (!(s.goalKg >= 35 && s.goalKg < s.startKg)) return "Tavoitepainon pitää olla lähtöpainoa pienempi.";
  if (!s.startDate || !s.goalDate || s.goalDate <= s.startDate) return "Tavoitepäivän pitää olla aloituspäivän jälkeen.";
  return s;
}

function renderSetup() {
  const s = db.settings || defaults();
  const needKey = !apiKey();
  $("#app").innerHTML = `<div class="setup">
    <h1>🌸 Hei Inka!</h1>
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
  document.querySelectorAll("nav button").forEach(b => b.onclick = () => { state.tab = b.dataset.tab; window.scrollTo(0, 0); render(); });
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
      state.pending = f; state.pendingUrl = URL.createObjectURL(f); state.detail = $("#txt").value; state.msg = null;
      render();
    };
    $("#camIn").onchange = onFile;
    $("#galIn").onchange = onFile;
    const txt = $("#txt");
    txt.oninput = () => { $("#sendBtn").disabled = !txt.value.trim() || state.busy; if (txt.value.length === 1) warm(); };
    txt.onkeydown = e => { if (e.key === "Enter" && txt.value.trim()) logMeal(txt.value, null); };
    $("#sendBtn").onclick = () => logMeal(txt.value, null);
    }
    $("#backupNow") && ($("#backupNow").onclick = backup);
    $("#prev").onclick = () => { state.date = addDays(state.date, -1); render(); };
    $("#next").onclick = () => { if (state.date < t) { state.date = addDays(state.date, 1); render(); } };
    document.querySelectorAll("[data-edit]").forEach(r => r.onclick = e => { if (!e.target.closest(".del")) editMeal(+r.dataset.edit); });
    document.querySelectorAll("[data-del]").forEach(b => b.onclick = () => {
      const m = db.meals.find(x => x.id === +b.dataset.del);
      confirmDlg("Poistetaanko rivi?", `${m.name} (${m.kcal} kcal)`, () => { db.meals = db.meals.filter(x => x.id !== m.id); save(); render(); });
    });
    document.querySelectorAll("[data-wdel]").forEach(b => b.onclick = () => {
      confirmDlg("Poistetaanko punnitus?", fiDate(b.dataset.wdel), () => { db.weighins = db.weighins.filter(x => x.date !== b.dataset.wdel); save(); render(); });
    });
    $("#wsave").onclick = () => {
      const v = parseFloat($("#wkg").value.replace(",", "."));
      const d = $("#wdate").value || t;
      if (!(v >= 30 && v <= 300) || d > t) { flash("Tarkista paino.", true); return; }
      db.weighins = db.weighins.filter(x => x.date !== d).concat({ date: d, kg: Math.round(v * 10) / 10 });
      save(); flash(`Punnitus ${kg(v)} kg tallennettu.`);
    };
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

async function backup() {
  const t = today();
  const data = { ...db, app: "kesakuntoon", savedAt: new Date().toISOString() };
  const name = `kesakuntoon-varmuuskopio-${t}.json`;
  const file = new File([JSON.stringify(data)], name, { type: "application/json" });
  const done = () => { db.lastBackup = t; save(); flash("💾 Varmuuskopio tallennettu."); };
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: name }); done(); }
    catch (e) { if (e?.name !== "AbortError") flash("Varmuuskopion tallennus epäonnistui.", true); }
    return;
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  done();
}

function pickRestore() {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".json,application/json,text/plain";
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    let d;
    try { d = JSON.parse(await f.text()); } catch { return alert("Tiedosto ei ole varmuuskopio."); }
    if (!d || typeof d.settings !== "object" || !d.settings || !Array.isArray(d.meals) || !Array.isArray(d.weighins)) return alert("Tiedosto ei ole Kesäkuntoon-varmuuskopio.");
    const n = d.meals.length, w = d.weighins.length;
    const apply = () => {
      db = { settings: d.settings, meals: d.meals, weighins: d.weighins, targets: d.targets || {}, lastBackup: d.lastBackup || null };
      save(); state.date = today(); state.tab = "log"; flash(`✅ Palautettu: ${n} kirjausta ja ${w} punnitusta.`);
    };
    if (db.settings && (db.meals.length || db.weighins.length)) confirmDlg("Korvataanko nykyiset tiedot?", `Varmuuskopiossa on ${n} kirjausta ja ${w} punnitusta. Tämän puhelimen nykyiset tiedot korvataan.`, apply, "Palauta");
    else apply();
  };
  inp.click();
}

function backupDue(t) {
  if (!db.meals.length && !db.weighins.length) return false;
  const since = db.lastBackup || db.settings.startDate;
  return daysBetween(since, t) >= 7;
}

function flash(m, err = false) { state.msg = m; state.err = err; render(); }

function confirmDlg(title, text, ok, okLabel = "Poista") {
  const d = $("#dlg");
  d.innerHTML = `<h2>${esc(title)}</h2><div>${esc(text)}</div><div class="dbtn"><button id="dc">Peruuta</button><button class="red" id="do">${esc(okLabel)}</button></div>`;
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => { d.close(); ok(); };
  d.showModal();
}

function editMeal(id) {
  const m = db.meals.find(x => x.id === id);
  const d = $("#dlg");
  d.innerHTML = `<h2>Muokkaa kirjausta</h2><b>${esc(m.name)}</b>
    <label class="f">Kalorit (kcal)<input id="ek" inputmode="numeric" value="${m.kcal}"></label>
    <label class="f">Proteiini (g)<input id="ep" inputmode="numeric" value="${m.protein}"></label>
    <div class="dbtn"><button id="dc">Peruuta</button><button id="do">Tallenna</button></div>`;
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => {
    const k = parseInt($("#ek").value, 10), p = parseInt($("#ep").value, 10);
    if (!(k >= 0 && k <= 10000 && p >= 0 && p <= 500)) return;
    m.kcal = k; m.protein = p; save(); d.close(); render();
  };
  d.showModal();
}

function keyDlg() {
  const d = $("#dlg");
  d.innerHTML = `<h2>Vaihda API-avain</h2><label class="f">Uusi avain<input id="nk" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…"></label>
    <div class="dbtn"><button id="dc">Peruuta</button><button id="do">Tallenna</button></div>`;
  $("#dc").onclick = () => d.close();
  $("#do").onclick = () => { const k = $("#nk").value.trim(); if (!k.startsWith("sk-ant-")) return; localStorage.setItem(KEY, k); client = null; d.close(); };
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
Saat kuvan ja/tai tekstikuvauksen ateriasta. Arvioi koko annoksen kilokalorit ja proteiinigrammat realistisesti.
Jos kuvassa näkyy pakkaus, tuotemerkki tai ravintoarvotaulukko, lue tiedot sieltä ja käytä tuotteen todellisia arvoja ja pakkauskokoa. Arvioi muuten annoskoko vertaamalla lautaseen, ruokailuvälineisiin, käteen tai astiaan, ja huomioi näkyvät rasvat, kastikkeet ja juomat. Jos käyttäjän teksti ja kuva ovat ristiriidassa, luota tekstiin. Jos annoskokoa ei voi päätellä, oleta tavallinen aikuisen annos ja mainitse oletus.
Vastaa AINOASTAAN yhdellä JSON-objektilla ilman muuta tekstiä tai koodilohkoa:
{"name": "lyhyt ruoan nimi suomeksi", "kcal": kokonaisluku, "protein": proteiini grammoina kokonaislukuna, "note": "yksi lyhyt lause suomeksi: arvion oletukset tai vinkki"}
Jos kuvassa ei ole ruokaa, palauta kcal 0 ja kerro syy note-kentässä.`;
}

async function logMeal(text, file) {
  if (state.busy) return;
  text = (text || "").trim();
  if (!text && !file) return;
  state.busy = true; state.msg = null; render();
  try {
    const content = [];
    if (file) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: await toJpeg(file) } });
    let ask = file ? "Arvioi kuvan ateria." : "";
    if (text) ask += (ask ? " Lisätieto: " : "") + text;
    content.push({ type: "text", text: ask });
    const c = await getClient();
    const msg = await c.beta.messages.create({
      model: MODEL, max_tokens: 8000, system: systemPrompt(db.settings),
      messages: [{ role: "user", content }],
      output_config: { effort: "low" },
      fallbacks: "default",
      betas: ["server-side-fallback-2026-07-01"]
    });
    if (msg.stop_reason === "refusal") throw new Error("Malli kieltäytyi arvioimasta tätä. Kokeile kirjoittaa ateria tekstinä.");
    const out = msg.content.filter(b => b.type === "text").map(b => b.text).join("");
    const a = out.indexOf("{"), b = out.lastIndexOf("}");
    if (a < 0 || b <= a) throw new Error("Vastaus ei ollut odotetussa muodossa. Yritä uudelleen.");
    const o = JSON.parse(out.slice(a, b + 1));
    const now = new Date();
    const date = state.date;
    const meal = {
      id: Date.now(), date, time: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
      name: String(o.name || "Ateria"), kcal: Math.round(+o.kcal || 0), protein: Math.round(+o.protein || 0), note: String(o.note || "")
    };
    db.meals.push(meal); save();
    state.msg = `✅ ${meal.name}: ${meal.kcal} kcal, ${meal.protein} g proteiinia`; state.err = false;
    const t = $("#txt"); if (t) t.value = "";
  } catch (e) {
    state.err = true;
    if (e?.status === 401) state.msg = "API-avain ei kelpaa. Vaihda se Graafit-sivun asetuksista.";
    else if (e?.status) state.msg = `Claude-virhe (${e.status}). Yritä hetken päästä uudelleen.`;
    else if (!navigator.onLine) state.msg = "Ei verkkoyhteyttä.";
    else state.msg = e?.message || "Jokin meni pieleen.";
  } finally {
    state.busy = false; render();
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

function drawWeight(cv, s) {
  const [g, W, H] = setupCanvas(cv);
  const pts = Calc.points(s, db.weighins);
  const t = today();
  const end = s.goalDate;
  const x0 = s.startDate;
  const span = Math.max(1, daysBetween(x0, end));
  const left = 34, right = W - 6, top = 8, bottom = H - 20;
  const maxV = Math.ceil(Math.max(s.startKg, ...pts.map(p => p.kg)) + 1);
  const minV = Math.floor(Math.min(s.goalKg, ...pts.map(p => p.kg)) - 1);
  const X = d => left + (right - left) * daysBetween(x0, d) / span;
  const Y = v => bottom - (bottom - top) * (v - minV) / (maxV - minV);
  const step = maxV - minV > 20 ? 5 : 2;
  g.strokeStyle = "#E9DCC4"; g.lineWidth = 1;
  for (let v = Math.ceil(minV / step) * step; v <= maxV; v += step) { g.beginPath(); g.moveTo(left, Y(v)); g.lineTo(right, Y(v)); g.stroke(); axisLabel(g, v, 2, Y(v)); }
  axisLabel(g, fiDate(x0).slice(0, -5), left, H - 8);
  axisLabel(g, fiDate(end).slice(0, -5), right, H - 8, "#7a7a7a", "right");
  g.setLineDash([8, 6]); g.strokeStyle = "#E6A0B8"; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(X(x0), Y(s.startKg)); g.lineTo(X(end), Y(s.goalKg)); g.stroke(); g.setLineDash([]);
  if (t <= end) { g.strokeStyle = "rgba(46,74,107,.25)"; g.beginPath(); g.moveTo(X(t), top); g.lineTo(X(t), bottom); g.stroke(); }
  g.strokeStyle = "#4F86B5"; g.lineWidth = 3; g.lineJoin = "round"; g.beginPath();
  pts.forEach((p, i) => i ? g.lineTo(X(p.date), Y(p.kg)) : g.moveTo(X(p.date), Y(p.kg))); g.stroke();
  g.fillStyle = "#4F86B5"; pts.forEach(p => { g.beginPath(); g.arc(X(p.date), Y(p.kg), 4, 0, 7); g.fill(); });
}

function drawKcal(cv, s, t) {
  const [g, W, H] = setupCanvas(cv);
  const days = Array.from({ length: 14 }, (_, i) => addDays(t, i - 13));
  const totals = {}; db.meals.forEach(m => totals[m.date] = (totals[m.date] || 0) + m.kcal);
  const targets = Object.fromEntries(days.map(d => [d, Calc.planFor(s, db.weighins, db.targets, d, t).target]));
  const left = 36, right = W, top = 8, bottom = H - 18;
  const maxV = Math.max(Math.max(...Object.values(targets)) * 1.25, Math.max(0, ...days.map(d => totals[d] || 0)) * 1.1);
  const Y = v => bottom - (bottom - top) * v / maxV;
  const step = maxV > 3500 ? 1000 : 500;
  g.strokeStyle = "#E9DCC4"; g.lineWidth = 1;
  for (let v = 0; v <= maxV; v += step) { g.beginPath(); g.moveTo(left, Y(v)); g.lineTo(right, Y(v)); g.stroke(); axisLabel(g, v < 1000 ? v : (v / 1000).toString().replace(".", ",") + "k", 0, Y(v)); }
  const slot = (right - left) / days.length, bw = slot * .62;
  days.forEach((d, i) => {
    const v = totals[d] || 0, x = left + slot * i + (slot - bw) / 2;
    if (v > 0) { g.fillStyle = v > targets[d] ? "#D96C7B" : "#4F86B5"; g.beginPath(); g.roundRect(x, Y(v), bw, bottom - Y(v), 3); g.fill(); }
    if (i % 2 === 1 || i === 13) axisLabel(g, parse(d).getDate(), x + bw / 2, H - 7, d === t ? "#2E4A6B" : "#7a7a7a", "center");
  });
  g.setLineDash([8, 5]); g.strokeStyle = "#6BAF8F"; g.lineWidth = 2.5; g.beginPath();
  days.forEach((d, i) => { const y = Y(targets[d]), xs = left + slot * i; i ? g.lineTo(xs, y) : g.moveTo(xs, y); g.lineTo(xs + slot, y); });
  g.stroke(); g.setLineDash([]);
}

let lastDay = today();
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && today() !== lastDay) { if (state.date === lastDay) state.date = today(); lastDay = today(); render(); }
});
window.addEventListener("resize", () => { if (state.tab === "log") { const c = $("#hero"); c && drawHero(c); } });
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js");
render();
