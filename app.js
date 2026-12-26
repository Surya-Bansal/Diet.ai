import {
  PEOPLE, MEALS, VITAMINS, MINERALS, defaultGoals, listForPerson, normalizeFood,
  scaleFood, sumEntries, hitCount, foodsText, mealGroups, orderedEntries, microValue, referenceAmount,
  todayISO, formatDate, fatTotal, carbTotal, fromLabelTotals, selfTest, round1,
  chartBurn, logChartDates, onGoal, meanLogged, chartSlice, nearestChartIndex, targetShare, dayWeight, microNum,
  recommendedFor, HARMFUL, targetZone, limitZone, fillLine, ringPercent, recommendedHits, sugarIdeal, satFatLines,
  activityCalories, avgHeartRate, dayUncounted, foodCounted,
  cleanRecipe, recipeTotals, recipeHits, recipeRest, recipeStartAmount, recipeUnit, withoutRecipes, isTrigger, summedAmount, missedFoods,
} from "./calc.js";
import { searchDishes, searchSaved, searchOpenFoodFacts, searchUsda } from "./search.js";
import {
  loadLocal, saveLocal, loadConfig, saveConfig, pullRemote, pushFood, pushEntry,
  removeEntryRemote, removeFoodRemote, pushDay, pushGoals, resetClient, loadUnsentDays, saveUnsentDays,
} from "./store.js";
import foodsSeed from "./data/foods.json" with { type: "json" };
import dishesData from "./data/dishes.json" with { type: "json" };
import { buildDemo, demoGoals, demoSelfTest } from "./demo.js";

const app = document.getElementById("app");
const params = new URLSearchParams(location.search);
const preview = params.has("preview");

let dishes = dishesData;
let state = null;
let mode = "local";
let syncError = "";
let ready = false;
let view = params.get("view") || "today";
if (view === "think") view = "today";
let searchReturn = "add";
let scrollTarget = "";
let skipCapture = false;
let person = localStorage.getItem("diet-log-person") || "surya";
// The demo profile has its own state, built afresh at each open. While it is selected the phone's state waits in
// realState, and nothing is saved or sent (see syncDemo).
let demoOn = false;
let demoState = null;
let realState = null;
// The date the phone showed before the demo came into view. It comes back on leaving.
let realDate = null;
// Counts the times the demo came into view, so a pull that started before it knows its result is old.
let demoEpoch = 0;
let date = todayISO();
let notice = "";
let draft = { meal: "Lunch", category: "", foodId: "", amount: "", unit: "", foodQuery: "" };
let plate = [];
let plateLine = "";
let plateNote = "";
let plateReading = false;
// How long the plate reader gets before the line can be read again.
let plateWaitMs = 10000;
// The microphone in the plate line. It starts only from a touch of its button (see startSpeech).
let listening = false;
let recognizer = null;
let speechPause = 0;
let speechBase = "";
let speechFinal = "";
let speechInterim = "";
let speechError = "";
const SPEECH_PAUSE_MS = 3000;
const SPEECH_LANGUAGES = [["en-IN", "English (India)"], ["en-CA", "English (Canada)"], ["", "Phone default"]];
let labelReading = false;
let supplementChecks = null;
let lookup = { q: "", saved: [], found: [], status: "", form: null };
let editingId = "";
let menuCategory = null;
let editingMeal = "";
let logFrom = "";
let logTo = "";
let logRangeCustom = false;
let microOpen = false;
let microJump = "";
let chartOpen = false;
let chartLo = 0;
let chartHi = -1;
let chartRows = [];
let sliceDrag = "";
let paintedLo = -1;
let paintedHi = -1;

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));
}

function fmt(n) {
  const r = round1(n);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

function kcal(n) {
  return Math.round(Number(n) || 0).toLocaleString("en-US");
}

function personName() {
  return PEOPLE.find((p) => p.id === person)?.name || person;
}

function goals() {
  const base = defaultGoals()[person] || demoGoals();
  const saved = state.goals?.[person];
  if (!saved) return base;
  return {
    ...base,
    ...saved,
    vitamins: { ...base.vitamins, ...(saved.vitamins || {}) },
    minerals: { ...base.minerals, ...(saved.minerals || {}) },
    supplements: Array.isArray(saved.supplements) ? saved.supplements : [],
    exercises: Array.isArray(saved.exercises) ? saved.exercises : [...(base.exercises || [])],
  };
}

function dayEntries() {
  return state.entries.filter((e) => e.person === person && e.date === date);
}

function dayMeta() {
  return state.days.find((d) => d.person === person && d.date === date) || { exercise: "", burned: 0, steps: 0, minutes: 0, avgHr: 0, uncounted: "" };
}

function exerciseSets() {
  return (goals().exercises || []).map((name) => String(name).trim()).filter(Boolean);
}

function writeExercises(list) {
  const next = { ...goals(), exercises: list };
  state.goals[person] = next;
  persist();
  cloud(() => pushGoals(person, next));
}

let stateVersion = 0;
let saveTimer = 0;
let dayTimer = 0;
let pendingDay = null;
let unsentDays = loadUnsentDays();
let pulling = false;
let lastPull = 0;

function persist() {
  stateVersion += 1;
  if (preview || demoOn) return;
  if (mode !== "shared") {
    flushLocal();
    return;
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushLocal, 400);
}

function flushLocal() {
  clearTimeout(saveTimer);
  saveTimer = 0;
  if (preview || demoOn || !state) return;
  saveLocal(state);
}

function queueDayPush(day) {
  pendingDay = day;
  clearTimeout(dayTimer);
  dayTimer = setTimeout(flushDayPush, 400);
}

async function flushDayPush() {
  clearTimeout(dayTimer);
  dayTimer = 0;
  const day = pendingDay;
  pendingDay = null;
  if (day) await cloud(() => pushDayTracked(day));
}

// Sends a day row and keeps a list of the days whose mark has not reached the database yet, because it has
// no uncounted column or the send failed. The list is sent again at the next sync.
async function pushDayTracked(day) {
  const key = `${day.person}|${day.date}`;
  const wanted = Boolean(day.uncounted) || unsentDays.includes(key);
  let sent = false;
  try {
    sent = (await pushDay(day)).uncounted;
  } finally {
    const next = wanted && !sent ? [...new Set([...unsentDays, key])] : unsentDays.filter((item) => item !== key);
    if (next.join("|") !== unsentDays.join("|")) {
      unsentDays = next;
      saveUnsentDays(next);
    }
  }
}

function flushPending() {
  flushLocal();
  flushDayPush();
}

// Demo is selected when the name is Demo, and only then. Entering it saves what the phone had pending, parks
// its state and shows the demo's last day, where its food is. Leaving puts the phone's state and date back and
// drops the demo, so coming back to it starts clean. The demo state itself is never saved and never sent,
// because persist, flushLocal and cloud all stand still while it is selected.
function syncDemo() {
  const want = person === "demo" && Boolean(state);
  if (want === demoOn) return;
  if (want) {
    if (saveTimer) flushLocal();
    flushDayPush();
    realState = state;
    realDate = date;
    state = buildDemo(foodsSeed, todayISO());
    demoState = state;
    demoOn = true;
    demoEpoch += 1;
    const newest = state.days[state.days.length - 1];
    if (newest?.date) date = newest.date;
    ready = true;
    return;
  }
  state = realState;
  realState = null;
  demoState = null;
  demoOn = false;
  date = realDate || todayISO();
  realDate = null;
}

// What belongs to the screen of one name and its menu, dropped when the name changes.
function clearPersonScreen() {
  if (draft.foodId && !currentFoods().some((f) => f.id === draft.foodId)) {
    draft.category = "";
    draft.foodId = "";
    draft.unit = "";
  }
  if (editingId && !currentFoods().some((f) => f.id === editingId)) {
    editingId = "";
    lookup.form = null;
    skipCapture = true;
  }
  logFrom = "";
  logTo = "";
  logRangeCustom = false;
  chartOpen = false;
  microOpen = false;
  sliceDrag = "";
  chartLo = 0;
  chartHi = -1;
  plate = [];
  editingMeal = "";
  supplementChecks = null;
  draft.foodQuery = "";
}

// Builds the demo days again, which drops whatever was changed on the demo profile.
function resetDemo() {
  demoState = buildDemo(foodsSeed, todayISO());
  if (demoOn) state = demoState;
  editingId = "";
  lookup.form = null;
  menuCategory = null;
  skipCapture = true;
  notice = "Demo profile reset.";
  clearPersonScreen();
  render();
}

function demoBanner() {
  if (!demoOn || !ready) return "";
  return `<div class="banner demo">Demo profile. Changes are discarded when you switch names.<button type="button" class="textbtn" id="demo-reset">Reset</button></div>`;
}

async function cloud(fn) {
  if (mode !== "shared" || preview || demoOn) return;
  try {
    await fn();
    syncError = "";
  } catch (err) {
    syncError = err.message || String(err);
  }
}

function currentFoods() {
  const listId = listForPerson(person);
  return state.foods.filter((f) => (f.listId || "home") === listId);
}

function categories() {
  return [...new Set(menuFoods().map((f) => f.category))].sort((a, b) => a.localeCompare(b));
}

function foodsInCategory() {
  return currentFoods()
    .filter((f) => f.category === draft.category)
    .filter((f) => !isTrigger(f))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function selectedFood() {
  return currentFoods().find((f) => f.id === draft.foodId) || null;
}

function allowedUnit(food, unit) {
  if (!food) return unit || "g";
  if (unit === food.unit) return unit;
  if (food.unit === "count" && unit === "g" && Number(food.servingGrams) > 0) return "g";
  return food.unit || "g";
}

function selectedUnit() {
  return allowedUnit(selectedFood(), draft.unit);
}

function foodReferenceLabel(food) {
  const amount = referenceAmount(food, food.unit);
  if (food.unit === "count") return `${trimNum(amount)} count`;
  if (food.unit === "ml") return `${trimNum(amount)} ml`;
  return `${trimNum(amount)} g`;
}

// The amount a food starts with on the Add screen: its serving size, the amount its numbers are written for.
// It is read from the menu item each time a food is chosen, so a serving changed on the Menu shows here.
function servingAmount(food, unit) {
  if (!food) return "";
  const size = referenceAmount(food, unit || food.unit);
  return size > 0 ? trimNum(size) : "";
}

function supplementTargets() {
  return (goals().supplements || [])
    .map((item) => ({ foodId: item.foodId, count: Math.max(0, Math.round(Number(item.count) || 0)) }))
    .filter((item) => item.foodId && item.count > 0);
}

function supplementChoices() {
  return currentFoods()
    .filter((food) => food.category === "Supplements")
    .sort((a, b) => a.name.localeCompare(b.name));
}

function takenServings(foodId) {
  return state.entries
    .filter((entry) => entry.person === person && entry.date === date && entry.foodId === foodId && entry.unit === "count")
    .reduce((sum, entry) => sum + (Number(entry.amount) || 0), 0);
}

function ensureSupplementChecks() {
  if (supplementChecks) return;
  supplementChecks = {};
  for (const target of supplementTargets()) supplementChecks[target.foodId] = takenServings(target.foodId);
}

function supplementScore() {
  let goal = 0;
  let taken = 0;
  for (const target of supplementTargets()) {
    if (!currentFoods().some((food) => food.id === target.foodId)) continue;
    goal += target.count;
    taken += takenServings(target.foodId);
  }
  return { goal, taken, pct: goal ? Math.round((taken / goal) * 100) : 0 };
}

function supplementBlock() {
  const targets = supplementTargets();
  ensureSupplementChecks();
  if (!targets.length) {
    return `<h2>Supplements</h2><p class="hint">Set the supplements and daily counts on Goals. They show up here as boxes.</p>`;
  }
  const rows = targets.map((target) => {
    const food = currentFoods().find((item) => item.id === target.foodId);
    if (!food) return "";
    const desired = Number(supplementChecks[target.foodId]) || 0;
    const boxes = Array.from({ length: target.count }, (_, index) => {
      const on = index < desired;
      return `<button type="button" class="tick ${on ? "on" : ""}" data-supp="${esc(food.id)}" data-n="${index + 1}" aria-pressed="${on ? "true" : "false"}" aria-label="${esc(food.name)} ${index + 1}">${on ? "✓" : ""}</button>`;
    }).join("");
    return `<div class="supp"><div><b>${esc(food.name)}</b><div class="hint">${fmt(desired)} of ${target.count}</div></div><div class="ticks">${boxes}</div></div>`;
  }).join("");
  return `<h2>Supplements</h2><p class="hint">Filled boxes are already logged today. Tick what you are taking now, then save. This is separate from the meal.</p><div class="card">${rows}</div><button class="btn secondary" type="button" id="save-supplements">Save supplements</button>`;
}

function writeSupplements(list) {
  const next = { ...goals(), supplements: list };
  state.goals[person] = next;
  persist();
  cloud(() => pushGoals(person, next));
}

function supplementEditor() {
  const foods = supplementChoices();
  const saved = Array.isArray(goals().supplements) ? goals().supplements : [];
  const rows = saved.filter((item) => item.foodId).map((item) => {
    const food = foods.find((entry) => entry.id === item.foodId) || state.foods.find((entry) => entry.id === item.foodId);
    return `
      <div class="supp">
        <div><b>${esc(food?.name || "Removed")}</b></div>
        <input class="mini" data-supp-count="${esc(item.foodId)}" inputmode="numeric" value="${esc(item.count)}" aria-label="Count a day">
        <button type="button" class="textbtn" data-supp-remove="${esc(item.foodId)}">Remove</button>
      </div>`;
  }).join("");
  const options = foods.map((food) => `<option value="${esc(food.id)}">${esc(food.name)}</option>`).join("");
  return `
    <h2>Supplements</h2>
    <p class="hint">Choose what you take and how many in a day. The Add page shows one box for each.</p>
    <div class="card">${rows || `<p class="hint">None yet.</p>`}
      <div class="field"><label class="label" for="supp-food">Add</label>
        <select class="select" id="supp-food"><option value="">Choose</option>${options}</select>
      </div>
      <div class="field"><label class="label" for="supp-count">Count a day</label><input class="textin" id="supp-count" inputmode="numeric" value="1"></div>
      <button class="btn secondary" type="button" id="supp-add">Add supplement</button>
    </div>`;
}

function icon(name) {
  const emoji = { today: "🧾", add: "🍽️", foods: "📕", log: "📜", goals: "🎯" };
  return `<span class="nav-emoji">${emoji[name] || ""}</span>`;
}

function nav(active) {
  const item = (id, label) => `<button type="button" data-nav="${id}" class="${active === id ? "on" : ""}">${icon(id)}${label}</button>`;
  return `<nav class="nav">${item("today", "Record")}${item("add", "Add")}${item("foods", "Menu")}${item("log", "Log")}${item("goals", "Goals")}</nav>`;
}

function banner() {
  if (!ready || demoOn) return "";
  if (syncError) return `<div class="banner">Shared database error: ${esc(syncError)}. This phone is using its own copy.</div>`;
  if (mode === "local") return `<div class="banner">On this phone only. Open Goals, then Shared database, to connect Surya, Sahi, and Nonu.</div>`;
  return "";
}

function bar(value, goal, color, maxed) {
  const pct = goal ? Math.min(100, (Number(value) / Number(goal)) * 100) : 0;
  const over = maxed && goal && Number(value) > Number(goal);
  return `<div class="bar"><i style="width:${pct}%;background:${over ? "var(--over)" : color}"></i></div>`;
}

function todayView() {
  const entries = orderedEntries(dayEntries());
  const totals = sumEntries(entries);
  const g = goals();
  const meta = dayMeta();
  const groups = mealGroups(entries);
  const { vit, min } = microHits(totals, g);
  const supp = supplementScore();
  const head = groups.map((group) => `<th>${esc(group.meal)}</th>`).join("");
  const row = (label, pick) => {
    const cells = groups.map((group) => `<td>${pick(group.totals)}</td>`).join("");
    return `<tr><td>${label}</td>${cells}<td class="tot">${pick(totals)}</td></tr>`;
  };
  const matrix = entries.length ? `
    <div class="card"><div class="table-wrap"><table>
      <thead><tr><th></th>${head}<th class="tot">Total</th></tr></thead>
      <tbody>
        ${row("Calories", (t) => kcal(t.kcal))}
        ${row("Protein", (t) => `${fmt(t.protein)} g`)}
        ${row("Carbs", (t) => `${fmt(t.carb)} g`)}
        ${row("Fiber", (t) => `${fmt(t.fiber)} g`)}
        ${row("Fat", (t) => `${fmt(t.fat)} g`)}
        ${row("Sugar", (t) => `${fmt(t.sugar)} g`)}
      </tbody>
    </table></div></div>` : "";
  const lines = mealList(entries);
  // Each ring is filled to the share of its line that is reached and takes the colour of its zone: coral
  // short or over, amber at the minimum, sage at the recommended amount. Fiber fills to where it turns
  // green. Sugar and saturated fat fill to the line where they turn red.
  const satFat = satFatLines(g.kcal);
  const fiberLines = { minimum: g.fiberMin, recommended: recommendedFor(person).fiber };
  const fiberTarget = fillLine(fiberLines);
  const ringStat = (value, name, zone, target) => `
      <div class="stat pie-stat"><div><b>${fmt(value)} g</b><em>${name}</em><em>of&nbsp;${fmt(target)}&nbsp;g</em></div>${targetRing(zone, targetShare(value, target), `${name} ${fmt(value)} of ${fmt(target)} grams`)}</div>`;
  const listStat = (key, name, hit, total) => `
      <button type="button" class="link-stat" data-micro-open="${key}" aria-label="${name} ${hit} of ${total} above your minimum. Open the vitamin and mineral charts"><span><b>${hit} / ${total}</b><em>${name}</em></span><span class="stat-expand">${magnifierIcon()}</span></button>`;
  return `
    <div class="top">
      <div>
        <h1>Record</h1>
        <p class="sub">${esc(formatDate(date))}${meta.exercise ? ` · ${esc(meta.exercise)}` : ""}${meta.minutes ? ` · ${fmt(meta.minutes)} min` : ""}${meta.avgHr ? ` · avg HR ${meta.avgHr}` : ""}${meta.steps ? ` · ${Number(meta.steps).toLocaleString("en-US")} steps` : ""} · ${kcal(meta.burned)} kcal burned</p>
      </div>
      <select class="who" id="person">${PEOPLE.map((p) => `<option value="${p.id}" ${p.id === person ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
    </div>
    ${banner()}
    <div class="field"><label class="label" for="date">Date</label><input class="textin" id="date" type="date" value="${esc(date)}"></div>
    ${uncountedNote(meta)}
    ${exerciseBlock(meta)}
    <div class="card">
      <div class="metric"><div class="name">Calories</div><div class="val">${kcal(totals.kcal)} <span>of ${kcal(g.kcal)}</span></div>${bar(totals.kcal, g.kcal, "var(--copper)", true)}</div>
      <div class="metric"><div class="name">Protein</div><div class="val">${fmt(totals.protein)} g <span>of ${fmt(g.protein)} g</span></div>${bar(totals.protein, g.protein, "var(--sage)", false)}</div>
      <div class="metric"><div class="name">Fat</div><div class="val">${fmt(totals.fat)} g <span>of ${fmt(g.fatMax)} g max</span></div>${bar(totals.fat, g.fatMax, "var(--wheat)", true)}<div class="note">${fatNote(totals)}</div></div>
      <div class="metric"><div class="name">Carbohydrate</div><div class="val">${fmt(totals.carb)} g <span>of ${fmt(g.carbMax)} g max</span></div>${bar(totals.carb, g.carbMax, "var(--copper)", true)}<div class="note">${fmt(totals.carbOther)} g other · ${fmt(totals.sugar)} g sugar · ${fmt(totals.fiber)} g fiber</div></div>
      <div class="metric"><div class="name">Supplements</div><div class="val">${supp.goal ? `${supp.pct}%` : "—"} <span>${supp.goal ? `${supp.taken} of ${supp.goal}` : "Set on Goals"}</span></div>${supp.goal ? bar(supp.taken, supp.goal, "var(--sage)", true) : ""}</div>
    </div>
    <div class="stats">
      ${ringStat(totals.sugar, "Sugar", limitZone(totals.sugar, { ideal: sugarIdeal(g.kcal), limit: g.sugarMax }), g.sugarMax)}
      ${ringStat(totals.fiber, "Fiber", targetZone(totals.fiber, fiberLines), fiberTarget)}
      ${ringStat(totals.fatSat, "Sat fat", limitZone(totals.fatSat, satFat), satFat.limit)}
      <div class="stat stack-stat">${listStat("vitamins", "Vitamins", vit, VITAMINS.length)}${listStat("minerals", "Minerals", min, MINERALS.length)}</div>
    </div>
    ${matrix}
    <p class="foods"><strong>Foods · </strong>${entries.length ? esc(foodsText(entries)) : "Nothing logged yet."}</p>
    ${lines ? `<div class="card">${lines}</div>` : `<button class="btn" type="button" data-nav="add">Add a food</button>`}
    ${uncountedTile(meta, entries.length > 0)}`;
}

function mealList(entries) {
  const groups = mealGroups(entries);
  return groups.map((group) => {
    const foods = group.entries.map((entry) => `
      <div class="entry">
        <div>${esc(loggedAmount(entry))} ${esc(entry.name)}
          <div class="hint">${kcal(entry.kcal)} kcal · ${fmt(entry.protein)} g protein</div>
        </div>
        <button type="button" class="x" data-del="${esc(entry.id)}" aria-label="Remove">×</button>
      </div>`).join("");
    return `
      <div class="meal">
        <div class="meal-head">
          <b>${esc(group.meal)}</b>
          <div class="entry-actions">
            <span class="hint">${kcal(group.totals.kcal)} kcal</span>
            <button type="button" class="textbtn" data-meal-edit="${esc(group.meal)}">Edit</button>
          </div>
        </div>
        ${foods}
      </div>`;
  }).join("");
}

function scaleSnapshot(entry, amount) {
  const ratio = Number(amount) / Number(entry.amount);
  const n = (v) => round1((Number(v) || 0) * ratio);
  const micros = {};
  for (const [k, v] of Object.entries(entry.micros || {})) micros[k] = n(v);
  const cholesterolKnown = entry.cholesterolKnown !== false && entry.cholesterol != null && entry.cholesterol !== "";
  return {
    kcal: n(entry.kcal),
    protein: n(entry.protein),
    fatUnsat: n(entry.fatUnsat),
    fatSat: n(entry.fatSat),
    fatSplit: entry.fatSplit !== false,
    carbOther: n(entry.carbOther),
    sugar: n(entry.sugar),
    fiber: n(entry.fiber),
    sugarKnown: entry.sugarKnown !== false,
    cholesterol: cholesterolKnown ? n(entry.cholesterol) : null,
    cholesterolKnown,
    micros,
  };
}

function portionForDraft() {
  const amount = Number(draft.amount);
  if (!(amount > 0)) return null;
  const food = selectedFood();
  if (!food) return null;
  return scaleFood(food, amount, selectedUnit());
}

function linePortion(line) {
  const amount = Number(line.amount);
  if (!(amount > 0)) return null;
  const existing = line.entryId ? state.entries.find((entry) => entry.id === line.entryId) : null;
  if (existing && existing.foodId === line.foodId && existing.unit === line.unit && Number(existing.amount) > 0) {
    return scaleSnapshot(existing, amount);
  }
  const food = currentFoods().find((item) => item.id === line.foodId);
  if (!food) return null;
  return scaleFood(food, amount, line.unit || food.unit);
}

function beginEditMeal(meal) {
  const rows = dayEntries().filter((entry) => entry.meal === meal);
  if (!rows.length) return;
  editingMeal = meal;
  plate = rows.map((entry) => ({
    entryId: entry.id,
    foodId: entry.foodId,
    amount: String(entry.amount),
    unit: entry.unit,
    name: entry.name,
  }));
  draft.meal = meal;
  draft.category = "";
  draft.foodId = "";
  draft.amount = "";
  draft.unit = "";
  draft.foodQuery = "";
  notice = "";
  view = "add";
  render();
}

function fatNote(t) {
  return `${fmt(t.fatUnsat)} g unsaturated · ${fmt(t.fatSat)} g saturated`;
}

function entriesByDate() {
  const byDate = new Map();
  for (const e of state.entries) {
    if (e.person !== person) continue;
    if (!byDate.has(e.date)) byDate.set(e.date, []);
    byDate.get(e.date).push(e);
  }
  return byDate;
}

function activityBurn(iso) {
  const row = state.days.find((day) => day.person === person && day.date === iso);
  return Number(row?.burned) || 0;
}

function monotonePath(points) {
  const n = points.length;
  if (n < 2) return "";
  const dx = [];
  const slope = [];
  const tangent = new Array(n);
  for (let i = 0; i < n - 1; i++) {
    dx[i] = points[i + 1].x - points[i].x;
    slope[i] = (points[i + 1].y - points[i].y) / dx[i];
  }
  tangent[0] = slope[0];
  tangent[n - 1] = slope[n - 2];
  for (let i = 1; i < n - 1; i++) {
    tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  }
  for (let i = 0; i < n - 1; i++) {
    if (slope[i] === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i];
    const b = tangent[i + 1] / slope[i];
    const hypot = a * a + b * b;
    if (hypot > 9) {
      const scale = 3 / Math.sqrt(hypot);
      tangent[i] = scale * a * slope[i];
      tangent[i + 1] = scale * b * slope[i];
    }
  }
  let path = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < n - 1; i++) {
    const span = dx[i];
    const c1x = points[i].x + span / 3;
    const c1y = points[i].y + (tangent[i] * span) / 3;
    const c2x = points[i + 1].x - span / 3;
    const c2y = points[i + 1].y - (tangent[i + 1] * span) / 3;
    path += ` C ${c1x.toFixed(1)} ${c1y.toFixed(1)}, ${c2x.toFixed(1)} ${c2y.toFixed(1)}, ${points[i + 1].x.toFixed(1)} ${points[i + 1].y.toFixed(1)}`;
  }
  return path;
}

function logChartSvg(rows, goal, { wide = false } = {}) {
  if (!rows.length) return "";
  const W = wide ? 720 : 360;
  const H = wide ? 320 : 176;
  const L = wide ? 56 : 48;
  const R = wide ? 16 : 8;
  const T = wide ? 16 : 14;
  const B = wide ? 28 : 22;
  const font = wide ? 13 : 10;
  const values = rows.filter((row) => !row.gap).flatMap((row) => [row.eaten, row.burn]);
  values.push(Number(goal) || 0);
  if (values.length === 1) values.push(0);
  let lo = Math.min(...values);
  let hi = Math.max(...values);
  const pad = Math.max(40, (hi - lo) * 0.18);
  lo = Math.max(0, Math.floor((lo - pad) / 50) * 50);
  hi = Math.ceil((hi + pad) / 50) * 50;
  if (hi <= lo) hi = lo + 200;
  const x = (index) => L + (rows.length === 1 ? (W - L - R) / 2 : (index * (W - L - R)) / (rows.length - 1));
  const y = (value) => T + ((hi - value) / (hi - lo)) * (H - T - B);
  const ticks = [];
  const addTick = (value) => {
    if (ticks.some((tick) => Math.abs(tick - value) < (hi - lo) * 0.12)) return;
    ticks.push(value);
  };
  addTick(goal);
  addTick(hi);
  addTick(lo);
  const grids = ticks.map((tick) => {
    const yy = y(tick).toFixed(1);
    return `<line x1="${L}" y1="${yy}" x2="${W - R}" y2="${yy}" stroke="#31382f"></line><text x="${L - 6}" y="${Number(yy) + 3}" fill="#7d8578" font-size="${font}" text-anchor="end" font-family="Segoe UI, sans-serif">${kcal(tick)}</text>`;
  }).join("");
  const months = new Set(rows.map((row) => row.date.slice(0, 7)));
  const withMonth = months.size > 1 || rows.length > 14;
  const labelAt = rows.length <= 8
    ? rows.map((_, index) => index)
    : [0, 0.25, 0.5, 0.75, 1].map((part) => Math.round(part * (rows.length - 1)));
  const labels = [...new Set(labelAt)].map((index) => {
    const iso = rows[index].date;
    const [, month, day] = iso.split("-").map(Number);
    const text = withMonth
      ? new Date(Number(iso.slice(0, 4)), month - 1, day).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
      : String(day);
    return `<text x="${x(index).toFixed(1)}" y="${H - 6}" fill="#7d8578" font-size="${font}" text-anchor="middle" font-family="Segoe UI, sans-serif">${esc(text)}</text>`;
  }).join("");
  const goalY = y(goal).toFixed(1);
  const goalLine = `<line x1="${L}" y1="${goalY}" x2="${W - R}" y2="${goalY}" stroke="#d7c4a3" stroke-width="1.6" stroke-dasharray="4 3"></line>`;
  const series = (key, color) => {
    const segments = [];
    let current = [];
    rows.forEach((row, index) => {
      if (row.gap || (key === "eaten" && row.uncounted)) {
        if (current.length) segments.push(current);
        current = [];
        return;
      }
      current.push({ x: x(index), y: y(row[key]), date: row.date });
    });
    if (current.length) segments.push(current);
    const paths = segments
      .filter((points) => points.length > 1)
      .map((points) => `<path d="${monotonePath(points)}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"></path>`)
      .join("");
    const dots = segments.flat().map((point) => {
      const visible = `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="${wide ? 4.2 : 2.8}" fill="${color}" pointer-events="none"></circle>`;
      if (wide) return visible;
      return `<circle cx="${point.x.toFixed(1)}" cy="${point.y.toFixed(1)}" r="8" fill="transparent" data-date="${esc(point.date)}"></circle>${visible}`;
    }).join("");
    return paths + dots;
  };
  // An uncounted day keeps a grey ring at the food that was logged and a grey tick on the axis.
  const marks = rows.map((row, index) => (row.uncounted && !row.gap
    ? `<circle cx="${x(index).toFixed(1)}" cy="${y(row.eaten).toFixed(1)}" r="${wide ? 5 : 3.6}" fill="none" stroke="#8a9286" stroke-width="1.6" pointer-events="none"></circle><rect x="${(x(index) - 3).toFixed(1)}" y="${H - B + 2}" width="6" height="3" rx="1" fill="#8a9286"></rect>`
    : "")).join("");
  const plot = W - L - R;
  const guide = wide
    ? `<line id="chart-land-guide" x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="#f4f1e8" stroke-width="1.2" opacity="0" pointer-events="none"></line><rect x="${L}" y="${T}" width="${plot}" height="${H - T - B}" fill="transparent"></rect>`
    : "";
  const id = wide ? ` id="chart-land-svg"` : "";
  const data = wide ? ` data-left="${L}" data-plot="${plot}" data-count="${rows.length}"` : "";
  return `<svg class="chart${wide ? " land" : ""}"${id}${data} viewBox="0 0 ${W} ${H}" role="img" aria-label="Eaten, burned, and calorie goal">${grids}${labels}${goalLine}${series("burn", "#b7c7a4")}${series("eaten", "#e0a15c")}${marks}${guide}</svg>`;
}

function goalDonut(hit, total) {
  const radius = 36;
  const turn = 2 * Math.PI * radius;
  const hitLen = total ? (hit / total) * turn : 0;
  const restLen = turn - hitLen;
  const rings = `
    ${hit < total ? `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="#e07a5f" stroke-width="11" stroke-linecap="butt" stroke-dasharray="${restLen.toFixed(2)} ${turn.toFixed(2)}" stroke-dashoffset="${(-hitLen).toFixed(2)}"></circle>` : ""}
    ${hit > 0 ? `<circle cx="50" cy="50" r="${radius}" fill="none" stroke="#b7c7a4" stroke-width="11" stroke-linecap="butt" stroke-dasharray="${hitLen.toFixed(2)} ${turn.toFixed(2)}"></circle>` : ""}`;
  return `<svg viewBox="0 0 100 100" role="img"><g transform="rotate(-90 50 50)">${rings}</g><text x="50" y="48" text-anchor="middle" fill="#f4f1e8" font-size="13" font-weight="700" font-family="Segoe UI, sans-serif">${hit} of ${total}</text><text x="50" y="62" text-anchor="middle" fill="#7d8578" font-size="9" font-family="Segoe UI, sans-serif">on goal</text></svg>`;
}

function magnifierIcon() {
  return `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2"></circle><path d="M15.2 15.2 L20 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg>`;
}

function magnifierButton(attrs = 'id="chart-expand" aria-label="Open landscape chart"') {
  return `<button type="button" class="iconbtn" ${attrs}>${magnifierIcon()}</button>`;
}

// Vitamins and minerals above the saved minimums. The Record tiles and the CSV count this way.
function microHits(totals, g = goals()) {
  return {
    vit: hitCount(totals, VITAMINS.map(([k]) => k), g.vitamins),
    min: hitCount(totals, MINERALS.map(([k]) => k), g.minerals),
  };
}

// The same count against the recommended amounts, shown inside the popup.
function microRecommended(totals) {
  const recommended = recommendedFor(person);
  const vit = recommendedHits(totals, VITAMINS, recommended);
  const min = recommendedHits(totals, MINERALS, recommended);
  return { vit: vit.hit, vitTotal: vit.total, min: min.hit, minTotal: min.total };
}

const ZONE_COLOR = { short: "var(--over)", low: "var(--amber)", met: "var(--sage)", over: "var(--over)", none: "var(--dim)" };

// The share inside a ring sits in its hole, 23 units wide. A long percentage shrinks to fit the hole, and one
// of six or more characters keeps its size and squeezes its letters instead.
function ringText(percent) {
  if (percent === undefined) return "";
  const value = percent === null ? "–" : `${percent}%`;
  const squeeze = value.length >= 6;
  const size = percent === null ? 10 : squeeze ? 6.4 : Math.min(10, 23 / (String(percent).length * 0.6 + 1));
  const fit = squeeze ? ' textLength="24" lengthAdjust="spacingAndGlyphs"' : "";
  return `<text x="20" y="20" dy=".36em" text-anchor="middle"${fit} style="fill:var(--text);font-size:${size.toFixed(2)};font-weight:700">${value}</text>`;
}

// A doughnut filled to the share of a reference that is reached and coloured by its zone: coral short,
// amber at the minimum, sage at the recommended amount, grey with no recommendation. Past the harmful dose
// the whole ring is coral. An empty ring still shows its state, as a faint full ring.
function targetRing(zone, fill, label, percent) {
  const turn = 2 * Math.PI * 16.5;
  const tint = ZONE_COLOR[zone] || "var(--sage)";
  const share = Math.min(1, Math.max(0, Number(fill) || 0));
  const ring = (stroke, arc = "") => `<circle cx="20" cy="20" r="16.5" fill="none" stroke-width="5.5" style="stroke:${stroke}"${arc}></circle>`;
  const whole = zone === "over" || share >= 1;
  const track = whole ? "" : share > 0 ? ring("var(--track)") : ring(`${tint};stroke-opacity:0.65`);
  const arc = whole
    ? ring(tint)
    : share > 0 ? ring(tint, ` stroke-dasharray="${(share * turn).toFixed(2)} ${turn.toFixed(2)}" transform="rotate(-90 20 20)"`) : "";
  return `<svg class="ring" viewBox="0 0 40 40" role="img" aria-label="${esc(label)}">${track}${arc}${ringText(percent)}</svg>`;
}

// Every vitamin and mineral as its own ring, in the same full-screen popup the log chart uses.
function microPop() {
  const totals = sumEntries(dayEntries());
  const g = goals();
  const recommended = recommendedFor(person);
  const { vit, min } = microHits(totals, g);
  const goal = microRecommended(totals);
  const section = (id, title, list, minimums) => `
        <h2 id="${id}">${title}</h2>
        <div class="micro-grid">${list.map(([key, label, unit]) => {
          const got = Number(totals.micros[key]) || 0;
          const minimum = Number(minimums[key]) || 0;
          const target = Number(recommended[key]) || 0;
          const text = target > 0 ? `${microNum(got)} / ${microNum(target)} ${unit}` : `${microNum(got)} ${unit} · no recommendation`;
          const zone = target > 0
            ? targetZone(got, { minimum, recommended: target, harmful: Number(HARMFUL[key]) || 0 })
            : "none";
          const percent = ringPercent(got, target);
          return `<div class="micro">${targetRing(zone, targetShare(got, fillLine({ minimum, recommended: target })), `${label} ${text}${percent === null ? "" : `, ${percent} percent`}`, percent)}<b>${label}</b><span>${text}</span></div>`;
        }).join("")}</div>`;
  return `
    <div class="chart-pop" id="micro-pop">
      <div class="chart-pop-stage micro-stage">
        <div class="chart-pop-head">
          <div class="micro-title"><b>${esc(formatDate(date))} · ${esc(personName())}</b><span>Above minimum: vitamins ${vit}/${VITAMINS.length}, minerals ${min}/${MINERALS.length}</span><span>At recommended: vitamins ${goal.vit}/${goal.vitTotal}, minerals ${goal.min}/${goal.minTotal}</span></div>
          <button type="button" class="textbtn" id="micro-close">Close</button>
        </div>
        <div class="micro-body">
          <p class="hint zone-key"><span><i style="background:var(--sage)"></i>Recommended amount reached</span><span><i style="background:var(--amber)"></i>Minimum met</span><span><i style="background:var(--over)"></i>Short, or a full ring past the harmful dose</span></p>
          ${section("micro-vitamins", "Vitamins", VITAMINS, g.vitamins)}
          ${section("micro-minerals", "Minerals", MINERALS, g.minerals)}
        </div>
      </div>
    </div>`;
}

function logVisual(byDate, loggedAsc) {
  const g = goals();
  const rest = Number(g.restingBurn) || 0;
  const calendar = logChartDates(loggedAsc, { custom: logRangeCustom, from: logFrom, to: logTo, end: todayISO() });
  const rows = calendar.map((iso) => {
    const entries = byDate.get(iso);
    if (!entries) return { date: iso, gap: true, uncounted: "" };
    const totals = sumEntries(entries);
    const day = state.days.find((item) => item.person === person && item.date === iso);
    return { date: iso, gap: false, uncounted: dayUncounted(day?.uncounted), totals, eaten: totals.kcal, burn: chartBurn(activityBurn(iso), rest) };
  });
  chartRows = rows;
  const logged = rows.filter((row) => !row.gap);
  // Food averages read the counted days. An uncounted day keeps its place in the burned average.
  const counted = logged.filter(foodCounted);
  const anyUncounted = logged.some((row) => row.uncounted);
  const rangeHint = logRangeCustom
    ? "This chart uses Start and End."
    : "Last 7 days. Change Start or End to chart that range.";
  const burnHint = rest > 0 ? ` Burned includes ${kcal(rest)} kcal resting.` : "";
  if (!rows.length) {
    return `<p class="hint">${esc(logRangeCustom && logFrom > logTo ? "Put the earlier day in Start." : "No days in this chart.")}</p>`;
  }
  if (!logged.length) {
    return `
      <h2>Calories</h2>
      <div class="card">
        <div class="legend-row"><span><i style="background:#e0a15c"></i>Eaten</span><span><i style="background:#b7c7a4"></i>Burned</span><span><i class="dash"></i>Goal ${kcal(g.kcal)}</span>${magnifierButton()}</div>
        ${logChartSvg(rows, g.kcal)}
        <p class="hint">${esc(rangeHint + burnHint)} These days have no food, so there is no average.</p>
      </div>`;
  }
  const mean = (pick) => meanLogged(counted, pick);
  const meanBurn = meanLogged(logged, (row) => row.burn);
  const limitBar = (value, limit, color, mode) => {
    const amount = Number(value) || 0;
    const cap = Number(limit) || 0;
    const over = mode === "max" ? cap && amount > cap : mode === "under" ? cap && amount >= cap : false;
    const pct = cap ? Math.min(100, (amount / cap) * 100) : 0;
    return `<div class="bar"><i style="width:${pct}%;background:${over ? "var(--over)" : color}"></i></div>`;
  };
  const averages = [
    ["Calories", `${kcal(mean((row) => row.eaten))}`, `of ${kcal(g.kcal)}`, limitBar(mean((row) => row.eaten), g.kcal, "var(--copper)", "max")],
    ["Burned", `${kcal(meanBurn)}`, rest > 0 ? "with resting" : "activity", limitBar(meanBurn, g.kcal, "var(--sage)", "show")],
    ["Protein", `${fmt(mean((row) => row.totals.protein))} g`, `of ${fmt(g.protein)} g`, limitBar(mean((row) => row.totals.protein), g.protein, "var(--sage)", "min")],
    ["Fat", `${fmt(mean((row) => row.totals.fat))} g`, `of ${fmt(g.fatMax)} g max`, limitBar(mean((row) => row.totals.fat), g.fatMax, "var(--wheat)", "max")],
    ["Carbs", `${fmt(mean((row) => row.totals.carb))} g`, `of ${fmt(g.carbMax)} g max`, limitBar(mean((row) => row.totals.carb), g.carbMax, "var(--sage)", "max")],
    ["Sugar", `${fmt(mean((row) => row.totals.sugar))} g`, `under ${fmt(g.sugarMax)} g`, limitBar(mean((row) => row.totals.sugar), g.sugarMax, "var(--copper)", "under")],
    ["Fiber", `${fmt(mean((row) => row.totals.fiber))} g`, `of ${fmt(g.fiberMin)} g`, limitBar(mean((row) => row.totals.fiber), g.fiberMin, "var(--sage)", "min")],
  ].filter((row) => counted.length || row[0] === "Burned").map(([name, value, note, barHtml]) => `<div class="metric"><div class="name">${name}</div><div class="val">${value} <span>${note}</span></div>${barHtml}</div>`).join("");
  const pieKinds = [
    ["kcal", "Calories", "at or under the calorie goal", "over the calorie goal"],
    ["protein", "Protein", "at the protein minimum", "under the protein minimum"],
    ["fat", "Fat", "at or under the fat maximum", "over the fat maximum"],
    ["carb", "Carbs", "at or under the carb maximum", "over the carb maximum"],
    ["sugar", "Sugar", "under the sugar maximum", "at or over the sugar maximum"],
    ["fiber", "Fiber", "at the fiber minimum", "under the fiber minimum"],
  ];
  // A range where every day with food is uncounted has no day for the goal pies.
  const pies = counted.length ? pieKinds.map(([kind, name, yes, no]) => {
    const hit = counted.filter((row) => onGoal(kind, row.totals, g)).length;
    return `<div class="pie">${goalDonut(hit, counted.length)}<b>${name}</b><span>${hit} days ${yes}</span><span>${counted.length - hit} days ${no}</span></div>`;
  }).join("") : "";
  return `
    <h2>Calories</h2>
    <div class="card">
      <div class="legend-row"><span><i style="background:#e0a15c"></i>Eaten</span><span><i style="background:#b7c7a4"></i>Burned</span><span><i class="dash"></i>Goal ${kcal(g.kcal)}</span>${magnifierButton()}</div>
      ${logChartSvg(rows, g.kcal)}
      <p class="hint">${esc(rangeHint + burnHint)} ${!counted.length ? "Every day with food here is uncounted, so there is no food average." : anyUncounted ? "Days with no food and uncounted days are left out of the food averages." : "Days with no food are left out of the averages."}</p>
      ${averages}
    </div>
    ${pies ? `<h2>Days on goal</h2>
    <div class="pie-grid">${pies}</div>
    <p class="hint">Sage met the goal. Coral missed it. ${anyUncounted ? "A day with no food or an uncounted day is left out." : "A day with no food is left out."}</p>` : ""}`;
}

function landscapePop() {
  const rows = chartRows;
  if (!rows.length) return "";
  const [lo, hi] = chartSlice(rows.length, chartLo, chartHi < 0 ? rows.length - 1 : chartHi);
  chartLo = lo;
  chartHi = hi;
  const slice = rows.slice(lo, hi + 1);
  const g = goals();
  const rotate = window.innerHeight > window.innerWidth;
  const fromLabel = formatDate(slice[0].date);
  const toLabel = formatDate(slice[slice.length - 1].date);
  const max = Math.max(1, rows.length - 1);
  const leftPct = (lo / max) * 100;
  const endPct = (hi / max) * 100;
  paintedLo = lo;
  paintedHi = hi;
  return `
    <div class="chart-pop${rotate ? " rotate" : ""}" id="chart-pop">
      <div class="chart-pop-stage">
        <div class="chart-pop-head">
          <div class="legend-row"><span><i style="background:#e0a15c"></i>Eaten</span><span><i style="background:#b7c7a4"></i>Burned</span><span><i class="dash"></i>Goal ${kcal(g.kcal)}</span></div>
          <button type="button" class="textbtn" id="chart-close">Close</button>
        </div>
        <div class="chart-readout" id="chart-readout"><b>Touch a day</b><span>The date, eaten, and burned show here.</span></div>
        ${logChartSvg(slice, g.kcal, { wide: true })}
        <div class="slice" id="chart-slice">
          <div class="slice-track"></div>
          <div class="slice-span" id="chart-slice-span" style="left:${leftPct}%;width:${endPct - leftPct}%"></div>
          <button type="button" class="slice-handle" id="chart-slice-a" data-slice="a" style="left:${leftPct}%" aria-label="First day of the slice"></button>
          <button type="button" class="slice-handle" id="chart-slice-b" data-slice="b" style="left:${endPct}%" aria-label="Last day of the slice"></button>
          <svg class="slice-map" id="chart-slice-svg" viewBox="0 0 100 44" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="44" fill="none"></rect></svg>
        </div>
        <p class="hint" id="chart-slice-label">${esc(fromLabel)} – ${esc(toLabel)}. Drag either handle to zoom.</p>
      </div>
    </div>`;
}

function sliceFraction(e) {
  const svg = document.getElementById("chart-slice-svg");
  if (!svg) return null;
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return null;
  const local = pt.matrixTransform(ctm.inverse());
  const width = svg.viewBox.baseVal.width || 100;
  return Math.min(1, Math.max(0, local.x / width));
}

function applyChartSlice(activeFraction) {
  if (!chartRows.length) return;
  const max = Math.max(1, chartRows.length - 1);
  const [lo, hi] = chartSlice(chartRows.length, chartLo, chartHi < 0 ? chartRows.length - 1 : chartHi);
  chartLo = lo;
  chartHi = hi;
  if (lo !== paintedLo || hi !== paintedHi) {
    paintedLo = lo;
    paintedHi = hi;
    const slice = chartRows.slice(lo, hi + 1);
    const svg = document.getElementById("chart-land-svg");
    if (svg) svg.outerHTML = logChartSvg(slice, goals().kcal, { wide: true });
    const label = document.getElementById("chart-slice-label");
    if (label) label.textContent = `${formatDate(slice[0].date)} – ${formatDate(slice[slice.length - 1].date)}. Drag either handle to zoom.`;
    const readout = document.getElementById("chart-readout");
    if (readout) readout.innerHTML = "<b>Touch a day</b><span>The date, eaten, and burned show here.</span>";
  }
  const a = document.getElementById("chart-slice-a");
  const b = document.getElementById("chart-slice-b");
  let aPct = (lo / max) * 100;
  let bPct = (hi / max) * 100;
  if (activeFraction != null && sliceDrag === "a") aPct = activeFraction * 100;
  if (activeFraction != null && sliceDrag === "b") bPct = activeFraction * 100;
  if (a) {
    a.style.left = `${aPct}%`;
    a.style.zIndex = sliceDrag === "a" ? "2" : "1";
  }
  if (b) {
    b.style.left = `${bPct}%`;
    b.style.zIndex = sliceDrag === "b" ? "2" : "1";
  }
  const span = document.getElementById("chart-slice-span");
  if (span) {
    const left = Math.min(aPct, bPct);
    span.style.left = `${left}%`;
    span.style.width = `${Math.max(0, Math.max(aPct, bPct) - left)}%`;
  }
}

function moveSlice(e) {
  const fraction = sliceFraction(e);
  if (fraction == null || !chartRows.length || !sliceDrag) return;
  const max = Math.max(0, chartRows.length - 1);
  const index = Math.round(fraction * max);
  let lo = chartLo;
  let hi = chartHi < 0 ? max : chartHi;
  if (sliceDrag === "a") lo = index;
  else hi = index;
  if (lo > hi) sliceDrag = sliceDrag === "a" ? "b" : "a";
  const next = chartSlice(chartRows.length, lo, hi);
  chartLo = next[0];
  chartHi = next[1];
  applyChartSlice(fraction);
}

function onSlicePointer(e) {
  if (!chartOpen) return;
  if (e.type === "pointerdown") {
    const handle = e.target.closest && e.target.closest("[data-slice]");
    if (!handle) return;
    sliceDrag = handle.dataset.slice;
    try { handle.setPointerCapture(e.pointerId); } catch { /* already released */ }
    e.preventDefault();
    moveSlice(e);
    return;
  }
  if (!sliceDrag) return;
  if (e.type === "pointerup" || e.type === "pointercancel") {
    sliceDrag = "";
    applyChartSlice(null);
    return;
  }
  moveSlice(e);
}

function onSliceKey(e) {
  const handle = e.target.closest && e.target.closest("[data-slice]");
  if (!handle || !chartOpen) return false;
  const dir = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
  if (!dir) return false;
  e.preventDefault();
  if (handle.dataset.slice === "a") chartLo += dir;
  else chartHi += dir;
  applyChartSlice(null);
  return true;
}

function updateChartReadout(svg, e) {
  const pt = svg.createSVGPoint();
  pt.x = e.clientX;
  pt.y = e.clientY;
  const ctm = svg.getScreenCTM();
  if (!ctm) return;
  const local = pt.matrixTransform(ctm.inverse());
  const index = nearestChartIndex(local.x, svg.dataset.left, svg.dataset.plot, svg.dataset.count);
  const slice = chartRows.slice(chartLo, chartHi + 1);
  const row = slice[index];
  if (!row) return;
  const n = slice.length;
  const left = Number(svg.dataset.left) || 0;
  const plot = Number(svg.dataset.plot) || 0;
  const x = n <= 1 ? left + plot / 2 : left + (index * plot) / (n - 1);
  const guide = document.getElementById("chart-land-guide");
  if (guide) {
    guide.setAttribute("x1", x.toFixed(1));
    guide.setAttribute("x2", x.toFixed(1));
    guide.setAttribute("opacity", "0.9");
  }
  const readout = document.getElementById("chart-readout");
  if (!readout) return;
  const rest = Number(goals().restingBurn) || 0;
  let eaten = `${kcal(row.eaten)} kcal`;
  let burn = `${kcal(row.burn)} kcal`;
  if (row.gap) {
    const activity = activityBurn(row.date);
    eaten = "No food";
    burn = activity ? `${kcal(chartBurn(activity, rest))} kcal` : "—";
  }
  readout.innerHTML = `<b>${esc(formatDate(row.date))}</b><span><i class="eaten"></i>Eaten ${esc(eaten)}</span><span><i class="burned"></i>Burned ${esc(burn)}</span>`;
}

function onChartPointer(e) {
  const svg = document.getElementById("chart-land-svg");
  if (!svg || !chartOpen) return;
  const onSvg = e.target.closest && e.target.closest("#chart-land-svg");
  if (e.type === "pointerdown") {
    if (!onSvg) return;
    try { svg.setPointerCapture(e.pointerId); } catch { /* already released */ }
  } else if (!onSvg && !(svg.hasPointerCapture && svg.hasPointerCapture(e.pointerId))) {
    return;
  }
  updateChartReadout(svg, e);
}

function dayButton(d, entries) {
  const t = sumEntries(entries);
  const day = state.days.find((item) => item.person === person && item.date === d);
  const tag = dayUncounted(day?.uncounted) ? `<em class="tag-uncounted">uncounted</em>` : "";
  return `<button type="button" class="dayrow" data-date="${esc(d)}"><b>${esc(formatDate(d))}${tag}</b><span>${kcal(t.kcal)} kcal · ${fmt(t.protein)} g protein · ${fmt(t.fat)} g fat · ${fmt(t.carb)} g carbs</span></button>`;
}

function logView() {
  const byDate = entriesByDate();
  // A marked day shows in the chart and the list even when it holds no food.
  for (const day of state.days) {
    if (day.person === person && dayUncounted(day.uncounted) && !byDate.has(day.date)) byDate.set(day.date, []);
  }
  const dates = [...byDate.keys()].sort().reverse();
  const loggedAsc = [...dates].reverse();
  if (dates.length) {
    if (!logFrom) logFrom = dates[dates.length - 1];
    if (!logTo) logTo = dates[0];
  }
  const readyRange = logFrom && logTo && logFrom <= logTo;
  const ranged = readyRange ? dates.filter((d) => d >= logFrom && d <= logTo) : [];
  const rangeRows = ranged.map((d) => dayButton(d, byDate.get(d))).join("");
  const rangeNote = !dates.length
    ? "Nothing logged yet."
    : !logFrom || !logTo
      ? "Choose a start and an end."
      : logFrom > logTo
        ? "Put the earlier day in Start."
        : ranged.length ? "" : "No days in that range.";
  return `
    <div class="top">
      <div>
        <h1>Log</h1>
        <p class="sub">${esc(personName())}</p>
      </div>
      <select class="who" id="person">${PEOPLE.map((p) => `<option value="${p.id}" ${p.id === person ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select>
    </div>
    <button class="textbtn centerlink" type="button" id="download">Download ${esc(personName())}'s log</button>
    <h2>Between dates</h2>
    <div class="pair">
      <div class="field"><label class="label" for="log-from">Start</label><input class="textin" id="log-from" type="date" value="${esc(logFrom)}"></div>
      <div class="field"><label class="label" for="log-to">End</label><input class="textin" id="log-to" type="date" value="${esc(logTo)}"></div>
    </div>
    ${logVisual(byDate, loggedAsc)}
    ${rangeRows ? `<div class="card log-card"><div class="log-days">${rangeRows}</div></div>` : `<p class="hint">${esc(rangeNote)}</p>`}
    <button class="textbtn centerlink" type="button" id="download-range">Download this range</button>`;
}

function foodMatches() {
  const q = (draft.foodQuery || "").trim().toLowerCase();
  if (!q) return [];
  return currentFoods()
    .filter((food) => food.name.toLowerCase().includes(q) || food.category.toLowerCase().includes(q))
    .filter((food) => !isTrigger(food))
    .sort((a, b) => a.name.localeCompare(b.name))
    .slice(0, 8);
}

function plateBlock() {
  if (!plate.length) return "";
  const rows = plate.map((line, index) => {
    const food = currentFoods().find((item) => item.id === line.foodId);
    const name = food?.name || line.name || "Food";
    const portion = linePortion(line);
    return `
      <div class="entry">
        <div class="plate-line"><b>${esc(name)}</b>
          <div class="amount"><input id="plate-amount-${index}" data-plate-amount="${index}" inputmode="decimal" value="${esc(line.amount)}" aria-label="Amount of ${esc(name)}"><span class="unit">${esc(unitWord(line.unit))}</span></div>
          <div class="hint">${portion ? `${kcal(portion.kcal)} kcal · ${fmt(portion.protein)} g protein` : "Amount is empty"}</div>
        </div>
        <button type="button" class="x" data-plate="${index}" aria-label="Remove">×</button>
      </div>`;
  }).join("");
  return `<div class="card"><div class="label">This meal</div>${rows}</div>`;
}

function addView() {
  const editing = !!editingMeal;
  const food = selectedFood();
  const unit = selectedUnit();
  const cats = categories();
  const list = foodsInCategory();
  const canGrams = food && food.servingGrams;
  const portion = portionForDraft();
  const matches = foodMatches();
  const countLabel = `${plate.length} ${plate.length === 1 ? "food" : "foods"}`;
  return `
    <div class="top"><div><h1>${editing ? "Edit" : "Add"}</h1><p class="sub">${esc(formatDate(date))} · ${editing ? `Editing ${esc(draft.meal)} · ${countLabel}` : esc(personName())}</p></div></div>
    <div class="field"><div class="label">Meal</div><div class="segs">${MEALS.map((m) => `<button type="button" class="seg ${draft.meal === m ? "on" : ""}" data-meal="${esc(m)}">${esc(m)}</button>`).join("")}</div></div>
    <div class="field">
      <label class="label" for="plate-line">Describe the plate</label>
      <div class="voicewrap">
        <input class="textin" id="plate-line" value="${esc(plateLine)}" placeholder="2 eggs, 15 g chia, coffee" autocomplete="off" aria-describedby="plate-hint">
        ${micButton()}
      </div>
      <button class="btn secondary" type="button" id="read-plate" ${plateReading ? "disabled" : ""}>Read this line</button>
      <p class="hint" id="plate-hint">${esc(plateNote || (speechSupported() ? "Tap the microphone and say the meal, or type it. Listening stops by itself after a 3 second pause." : "One tap matches this line to foods on the menu. Typing a trigger's name adds its foods."))}</p>
    </div>
    ${plateBlock()}
    <div class="field"><label class="label" for="food-query">Search</label>
      <input class="textin" id="food-query" value="${esc(draft.foodQuery || "")}" placeholder="Search your dishes" autocomplete="off">
    </div>
    ${matches.map((item) => `<button type="button" class="result" data-food="${esc(item.id)}"><b>${esc(item.name)}</b><span>${esc(item.category)} · ${esc(item.servingLabel)} · ${kcal(item.kcal)} kcal</span></button>`).join("")}
    <div class="field"><label class="label" for="category">Category</label>
      <select class="select" id="category"><option value="">Choose</option>${cats.map((c) => `<option ${c === draft.category ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>
    </div>
    <div class="field"><label class="label" for="food">Food</label>
      <select class="select" id="food" ${draft.category ? "" : "disabled"}><option value="">Choose</option>${list.map((f) => `<option value="${esc(f.id)}" ${f.id === draft.foodId ? "selected" : ""}>${esc(f.name)}</option>`).join("")}</select>
    </div>
    <div class="field"><label class="label" for="amount">Amount eaten</label>
      <div class="amount"><input id="amount" inputmode="decimal" value="${esc(draft.amount)}" placeholder="0"><span class="unit">${unitWord(unit)}</span></div>
      <p class="hint">${food ? `Numbers are for ${esc(foodReferenceLabel(food))}. This amount is scaled from that.` : "Search, or choose a category and a food."} ${food?.unit === "count" && canGrams ? "You can switch to grams." : ""}</p>
      ${food?.unit === "count" && canGrams ? `<button type="button" class="textbtn" id="unit-toggle">Use ${unit === "count" ? "grams" : "count"} instead</button>` : ""}
    </div>
    <div class="card" id="portion">${portionHTML(portion)}</div>
    <button class="btn secondary" type="button" id="add-another">Add another food</button>
    <button class="btn" type="button" id="save-entry">${editing ? "Save changes" : "Add to today"}</button>
    <button class="centerlink textbtn" type="button" data-nav="search">Food not in the list</button>
    ${editing ? `<button class="centerlink textbtn" type="button" id="cancel-edit">Cancel</button>` : supplementBlock()}`;
}

const MIC_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="23"/><line x1="8" y1="23" x2="16" y2="23"/><line class="slash" x1="3" y1="3" x2="21" y2="21"/></svg>`;

// The microphone in the plate line uses the speech service of the browser. Listening starts only from a touch
// of its button, and ends at a pause, a second touch, or leaving the Add screen. Nothing starts it by itself.
function speechSupported() {
  return Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// The language the microphone listens for. It is a setting of this phone, so everyone using the phone shares it.
function speechLanguage() {
  const saved = localStorage.getItem("diet-log-speech-lang") ?? "en-IN";
  return SPEECH_LANGUAGES.some(([code]) => code === saved) ? saved : "en-IN";
}

// Red is idle and ready, green is listening, grey with a line is a browser without speech.
function micButton() {
  if (!speechSupported()) {
    return `<button class="mic off" type="button" aria-label="Speech is not available in this browser" disabled>${MIC_ICON}</button>`;
  }
  return `<button class="mic${listening ? " on" : ""}" type="button" id="plate-mic" aria-label="${listening ? "Stop listening" : "Speak the plate"}" aria-pressed="${listening}">${MIC_ICON}</button>`;
}

// A touch of the microphone button starts the listening or stops it. This is the only place it starts.
function toggleSpeech() {
  if (listening) stopSpeech();
  else startSpeech();
}

function startSpeech() {
  const Engine = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Engine || listening) return;
  const recognition = new Engine();
  recognition.lang = speechLanguage();
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onresult = (event) => {
    for (let at = event.resultIndex; at < event.results.length; at += 1) {
      const transcript = event.results[at][0]?.transcript || "";
      if (event.results[at].isFinal) {
        speechFinal = joinedWords(speechFinal, transcript);
        speechInterim = "";
      } else {
        speechInterim = transcript;
      }
    }
    speechShow();
    armSpeechPause();
  };
  recognition.onerror = (event) => { speechError = String(event?.error || ""); };
  recognition.onend = () => finishSpeech();
  speechBase = (document.getElementById("plate-line")?.value ?? plateLine).replace(/\s+$/, "");
  speechFinal = "";
  speechInterim = "";
  speechError = "";
  recognizer = recognition;
  listening = true;
  plateNote = "Listening… tap again to stop.";
  let began = true;
  try {
    recognition.start();
  } catch {
    began = false;
    speechError = "start";
  }
  if (!began) stopSpeech(false);
  render();
}

// The words of one result joined to the words before them, with a space where the speech service left none.
function joinedWords(before, next) {
  if (!before || !next) return `${before}${next}`;
  return /\s$/.test(before) || /^\s/.test(next) ? `${before}${next}` : `${before} ${next}`;
}

// The words so far go into the line as they arrive, after the text that was there before.
function speechShow() {
  const heard = joinedWords(speechFinal, speechInterim).replace(/^\s+/, "");
  plateLine = heard ? `${speechBase}${speechBase ? " " : ""}${heard}` : speechBase;
  const input = document.getElementById("plate-line");
  if (input && input.value !== plateLine) input.value = plateLine;
}

// Three seconds without a new word end the listening.
function armSpeechPause() {
  clearTimeout(speechPause);
  speechPause = setTimeout(() => stopSpeech(), SPEECH_PAUSE_MS);
}

// Ends the listening at once and drops the recognizer. The page is drawn again unless a drawing is on its way.
// Leaving the screen or going out of sight is a quiet stop: no words were expected to end it.
function stopSpeech(drawAgain = true, quiet = false) {
  const recognition = recognizer;
  recognizer = null;
  if (recognition) {
    recognition.onresult = null;
    recognition.onerror = null;
    recognition.onend = null;
    try { recognition.abort(); } catch { /* it has already ended */ }
  }
  finishSpeech(drawAgain, quiet);
}

// The microphone is off. The next start needs a new touch of its button.
function finishSpeech(drawAgain = true, quiet = false) {
  clearTimeout(speechPause);
  speechPause = 0;
  if (!listening) return;
  listening = false;
  recognizer = null;
  speechFinal = joinedWords(speechFinal, speechInterim);
  speechInterim = "";
  speechShow();
  const clean = !speechError || speechError === "aborted";
  plateNote = !clean ? speechMessage(speechError) : (quiet || speechFinal.trim()) ? "" : "Nothing heard. Tap the microphone and speak.";
  if (drawAgain) render();
}

function speechMessage(error) {
  if (error === "not-allowed" || error === "service-not-allowed") return "The microphone is off for this app. Allow it in the browser or phone settings, then tap again.";
  if (error === "no-speech") return "Nothing heard. Tap the microphone and speak.";
  if (error === "network") return "Speech needs a connection. Check the network and tap again.";
  if (error === "audio-capture") return "No microphone was found.";
  return "Speech did not work. Tap the microphone and try again.";
}

// The app out of sight takes the microphone off, the button shows it, and it stays off.
function speechHidden(hidden) {
  if (hidden) stopSpeech(true, true);
}

function speechSection() {
  if (!speechSupported()) return "";
  const current = speechLanguage();
  return `
    <h2>Speech</h2>
    <div class="field"><label class="label" for="speech-lang">Microphone language</label>
      <select class="select" id="speech-lang">${SPEECH_LANGUAGES.map(([code, label]) => `<option value="${code}" ${code === current ? "selected" : ""}>${label}</option>`).join("")}</select>
      <p class="hint">The language the microphone button on the Add screen listens for. It is a setting of this phone.</p>
    </div>`;
}

function portionHTML(portion) {
  if (!portion) return `<div class="hint">The portion appears here before you add it.</div>`;
  return `
    <div class="label">This portion</div>
    <div class="portion" style="margin-top:8px">
      <div><b>${kcal(portion.kcal)}</b><span>kcal</span></div>
      <div><b>${fmt(portion.protein)} g</b><span>protein</span></div>
      <div><b>${fmt(fatTotal(portion))} g</b><span>fat</span></div>
      <div><b>${fmt(carbTotal(portion))} g</b><span>carbohydrate</span></div>
      <div><b>${fmt(portion.sugar)} g</b><span>sugar</span></div>
      <div><b>${fmt(portion.fiber)} g</b><span>fiber</span></div>
      ${portion.cholesterolKnown ? `<div><b>${fmt(portion.cholesterol)} mg</b><span>cholesterol</span></div>` : ""}
    </div>`;
}

function exerciseEditor() {
  const rows = exerciseSets().map((name, index) => `
    <div class="exercise-row">
      <input class="textin" data-exercise-name="${index}" value="${esc(name)}" aria-label="Exercise set ${index + 1}">
      <button type="button" class="textbtn" data-exercise-remove="${index}">Remove</button>
    </div>`).join("");
  return `
    <h2>Exercise sets</h2>
    <p class="hint">These are the choices on Record. A name containing "walk" or "hik" is paid by its steps, and its average heart rate adds for hills. Any other name uses the gym rate, which an easy average heart rate lowers.</p>
    <div class="card">${rows || `<p class="hint">None yet.</p>`}
      <div class="field"><label class="label" for="exercise-add-name">Add</label><input class="textin" id="exercise-add-name" placeholder="Legs"></div>
      <button class="btn secondary" type="button" id="exercise-add">Add exercise</button>
    </div>`;
}

// The day's mark on Record. A marked day says why its food is left out and offers to count it again.
function uncountedNote(meta) {
  const mark = dayUncounted(meta.uncounted);
  if (!mark) return "";
  return `<p class="day-note" id="uncounted-note"><b>Uncounted day</b> · ${mark === "rest" ? "the rest of this day" : "the whole day"}. Its food is left out of your averages. <button type="button" class="textbtn" id="uncounted-clear" data-uncounted="">Count this day</button></p>`;
}

// The box at the end of Record that marks the day. A day with anything logged offers the rest of the day and
// a day with nothing logged offers the whole day. A marked day keeps the box there with a tick, so the tap
// that marked the day gets its answer where it landed, and a tap on the tick counts the day again.
function uncountedTile(meta, logged) {
  const mark = dayUncounted(meta.uncounted);
  const rest = mark ? mark === "rest" : Boolean(logged);
  const label = mark ? (rest ? "Rest of day uncounted" : "Day uncounted") : (rest ? "Skip rest of day" : "Skip whole day");
  const next = mark ? "" : rest ? "rest" : "day";
  return `<div class="skip-day">
      <span class="skip-label">Uncounted day</span>
      <button class="skip-tile${mark ? " done" : ""}" type="button" id="uncounted-tile" data-uncounted="${next}" aria-pressed="${mark ? "true" : "false"}">${mark ? tickIcon() : calendarIcon(rest)}<span>${label}</span></button>
    </div>`;
}

// A calendar with a cross for the whole day, and a calendar cut from corner to corner with the cross on its
// lower half for the rest of the day.
function calendarIcon(rest) {
  const frame = '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"></rect><path d="M3.5 9.5h17"></path><path d="M8 3v3.5M16 3v3.5"></path>';
  const cross = 'stroke="var(--over)" stroke-width="2"';
  const mark = rest
    ? `<path d="M20.5 9.5L4.8 19.7"></path><path d="M7.5 13h.01M11 13h.01M7.5 16.5h.01" stroke-width="2.4"></path><path d="M13.8 15.6l3.4 2.8M17.2 15.6l-3.4 2.8" ${cross}></path>`
    : `<path d="M8.6 12.3l6.8 5.4M15.4 12.3l-6.8 5.4" ${cross}></path>`;
  return `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${frame}${mark}</svg>`;
}

// The tick that answers a tap on the box.
function tickIcon() {
  return `<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 12.5l5 5L19.5 7"></path></svg>`;
}

// Sets or clears the day's mark on its day record and sends it. When the tap came from the box, the box stays
// where the finger left it, though the note under the Date field moves the rest of the page.
function saveDayMark(mark, fromBox) {
  const before = fromBox ? document.querySelector("#uncounted-tile")?.getBoundingClientRect().top : null;
  const index = state.days.findIndex((d) => d.person === person && d.date === date);
  const existing = state.days[index]
    || { person, date, exercise: "", burned: 0, steps: 0, minutes: 0, weight: 0, avgHr: 0 };
  const day = { ...existing, uncounted: mark };
  if (index >= 0) state.days[index] = day;
  else state.days.push(day);
  persist();
  queueDayPush(day);
  render();
  const after = document.querySelector("#uncounted-tile")?.getBoundingClientRect().top;
  if (before != null && after != null) window.scrollBy(0, after - before);
}

function exerciseBlock(meta) {
  const names = exerciseSets();
  const selected = meta.exercise || "";
  const options = names.map((name) => `<option value="${esc(name)}" ${name === selected ? "selected" : ""}>${esc(name)}</option>`).join("");
  const extra = selected && !names.includes(selected) ? `<option value="${esc(selected)}" selected>${esc(selected)}</option>` : "";
  return `
    <div class="field">
      <label class="label" for="exercise">Exercise set</label>
      <div class="pair">
        <select class="select" id="exercise">
          <option value="" ${selected ? "" : "selected"}>Choose</option>
          ${options}
          ${extra}
        </select>
        <input class="textin" id="minutes" inputmode="numeric" value="${meta.minutes || ""}" placeholder="Minutes" aria-label="Exercise minutes">
      </div>
    </div>
    <div class="pair">
      <div class="field"><label class="label" for="avg-hr">Avg heart rate</label><input class="textin" id="avg-hr" inputmode="numeric" value="${meta.avgHr || ""}" placeholder="Optional" aria-label="Average heart rate of the exercise set"></div>
      <div class="field"><label class="label" for="steps">Steps</label><input class="textin" id="steps" inputmode="numeric" value="${meta.steps || ""}" placeholder="0"></div>
    </div>
    <div class="field"><label class="label" for="weight">Weight</label>
      <div class="amount"><input id="weight" inputmode="decimal" value="${meta.weight || ""}" placeholder="0" aria-label="Weight in kilograms"><span class="unit">kg</span></div>
    </div>
    <div class="field"><label class="label" for="burned">Calories</label><input class="textin" id="burned" inputmode="decimal" value="${meta.burned || ""}" placeholder="0">
      <p class="hint">Steps add 24 kcal per 1,000. An exercise adds 4.4 kcal a minute, and its average heart rate lowers that to 4.1 (110 to 129) or 3.2 (under 110). A walk or hike is paid by its steps, and a pulse above 120 adds for hills. Edit the number if the guess is off.</p>
    </div>`;
}

function loggedAmount(entry) {
  if (entry.unit === "count") return `${fmt(entry.amount)} count`;
  if (entry.unit === "ml") return `${fmt(entry.amount)} ml`;
  return `${fmt(entry.amount)} g`;
}

function unitWord(unit) {
  if (unit === "count") return "count";
  if (unit === "ml") return "ml";
  return "grams";
}

function trimNum(n) {
  const r = round1(Number(n) || 0);
  return Number.isInteger(r) ? String(r) : String(r);
}

function categoryChoices(selected, isNew) {
  const options = categories().map((c) => `<option value="${esc(c)}" ${!isNew && c === selected ? "selected" : ""}>${esc(c)}</option>`).join("");
  return `
    <div class="field">
      <label class="label" for="nf-cat">Category</label>
      <select class="select" id="nf-cat">
        <option value="" ${!selected && !isNew ? "selected" : ""}>Choose</option>
        ${options}
        <option value="__new__" ${isNew ? "selected" : ""}>New category</option>
      </select>
      ${isNew ? `<input class="textin" id="nf-cat-new" style="margin-top:8px" value="${esc(lookup.form?.newCategoryName || "")}" placeholder="New category">` : ""}
    </div>`;
}

function blankMicros() {
  const micros = {};
  for (const [key] of [...VITAMINS, ...MINERALS]) micros[key] = "";
  return micros;
}

function microsFromFood(food) {
  const micros = blankMicros();
  let any = false;
  for (const [key] of [...VITAMINS, ...MINERALS]) {
    const value = microValue(food?.micros, key);
    if (value == null || value === "") continue;
    micros[key] = value;
    any = true;
  }
  return { micros, showMicros: any };
}

function formFromFood(food) {
  const unit = food.unit === "ml" ? "ml" : food.unit === "count" ? "count" : "g";
  const known = categories().includes(food.category);
  return {
    foodId: food.id,
    name: food.name,
    category: known ? food.category : "",
    newCategory: !known && !!food.category,
    newCategoryName: !known ? (food.category || "") : "",
    kcal: food.kcal,
    protein: food.protein,
    fat: fatTotal(food),
    sat: food.fatSplit === false ? "" : food.fatSat,
    carb: carbTotal(food),
    sugar: food.sugar,
    fiber: food.fiber,
    cholesterol: food.cholesterolKnown && food.cholesterol != null ? food.cholesterol : "",
    source: food.source,
    serving: unit === "count" ? (food.servingCount || 1) : (food.servingGrams ?? ""),
    servingUnit: unit,
    numberBasis: Number(food.perAmount) > 0
      ? Number(food.perAmount)
      : Number(unit === "count" ? (food.servingCount || 1) : (food.servingGrams || 100)),
    ...microsFromFood(food),
    recipe: (Array.isArray(food.recipe) ? food.recipe : []).map((row) => ({ ...row })),
    recipeNote: food.recipeNote || "",
    recipeQuery: "",
    showRecipe: Array.isArray(food.recipe) && food.recipe.length > 0,
  };
}

function formFromLabel(data) {
  const unit = data.servingUnit === "ml" || data.servingUnit === "count" ? data.servingUnit : "g";
  const serving = Number(data.serving) > 0 ? Number(data.serving) : 100;
  const blank = (value) => value == null || value === "" ? "" : String(value);
  const micros = blankMicros();
  let any = false;
  for (const [key] of [...VITAMINS, ...MINERALS]) {
    const value = data.micros?.[key];
    if (value == null || value === "") continue;
    micros[key] = value;
    any = true;
  }
  const sizeWord = unit === "count" ? "count" : unit;
  const source = data.servingKnown
    ? `Read from a label photo, per ${trimNum(serving)} ${sizeWord}. Confirm before saving.`
    : "Read from a label photo. The serving size was unclear. Confirm before saving.";
  return {
    name: data.name || lookup.q || "",
    category: "",
    newCategory: false,
    newCategoryName: "",
    kcal: blank(data.kcal),
    protein: blank(data.protein),
    fat: blank(data.fat),
    sat: blank(data.sat),
    carb: blank(data.carb),
    sugar: blank(data.sugar),
    fiber: blank(data.fiber),
    cholesterol: blank(data.cholesterol),
    source,
    serving: String(serving),
    servingUnit: unit,
    numberBasis: serving,
    micros,
    showMicros: any,
  };
}

function labelHasNumbers(data) {
  const keys = ["kcal", "protein", "fat", "sat", "carb", "sugar", "fiber", "cholesterol"];
  if (keys.some((key) => data?.[key] != null && data[key] !== "")) return true;
  return Object.values(data?.micros || {}).some((value) => value != null && value !== "");
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("The photo could not be prepared."));
    reader.readAsDataURL(blob);
  });
}

async function shrinkLabelPhoto(file, max = 1600, quality = 0.8) {
  let width = 0;
  let height = 0;
  let draw = null;
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    width = bitmap.width;
    height = bitmap.height;
    draw = (ctx, w, h) => {
      ctx.drawImage(bitmap, 0, 0, w, h);
      bitmap.close();
    };
  } else {
    const img = await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const el = new Image();
      el.onload = () => {
        URL.revokeObjectURL(url);
        resolve(el);
      };
      el.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("That file is not a photo."));
      };
      el.src = url;
    });
    width = img.naturalWidth || img.width;
    height = img.naturalHeight || img.height;
    draw = (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h);
  }
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("The photo could not be prepared.");
  return blobToDataUrl(blob);
}

async function readLabelPhoto(file) {
  if (!file || labelReading) return;
  labelReading = true;
  lookup.status = "Reading the label…";
  skipCapture = true;
  render();
  try {
    let image = await shrinkLabelPhoto(file);
    if (image.length > 2000000) image = await shrinkLabelPhoto(file, 1280, 0.65);
    if (image.length > 2000000) {
      if (view === "search") lookup.status = "That photo is too large. Move closer and try again.";
      return;
    }
    const response = await fetch("/api/label", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ image }),
    });
    const data = await response.json().catch(() => ({}));
    if (view !== "search") return;
    if (!response.ok) {
      lookup.status = [data.error || "The label reader did not answer.", data.detail].filter(Boolean).join(" ");
      return;
    }
    if (!labelHasNumbers(data)) {
      lookup.status = "No amounts were read. Take a closer, straight photo of the nutrition facts.";
      return;
    }
    lookup.form = formFromLabel(data);
    lookup.status = "Check the numbers, then save.";
    scrollTarget = "food-editor";
  } catch (err) {
    if (view === "search") lookup.status = err?.message || "The label reader did not answer.";
  } finally {
    labelReading = false;
    skipCapture = true;
    render();
  }
}

function formFromSearch(food) {
  const known = categories().includes(food.category);
  return {
    name: food.name,
    category: known ? food.category : "",
    newCategory: !known && !!food.category,
    newCategoryName: !known ? (food.category || "") : "",
    kcal: food.kcal,
    protein: food.protein,
    fat: fatTotal(food),
    sat: food.fatSplit === false ? "" : food.fatSat,
    carb: carbTotal(food),
    sugar: food.sugar,
    fiber: food.fiber,
    cholesterol: food.cholesterolKnown && food.cholesterol != null ? food.cholesterol : "",
    source: food.source,
    serving: "100",
    servingUnit: "g",
    numberBasis: 100,
    ...microsFromFood(food),
  };
}

function searchView() {
  const results = [
    ...lookup.saved.map((f) => ({ kind: "saved", food: f })),
    ...lookup.found.map((f) => ({ kind: "new", food: f })),
  ];
  const form = lookup.form ? confirmForm() : "";
  return `
    <button class="back" type="button" id="search-back">Back</button>
    <h1>New food</h1>
    <p class="sub">Type the full name, then tap Search. A match fills published averages for 100 g. Change the serving size and the numbers update for that serving.</p>
    <div class="field"><label class="label" for="q">Name</label><input class="textin" id="q" value="${esc(lookup.q)}" placeholder="chayote dal sambhar" autocomplete="off" enterkeyhint="search"></div>
    <button class="btn secondary" type="button" id="search-go">Search</button>
    <p class="hint">${esc(lookup.status)}</p>
    ${results.map((r, i) => `
      <button type="button" class="result" data-pick="${i}" data-kind="${r.kind}">
        <b>${esc(r.food.name)}</b>
        <span>${r.kind === "saved" ? "Already in the list" : esc(r.food.source)} · ${kcal(r.food.kcal)} kcal / 100 g</span>
      </button>`).join("")}
    ${form}
    <h2>Or read a label</h2>
    <p class="hint">Take a photo or choose one you already saved. Check the numbers before saving.</p>
    <input id="label-photo" type="file" accept="image/*" capture="environment" hidden>
    <input id="label-file" type="file" accept="image/*" hidden>
    <button class="btn secondary" type="button" id="read-label" ${labelReading ? "disabled" : ""}>${labelReading ? "Reading the label…" : "Take a photo"}</button>
    <button class="btn secondary" type="button" id="read-label-file" ${labelReading ? "disabled" : ""}>${labelReading ? "Reading the label…" : "Choose a saved photo"}</button>
    <h2>Or type a label</h2>
    <button class="btn" type="button" id="blank-food" style="background:#2a312b;color:var(--text)">Enter numbers myself</button>`;
}

function microEditor(form) {
  const input = (key, label, unit) => `
    <div class="field"><label class="label named">${esc(label)} (${esc(String(unit).toUpperCase())})</label>
      <input class="mini" id="nf-micro-${key}" inputmode="decimal" value="${esc(form.micros?.[key] ?? "")}" placeholder="blank if unknown">
    </div>`;
  return `
    <h2>Vitamins & Minerals</h2>
    <p class="hint">For this serving. Leave a box blank when the label does not list it.</p>
    <div class="pair">${VITAMINS.map(([key, label, unit]) => input(key, label, unit)).join("")}</div>
    <div class="pair">${MINERALS.map(([key, label, unit]) => input(key, label, unit)).join("")}</div>`;
}

function confirmForm(heading = "Confirm this serving", buttonId = "save-food", buttonLabel = "Save to the list") {
  const f = lookup.form;
  const unit = f.servingUnit === "ml" || f.servingUnit === "count" ? f.servingUnit : "g";
  return `
    <div class="card" id="food-editor">
      <div class="editor-head">
        <div class="label">${esc(heading)}</div>
        ${buttonId === "update-food" ? `<button class="textbtn danger" type="button" id="delete-food">Delete dish</button>` : ""}
      </div>
      <div class="field"><label class="label">Name</label><input class="textin" id="nf-name" value="${esc(f.name)}"></div>
      ${categoryChoices(f.category, !!f.newCategory)}
      <div class="pair">
        <div class="field"><label class="label" for="nf-serving">Serving size</label><input class="mini" id="nf-serving" inputmode="decimal" value="${esc(f.serving ?? "")}"></div>
        <div class="field"><label class="label" for="nf-unit">Unit</label>
          <select class="select" id="nf-unit">
            <option value="g" ${unit === "g" ? "selected" : ""}>grams</option>
            <option value="ml" ${unit === "ml" ? "selected" : ""}>ml</option>
            <option value="count" ${unit === "count" ? "selected" : ""}>count</option>
          </select>
        </div>
      </div>
      <p class="hint">These numbers match this serving. Change the size, then tap Scale.</p>
      <button class="btn secondary" type="button" id="scale-serving">Scale</button>
      <div class="pair">
        <div class="field"><label class="label">Calories</label><input class="mini" id="nf-kcal" inputmode="decimal" value="${esc(f.kcal)}"></div>
        <div class="field"><label class="label">Protein</label><input class="mini" id="nf-protein" inputmode="decimal" value="${esc(f.protein)}"></div>
        <div class="field"><label class="label">Total fat</label><input class="mini" id="nf-fat" inputmode="decimal" value="${esc(f.fat)}"></div>
        <div class="field"><label class="label">Saturated fat</label><input class="mini" id="nf-sat" inputmode="decimal" value="${esc(f.sat)}" placeholder="blank if unknown"></div>
        <div class="field"><label class="label">Total carbohydrate</label><input class="mini" id="nf-carb" inputmode="decimal" value="${esc(f.carb)}"></div>
        <div class="field"><label class="label">Sugar</label><input class="mini" id="nf-sugar" inputmode="decimal" value="${esc(f.sugar)}"></div>
        <div class="field"><label class="label">Fiber</label><input class="mini" id="nf-fiber" inputmode="decimal" value="${esc(f.fiber)}"></div>
        <div class="field"><label class="label">Cholesterol (mg)</label><input class="mini" id="nf-cholesterol" inputmode="decimal" value="${esc(f.cholesterol ?? "")}" placeholder="blank if unknown"></div>
      </div>
      <p class="hint">${esc(f.source || "")} ${String(f.source || "").startsWith("From its recipe")
        ? "The numbers are what these foods add up to. Change the serving, then tap Scale."
        : "Type the label totals. Saturated fat is subtracted from total fat, and sugar and fiber are subtracted from carbohydrate. Cholesterol is stored as written."}</p>
      ${f.showMicros ? microEditor(f) : `<button class="textbtn" type="button" id="show-micros">Vitamins & Minerals</button>`}
      ${recipeEditor(f)}
      <button class="btn" type="button" id="${buttonId}">${esc(buttonLabel)}</button>
    </div>`;
}

// The recipe part of the dish card: the menu foods the dish is made of, each with an amount in its own unit.
function recipeEditor(form, forTrigger = false) {
  const rows = Array.isArray(form.recipe) ? form.recipe : [];
  if (!form.showRecipe) {
    return `<button class="textbtn" type="button" id="show-recipe">Recipe${rows.length ? ` (${rows.length})` : ""}</button>`;
  }
  const foods = currentFoods();
  const list = rows.map((row, index) => {
    const food = foods.find((item) => item.id === row.foodId);
    const unit = recipeUnit(food, row.unit);
    const part = food ? scaleFood(food, Number(row.amount), unit) : null;
    return `<div class="entry">
      <div class="plate-line"><b>${esc(food?.name || "No longer on the menu")}</b>
        <div class="amount"><input id="recipe-amount-${index}" data-recipe-amount="${index}" inputmode="decimal" value="${esc(row.amount)}" aria-label="Amount of ${esc(food?.name || "this food")}"><span class="unit">${esc(unitWord(unit))}</span></div>
        <div class="hint">${food ? (Number(row.amount) > 0 ? `${kcal(part.kcal)} kcal` : "Amount is empty") : "Remove this row."}</div>
      </div>
      <button type="button" class="x" data-recipe-remove="${index}" aria-label="Remove">×</button>
    </div>`;
  }).join("");
  const query = String(form.recipeQuery || "").trim().toLowerCase();
  const taken = new Set(rows.map((row) => row.foodId));
  const matches = query
    ? foods
      .filter((food) => !taken.has(food.id) && !isTrigger(food) && (food.name.toLowerCase().includes(query) || food.category.toLowerCase().includes(query)))
      .slice(0, 6)
    : [];
  return `
    ${forTrigger ? "" : "<h2>Recipe</h2>"}
    <p class="hint">${forTrigger ? "The foods this name adds to the meal, each with its amount. Type the name on the Add screen and they land one by one." : "The menu foods this dish is made of. Typing the dish's name on the Add screen puts them on the plate one by one."}</p>
    <div class="recipe-list">${list || `<p class="hint">No foods yet. Search for one below.</p>`}</div>
    <div class="field"><input class="textin" id="recipe-query" value="${esc(form.recipeQuery || "")}" placeholder="Search a food to add" autocomplete="off"></div>
    ${matches.map((food) => `<button type="button" class="result" data-recipe-add="${esc(food.id)}"><b>${esc(food.name)}</b><span>${esc(food.servingLabel)} · ${kcal(food.kcal)} kcal</span></button>`).join("")}
    ${forTrigger ? "" : `<div class="field"><label class="label" for="recipe-note">Not on the menu</label><input class="textin" id="recipe-note" value="${esc(form.recipeNote || "")}" placeholder="Salt, spices, water"></div>
    <div class="recipe-actions">
      <button class="textbtn" type="button" id="recipe-fill">Fill the numbers from the recipe</button>
      <button class="textbtn" type="button" id="recipe-hide">Hide the recipe</button>
    </div>`}`;
}

// The source line of a dish whose numbers come from its recipe.
function recipeSource(rows, foods) {
  return `From its recipe: ${rows.map((row) => {
    const food = foods.find((item) => item.id === row.foodId);
    const word = row.unit === "g" ? " g" : row.unit === "ml" ? " ml" : " ×";
    return `${trimNum(row.amount)}${word} ${food.name}`;
  }).join(", ")}.`;
}

// Puts what the recipe adds up to into the number boxes of the dish. The dish becomes one piece, because
// its numbers are for the whole recipe; change the serving and tap Scale for more.
function fillFormFromRecipe(form) {
  const foods = currentFoods();
  const rows = cleanRecipe(form.recipe, foods);
  const totals = recipeTotals(rows, foods);
  if (!totals.rows) {
    notice = "Add a food to the recipe first.";
    return false;
  }
  const blank = (value) => (value == null ? "" : trimNum(value));
  Object.assign(form, {
    kcal: blank(totals.kcal),
    protein: blank(totals.protein),
    fat: blank(fatTotal(totals)),
    sat: totals.fatSplit ? blank(totals.fatSat) : "",
    carb: blank(carbTotal(totals)),
    sugar: blank(totals.sugar),
    fiber: blank(totals.fiber),
    cholesterol: totals.cholesterolKnown ? blank(totals.cholesterol) : "",
  });
  const micros = blankMicros();
  let any = false;
  for (const [key] of [...VITAMINS, ...MINERALS]) {
    if (totals.micros[key] == null) continue;
    micros[key] = trimNum(totals.micros[key]);
    any = true;
  }
  form.micros = micros;
  form.showMicros = Boolean(form.showMicros) || any;
  if (!form.source || form.source === "Typed from a label") form.source = recipeSource(rows, foods);
  // The numbers are for the whole recipe, so one piece of the dish is one recipe.
  form.serving = "1";
  form.servingUnit = "count";
  form.numberBasis = 1;
  form.basisUnit = "count";
  return true;
}

// A dish saved with a recipe and no numbers of its own takes the numbers of the recipe.
function beforeFoodSave() {
  const form = lookup.form;
  if (form && form.kcal === "" && (Array.isArray(form.recipe) ? form.recipe : []).length) fillFormFromRecipe(form);
}

// Puts the foods of each recipe dish named in the line on the plate, as many times as the line says. A
// second read of the same dish replaces the lines the first one added. What is left of the line goes
// back for the model.
function expandRecipes(text) {
  const foods = currentFoods();
  const { hits, rest } = recipeHits(text, foods);
  const notes = [];
  for (const hit of hits) {
    const dish = foods.find((food) => food.id === hit.foodId);
    if (!dish) continue;
    const rows = cleanRecipe(dish.recipe, foods);
    plate = plate.filter((line) => line.recipe !== dish.id);
    for (const row of rows) {
      const food = foods.find((item) => item.id === row.foodId);
      const amount = Math.round(Number(row.amount) * hit.count * 100) / 100;
      if (!(amount > 0)) continue;
      plate.push({ foodId: food.id, amount: trimNum(amount), unit: recipeUnit(food, row.unit), name: food.name, recipe: dish.id });
    }
    const missing = dish.recipe.length - rows.length;
    notes.push(`${hit.count > 1 ? `${trimNum(hit.count)} × ` : ""}${dish.name}: ${rows.length} ${rows.length === 1 ? "food" : "foods"} added from its recipe.${missing ? ` ${missing} ${missing === 1 ? "part is" : "parts are"} no longer on the menu.` : ""}`);
  }
  return { rest: hits.length ? recipeRest(rest) : text, notes };
}

function categoryLabel(name) {
  return name || "Other";
}

function foodRow(food) {
  const mark = isTrigger(food) ? " · trigger" : food.recipe?.length ? " · recipe" : "";
  return `<button type="button" class="dayrow" data-edit="${esc(food.id)}"><b>${esc(food.name)}</b><span>${esc(food.servingLabel)} · ${kcal(food.kcal)} kcal${food.approx ? " · approximate" : ""}${mark}</span></button>`;
}

// The foods picked on the Add screen. A trigger is typed there instead, so it is counted and listed apart.
function menuFoods() {
  return currentFoods().filter((food) => !isTrigger(food));
}

function triggerList() {
  return currentFoods().filter((food) => isTrigger(food)).sort((a, b) => a.name.localeCompare(b.name));
}

// The triggers of this list. Tapping one opens its form.
function triggersCard() {
  const rows = triggerList().map((food) => `
    <button type="button" class="dayrow" data-edit="${esc(food.id)}"><b>${esc(food.name)}</b><span>${food.recipe.length} ${food.recipe.length === 1 ? "food" : "foods"} · ${kcal(food.kcal)} kcal</span></button>
  `).join("");
  return `
    <h2>Triggers</h2>
    <p class="hint">Type a trigger's name on the Add screen to put its foods on the meal.</p>
    <div class="card">${rows}</div>`;
}

function foodsView() {
  const q = (draft.foodFilter || "").toLowerCase();
  const mine = menuFoods();
  const triggers = triggerList();
  if (menuCategory !== null && !mine.some((food) => food.category === menuCategory)) menuCategory = null;
  const counted = triggers.length
    ? `${mine.length} foods and ${triggers.length} ${triggers.length === 1 ? "trigger" : "triggers"}.`
    : `${mine.length} foods.`;
  const note = listForPerson(person) === "nonu"
    ? `${counted} This list is Nonu's. Surya and Sahi do not see it.`
    : `${counted} Shared by Surya and Sahi. Nonu has her own list.`;
  const search = `<div class="field"><input class="textin" id="food-filter" placeholder="Search" value="${esc(draft.foodFilter || "")}"></div>`;
  const buttons = `<div class="pair"><button class="btn" type="button" data-nav="search">New food</button><button class="btn secondary" type="button" id="add-trigger">Add trigger</button></div>`;
  const listed = triggers.length ? triggersCard() : "";
  const editor = openFoodCard();
  if (q && menuCategory === null) {
    const list = [...mine, ...triggers]
      .filter((food) => food.name.toLowerCase().includes(q) || food.category.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
    const rows = list.slice(0, 40).map((food) => `
      <button type="button" class="dayrow" data-edit="${esc(food.id)}"><b>${esc(food.name)}</b><span>${esc(food.category)} · ${esc(food.servingLabel)} · ${kcal(food.kcal)} kcal${food.approx ? " · approximate" : ""}${isTrigger(food) ? " · trigger" : food.recipe?.length ? " · recipe" : ""}</span></button>
    `).join("");
    return `
      <h1>Menu</h1>
      <p class="sub">${esc(note)}</p>
      ${buttons}
      ${search}
      <div class="card">${rows || `<p class="hint">No foods match.</p>`}${list.length > 40 ? `<p class="hint">Showing 40. Search to narrow.</p>` : ""}</div>
      ${editor}`;
  }
  if (menuCategory === null) {
    const blocks = categories().map((name) => {
      const count = mine.filter((food) => food.category === name).length;
      const word = count === 1 ? "food" : "foods";
      return `<button type="button" class="cat-block" data-open-cat="${esc(name)}"><b>${esc(categoryLabel(name))}</b><span>${count} ${word}</span></button>`;
    }).join("");
    return `
      <h1>Menu</h1>
      <p class="sub">${esc(note)}</p>
      ${buttons}
      ${search}
      <div class="cat-grid">${blocks || `<p class="hint">No foods yet. Use New food.</p>`}</div>
      ${listed}
      ${editor}`;
  }
  const list = mine
    .filter((food) => food.category === menuCategory)
    .filter((food) => !q || food.name.toLowerCase().includes(q))
    .sort((a, b) => a.name.localeCompare(b.name));
  const rows = list.map(foodRow).join("");
  return `
    <button type="button" class="back" id="cat-back">All categories</button>
    <h1>${esc(categoryLabel(menuCategory))}</h1>
    <p class="sub">${list.length} ${list.length === 1 ? "food" : "foods"}</p>
    ${buttons}
    ${search}
    <div class="card">${rows || `<p class="hint">No foods match.</p>`}</div>
    ${listed}
    ${editor}`;
}

// A trigger is a name to type on the Add screen. Its foods go on the meal one by one, so the dish itself
// stays out of the food lists there.
function blankTriggerForm() {
  return { name: "", triggerMode: "new", showRecipe: true, recipe: [], recipeQuery: "" };
}

function triggerForm(food) {
  return {
    name: food.name,
    triggerMode: food.id,
    showRecipe: true,
    recipe: (Array.isArray(food.recipe) ? food.recipe : []).map((row) => ({ ...row })),
    recipeQuery: "",
  };
}

// The form open on the Menu tab: a new trigger, or the dish or trigger whose row was tapped.
function openFoodCard() {
  if (lookup.form?.triggerMode === "new") return triggerCard("New trigger", "save-trigger", "Save trigger");
  return editingId ? editFoodCard() : "";
}

function editFoodCard() {
  const f = state.foods.find((food) => food.id === editingId);
  if (!f) return "";
  if (isTrigger(f)) {
    if (lookup.form?.triggerMode !== f.id) lookup.form = triggerForm(f);
    return triggerCard("Edit trigger", "update-trigger", "Save changes");
  }
  if (!lookup.form || lookup.form.foodId !== f.id) lookup.form = formFromFood(f);
  return confirmForm("Per this serving", "update-food", "Save changes");
}

function triggerCard(heading, buttonId, buttonLabel) {
  const f = lookup.form;
  const foods = currentFoods();
  const rows = cleanRecipe(f.recipe, foods);
  const totals = recipeTotals(rows, foods);
  const sum = rows.length
    ? `${rows.length} ${rows.length === 1 ? "food" : "foods"} · ${kcal(totals.kcal)} kcal · ${fmt(totals.protein)} g protein in all.`
    : "Add the foods this name brings to the meal.";
  return `
    <div class="card" id="food-editor">
      <div class="editor-head">
        <div class="label">${esc(heading)}</div>
        ${buttonId === "update-trigger" ? `<button class="textbtn danger" type="button" id="delete-food">Delete trigger</button>` : ""}
      </div>
      <div class="field"><label class="label" for="trigger-name">Name to type</label><input class="textin" id="trigger-name" value="${esc(f.name)}" placeholder="Egg sandwich" autocomplete="off"></div>
      ${recipeEditor(f, true)}
      <p class="hint">${sum}</p>
      <button class="btn" type="button" id="${buttonId}">${esc(buttonLabel)}</button>
      <button class="textbtn centerlink" type="button" id="trigger-cancel">Cancel</button>
    </div>`;
}

// Saves a trigger under the name to type, with its foods and the numbers they add up to. One piece of the dish
// is the whole set of foods.
async function saveTrigger() {
  const form = lookup.form;
  if (!form) return;
  const foods = currentFoods();
  const name = String(document.getElementById("trigger-name")?.value ?? form.name).trim();
  const rows = cleanRecipe(form.recipe, foods);
  if (!name) {
    notice = "Give the trigger a name to type.";
    render();
    return;
  }
  if (!rows.length) {
    notice = "Add a food to the trigger first.";
    render();
    return;
  }
  const existing = form.triggerMode === "new" ? null : foods.find((food) => food.id === form.triggerMode);
  if (foods.some((food) => food !== existing && isTrigger(food) && food.name.toLowerCase() === name.toLowerCase())) {
    notice = `${name} is already a trigger in the list.`;
    render();
    return;
  }
  const { rows: _count, ...totals } = recipeTotals(rows, foods);
  const food = {
    ...(existing || {}),
    id: existing ? existing.id : `custom-${crypto.randomUUID()}`,
    name,
    category: existing?.category || "Triggers",
    unit: "count",
    servingCount: 1,
    servingGrams: null,
    servingLabel: "1 count",
    perAmount: 1,
    ...totals,
    source: recipeSource(rows, foods),
    approx: existing ? existing.approx : true,
    listId: existing?.listId || listForPerson(person),
    recipe: rows,
    trigger: true,
  };
  if (existing) state.foods = state.foods.map((item) => (item.id === food.id ? food : item));
  else state.foods.push(food);
  persist();
  await cloud(() => pushFood(food));
  editingId = "";
  lookup.form = null;
  skipCapture = true;
  notice = `${name} is saved. Type its name on the Add screen.`;
  render();
}

function goalsView() {
  const g = goals();
  const nutrient = (list, bag) => list.map(([key, label, unit]) => `
    <div class="field"><label class="label named">${esc(label)} (${esc(String(unit).toUpperCase())}) minimum</label>
      <input class="mini" data-min="${key}" data-bag="${bag}" inputmode="decimal" value="${esc(g[bag][key])}">
    </div>`).join("");
  return `
    <h1>Goals</h1>
    <p class="sub">${esc(personName())}. Sahi and Nonu start on placeholder targets.</p>
    <div class="field"><label class="label">Who</label><select class="select" id="person">${PEOPLE.map((p) => `<option value="${p.id}" ${p.id === person ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></div>
    <div class="pair">
      ${goalInput("kcal", "Calories", g.kcal)}
      ${goalInput("protein", "Protein minimum", g.protein)}
      ${goalInput("fatMax", "Fat maximum", g.fatMax)}
      ${goalInput("carbMax", "Carbohydrate maximum", g.carbMax)}
      ${goalInput("sugarMax", "Sugar maximum", g.sugarMax)}
      ${goalInput("fiberMin", "Fiber minimum", g.fiberMin)}
    </div>
    ${exerciseEditor()}
    <div class="pair">
      ${goalInput("restingBurn", "Resting burn, kcal a day", g.restingBurn)}
    </div>
    <p class="hint">The Log chart adds the resting burn to each day's activity. A DEXA report or a BMR calculator gives the figure.</p>
    <p class="hint">A vitamin or mineral counts when today's foods clear the minimum. Empty cells on a food do not count.</p>
    <details><summary>Vitamin minimums (${VITAMINS.length})</summary>${nutrient(VITAMINS, "vitamins")}</details>
    <details><summary>Mineral minimums (${MINERALS.length})</summary>${nutrient(MINERALS, "minerals")}</details>
    ${supplementEditor()}
    ${speechSection()}
    <h2>Shared database</h2>
    <div class="card">
      <p class="foods">Free hosting: put this folder on Cloudflare Pages. Free database: create a Supabase project, run <b>supabase/schema.sql</b>, then paste the project URL and anon key here. Days stay separate for Surya, Sahi, and Nonu. Surya and Sahi share one food list. Nonu has her own.</p>
      <div class="field"><label class="label">Supabase URL</label><input class="textin" id="sb-url" value="${esc(loadConfig().supabaseUrl || "")}" placeholder="https://xxxx.supabase.co"></div>
      <div class="field"><label class="label">Supabase anon key</label><input class="textin" id="sb-key" value="${esc(loadConfig().supabaseKey || "")}" placeholder="eyJ..."></div>
      <div class="field"><label class="label">USDA API key, optional</label><input class="textin" id="usda-key" value="${esc(loadConfig().usdaKey || "")}" placeholder="From fdc.nal.usda.gov"></div>
      <button class="btn" type="button" id="save-config">Connect</button>
      <button class="textbtn centerlink" type="button" id="export">Download backup</button>
      <div class="field"><label class="label">Import backup</label><input class="textin" id="import" type="file" accept="application/json"></div>
      <p class="hint">${mode === "shared" ? "Connected." : "Not connected."}</p>
      <p class="hint credit"><a href="https://github.com/Surya-Bansal/Diet.ai" target="_blank" rel="noopener">Made by Surya Bansal😎</a></p>
      ${syncError ? `<p class="warn">${esc(syncError)}</p>` : ""}
    </div>`;
}

function goalInput(key, label, value) {
  return `<div class="field"><label class="label">${label}</label><input class="mini" data-goal="${key}" inputmode="decimal" value="${esc(value)}"></div>`;
}

function captureFoodForm() {
  const name = document.getElementById("nf-name");
  if (!name || !lookup.form) return;
  const picked = document.getElementById("nf-cat")?.value ?? "";
  const typed = document.getElementById("nf-cat-new")?.value ?? "";
  const newCategory = picked === "__new__";
  const basisUnit = lookup.form.basisUnit || lookup.form.servingUnit || "g";
  lookup.form = {
    ...lookup.form,
    basisUnit,
    name: name.value,
    category: newCategory ? "" : picked,
    newCategory,
    newCategoryName: newCategory ? typed : "",
    kcal: document.getElementById("nf-kcal")?.value ?? "",
    protein: document.getElementById("nf-protein")?.value ?? "",
    fat: document.getElementById("nf-fat")?.value ?? "",
    sat: document.getElementById("nf-sat")?.value ?? "",
    carb: document.getElementById("nf-carb")?.value ?? "",
    sugar: document.getElementById("nf-sugar")?.value ?? "",
    fiber: document.getElementById("nf-fiber")?.value ?? "",
    cholesterol: document.getElementById("nf-cholesterol")?.value ?? "",
    serving: document.getElementById("nf-serving")?.value ?? "",
    servingUnit: document.getElementById("nf-unit")?.value || "g",
  };
  if (document.getElementById("nf-micro-vit_a")) {
    const micros = blankMicros();
    for (const [key] of [...VITAMINS, ...MINERALS]) {
      micros[key] = document.getElementById(`nf-micro-${key}`)?.value ?? "";
    }
    lookup.form.micros = micros;
    lookup.form.showMicros = true;
  }
  if (document.getElementById("recipe-query")) {
    lookup.form.recipeQuery = document.getElementById("recipe-query").value;
    lookup.form.recipeNote = document.getElementById("recipe-note")?.value ?? "";
    lookup.form.recipe = (Array.isArray(lookup.form.recipe) ? lookup.form.recipe : []).map((row, index) => ({
      ...row,
      amount: document.getElementById(`recipe-amount-${index}`)?.value ?? row.amount,
    }));
  }
}

function render() {
  syncDemo();
  if (!skipCapture) captureFoodForm();
  skipCapture = false;
  // The microphone goes off as soon as the Add screen is left.
  if (listening && view !== "add") stopSpeech(false, true);
  const screen = document.querySelector(".screen");
  const prevTop = screen ? screen.scrollTop : (document.scrollingElement?.scrollTop || 0);
  // The landscape chart scrolls as one stage. The micro popup keeps its header and scrolls the list.
  const popScroller = () => document.querySelector("#micro-pop .micro-body") || document.querySelector(".chart-pop-stage");
  const prevPopTop = popScroller()?.scrollTop || 0;
  const focus = document.activeElement;
  const focusId = focus?.id;
  const start = focus?.selectionStart;
  const html = {
    today: todayView, add: addView, search: searchView, foods: foodsView, log: logView, goals: goalsView,
  }[view] || todayView;
  const active = view === "search" ? (searchReturn === "foods" ? "foods" : "add") : view;
  const body = html();
  const pop = chartOpen && view === "log" ? landscapePop() : microOpen && view === "today" ? microPop() : "";
  document.body.classList.toggle("chart-open", Boolean(pop));
  app.innerHTML = `<div class="screen">${body}${notice ? `<p class="warn">${esc(notice)}</p>` : ""}</div>${pop}${nav(active)}`;
  // The demo banner sits under the title of every screen, so the profile in view is always named.
  const demoBar = demoBanner();
  if (demoBar) {
    const screen = app.querySelector(".screen");
    const title = screen.querySelector(":scope > .top") || screen.querySelector(":scope > h1");
    const head = title?.classList.contains("top") ? title : (title?.nextElementSibling?.classList.contains("sub") ? title.nextElementSibling : title);
    if (head) head.insertAdjacentHTML("afterend", demoBar);
    else screen.insertAdjacentHTML("afterbegin", demoBar);
  }
  if (pop) {
    const scroller = popScroller();
    if (scroller) {
      scroller.scrollTop = prevPopTop;
      if (microJump) {
        const section = document.getElementById(microJump);
        if (section) scroller.scrollTop += section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      }
    }
  }
  microJump = "";
  const next = document.querySelector(".screen");
  const targetId = scrollTarget;
  scrollTarget = "";
  if (targetId) {
    document.getElementById(targetId)?.scrollIntoView({ block: "start" });
  } else if (next) {
    next.scrollTop = prevTop;
  }
  if (focusId) {
    const el = document.getElementById(focusId);
    if (el) {
      el.focus({ preventScroll: true });
      if (start != null && el.setSelectionRange) {
        try { el.setSelectionRange(start, start); } catch { /* number inputs */ }
      }
    }
  }
}

function scaleFormValue(value, factor) {
  if (value === "" || value == null) return value;
  const number = Number(value);
  return Number.isFinite(number) ? String(round1(number * factor)) : value;
}

function applyServingResize() {
  captureFoodForm();
  const form = lookup.form;
  if (!form) return;
  const next = Number(form.serving);
  const prev = Number(form.numberBasis);
  const unit = form.servingUnit || "g";
  const basisUnit = form.basisUnit || unit;
  if (unit !== basisUnit || !(next > 0) || !(prev > 0) || Math.abs(next - prev) < 0.001) {
    if (next > 0) form.numberBasis = next;
    form.basisUnit = unit;
    return;
  }
  const factor = next / prev;
  for (const key of ["kcal", "protein", "fat", "sat", "carb", "sugar", "fiber", "cholesterol"]) {
    form[key] = scaleFormValue(form[key], factor);
  }
  if (form.micros) {
    form.micros = Object.fromEntries(Object.entries(form.micros).map(([key, value]) => [key, scaleFormValue(value, factor)]));
  }
  form.numberBasis = next;
  form.basisUnit = unit;
  form.serving = String(next);
  const sizeWord = unit === "count" ? "count" : unit;
  form.source = String(form.source || "").replace(
    /per\s+[\d.]+\s*(g|ml|count)\b/i,
    `per ${trimNum(next)} ${sizeWord}`,
  );
}

function readForm() {
  const f = lookup.form || {};
  const satRaw = f.sat ?? "";
  const category = (f.newCategory ? f.newCategoryName : f.category) || "";
  return {
    name: (f.name || "").trim(),
    category: category.trim() || "Added foods",
    kcal: f.kcal,
    protein: f.protein,
    fat: f.fat,
    sat: satRaw === "" ? null : satRaw,
    carb: f.carb,
    sugar: f.sugar,
    fiber: f.fiber,
    cholesterol: f.cholesterol,
    serving: f.serving,
    servingUnit: f.servingUnit || "g",
    source: f.source || "Typed from a label",
    micros: f.micros || blankMicros(),
    recipe: Array.isArray(f.recipe) ? f.recipe : [],
    recipeNote: f.recipeNote || "",
  };
}

function storedMicros(form) {
  const micros = {};
  for (const [key] of [...VITAMINS, ...MINERALS]) {
    const raw = form.micros?.[key];
    if (raw === "" || raw == null) continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    micros[key] = round1(n);
  }
  return micros;
}

function servingFields(form, existing) {
  const unit = form.servingUnit === "ml" || form.servingUnit === "count" ? form.servingUnit : "g";
  let size = Number(form.serving);
  if (!(size > 0)) size = unit === "count" ? 1 : 100;
  const same = existing && (existing.unit || "g") === unit && (
    unit === "count"
      ? Number(existing.servingCount || 1) === size
      : Number(existing.servingGrams) === size
  );
  const servingLabel = same && existing.servingLabel
    ? existing.servingLabel
    : unit === "count"
      ? `${trimNum(size)} count`
      : `${trimNum(size)} ${unit}`;
  if (unit === "count") {
    return {
      unit,
      servingCount: size,
      servingGrams: existing && existing.unit === "count" ? (existing.servingGrams ?? null) : null,
      servingLabel,
      perAmount: size,
    };
  }
  return { unit, servingCount: null, servingGrams: size, servingLabel, perAmount: size };
}

function foodFromForm(id) {
  const form = readForm();
  const parts = fromLabelTotals(form);
  const existing = state.foods.find((f) => f.id === id);
  const food = {
    ...(existing || {}),
    id,
    category: form.category,
    name: form.name || existing?.name || "New food",
    ...servingFields(form, existing),
    ...parts,
    micros: storedMicros(form),
    source: form.source || existing?.source || "Typed from a label",
    approx: existing ? existing.approx : true,
    listId: existing?.listId || listForPerson(person),
  };
  // The recipe lives on the dish as a list of menu foods. An empty list takes it off again.
  const recipe = cleanRecipe(form.recipe, currentFoods());
  if (recipe.length) food.recipe = recipe;
  else delete food.recipe;
  // A dish whose numbers come from its recipe is a trigger, and its record says so.
  if (recipe.length && String(food.source).startsWith("From its recipe")) food.trigger = true;
  else delete food.trigger;
  const note = String(form.recipeNote || "").trim().slice(0, 200);
  if (note) food.recipeNote = note;
  else delete food.recipeNote;
  return food;
}

async function saveNewFood() {
  const food = foodFromForm(`custom-${crypto.randomUUID()}`);
  state.foods.push(food);
  persist();
  await cloud(() => pushFood(food));
  // A trigger is typed on the Add screen, so it is not picked out for the amount box.
  const pick = isTrigger(food) ? { category: "", foodId: "", unit: "" } : { category: food.category, foodId: food.id, unit: food.unit };
  draft.category = pick.category;
  draft.foodId = pick.foodId;
  draft.unit = pick.unit;
  draft.amount = pick.foodId ? servingAmount(food) : "";
  view = searchReturn === "foods" ? "foods" : "add";
  editingId = "";
  lookup.form = null;
  skipCapture = true;
  notice = `${food.name} is in the list.`;
  render();
}

async function updateFood() {
  const food = foodFromForm(editingId);
  const index = state.foods.findIndex((f) => f.id === editingId);
  if (index >= 0) {
    const merged = { ...state.foods[index], ...food, approx: state.foods[index].approx };
    if (!food.recipe) delete merged.recipe;
    if (!food.recipeNote) delete merged.recipeNote;
    if (!food.trigger) delete merged.trigger;
    state.foods[index] = merged;
  }
  persist();
  await cloud(() => pushFood(state.foods[index]));
  editingId = "";
  lookup.form = null;
  skipCapture = true;
  notice = "Saved.";
  render();
}

function entryFromLine(food, amount, unit) {
  return {
    id: crypto.randomUUID(),
    person, date, meal: draft.meal,
    foodId: food.id,
    name: food.name,
    amount, unit,
    ...scaleFood(food, amount, unit),
  };
}

function finishEntrySave() {
  plate = [];
  draft.amount = "";
  draft.foodId = "";
  draft.foodQuery = "";
  editingMeal = "";
  supplementChecks = null;
  notice = "";
  view = "today";
  render();
}

async function addEntry() {
  const lines = plate.map((line) => ({ ...line }));
  const food = selectedFood();
  const typed = Number(draft.amount);
  if (food && typed > 0) lines.push({ foodId: food.id, amount: typed, unit: selectedUnit(), name: food.name });
  const usable = lines.filter((line) => Number(line.amount) > 0);
  if (!usable.length && !editingMeal) {
    notice = "Choose a food and an amount.";
    render();
    return;
  }
  const keptIds = new Set();
  const written = [];
  for (const line of usable) {
    const existing = line.entryId ? state.entries.find((entry) => entry.id === line.entryId) : null;
    const source = currentFoods().find((item) => item.id === line.foodId);
    const same = existing && existing.foodId === line.foodId && existing.unit === line.unit && Number(existing.amount) > 0;
    if (!same && !source) continue;
    const useUnit = same ? existing.unit : (line.unit || source.unit);
    const scaled = same ? scaleSnapshot(existing, line.amount) : scaleFood(source, line.amount, useUnit);
    const entry = {
      ...(existing || {}),
      id: existing ? existing.id : crypto.randomUUID(),
      person,
      date,
      meal: draft.meal,
      foodId: same ? existing.foodId : source.id,
      name: same ? existing.name : source.name,
      amount: Number(line.amount),
      unit: useUnit,
      ...scaled,
    };
    const index = state.entries.findIndex((item) => item.id === entry.id);
    if (index >= 0) state.entries[index] = entry;
    else state.entries.push(entry);
    keptIds.add(entry.id);
    written.push(entry);
  }
  const removed = editingMeal
    ? state.entries
      .filter((entry) => entry.person === person && entry.date === date && entry.meal === editingMeal && !keptIds.has(entry.id))
      .map((entry) => entry.id)
    : [];
  if (!written.length && !removed.length) {
    notice = "Choose a food and an amount.";
    render();
    return;
  }
  if (removed.length) state.entries = state.entries.filter((entry) => !removed.includes(entry.id));
  persist();
  for (const entry of written) await cloud(() => pushEntry(entry));
  for (const id of removed) await cloud(() => removeEntryRemote(id));
  finishEntrySave();
}

function addAnother() {
  const food = selectedFood();
  const amount = Number(draft.amount);
  if (!food || !(amount > 0)) {
    notice = "Choose a food and an amount.";
    render();
    return;
  }
  plate.push({ foodId: food.id, amount: draft.amount, unit: selectedUnit(), name: food.name });
  draft.foodId = "";
  draft.amount = "";
  draft.foodQuery = "";
  notice = "";
  render();
}

async function saveSupplementTicks() {
  ensureSupplementChecks();
  for (const target of supplementTargets()) {
    const food = currentFoods().find((item) => item.id === target.foodId);
    if (!food) continue;
    const desired = Math.max(0, Math.round(Number(supplementChecks[target.foodId]) || 0));
    let have = takenServings(food.id);
    if (desired > have) {
      const entry = entryFromLine(food, desired - have, "count");
      entry.supplement = true;
      state.entries.push(entry);
      persist();
      await cloud(() => pushEntry(entry));
      continue;
    }
    let extra = have - desired;
    const rows = state.entries.filter((entry) => entry.person === person && entry.date === date && entry.foodId === food.id && entry.unit === "count");
    for (let index = rows.length - 1; index >= 0 && extra > 0; index -= 1) {
      const entry = rows[index];
      const amount = Number(entry.amount) || 0;
      if (amount <= extra + 0.001) {
        extra -= amount;
        state.entries = state.entries.filter((item) => item.id !== entry.id);
        await cloud(() => removeEntryRemote(entry.id));
      } else {
        const nextAmount = round1(amount - extra);
        const scaled = amount > 0 ? scaleSnapshot(entry, nextAmount) : scaleFood(food, nextAmount, "count");
        const updated = { ...entry, amount: nextAmount, ...scaled };
        const at = state.entries.findIndex((item) => item.id === entry.id);
        if (at >= 0) state.entries[at] = updated;
        await cloud(() => pushEntry(updated));
        extra = 0;
      }
    }
    persist();
  }
  supplementChecks = null;
  notice = "Supplements saved.";
  render();
}

async function deleteEntry(id) {
  state.entries = state.entries.filter((e) => e.id !== id);
  persist();
  await cloud(() => removeEntryRemote(id));
  render();
}

async function deleteFood(id) {
  const food = state.foods.find((item) => item.id === id);
  if (!food) return;
  const logged = state.entries.some((entry) => entry.foodId === id);
  const warning = logged
    ? `Delete ${food.name} from the menu? Meals already logged keep their numbers.`
    : `Delete ${food.name} from the menu?`;
  if (!window.confirm(warning)) return;
  state.foods = state.foods.filter((item) => item.id !== id);
  if (editingId === id) editingId = "";
  lookup.form = null;
  persist();
  await cloud(() => removeFoodRemote(id));
  notice = isTrigger(food) ? "Trigger deleted." : "Dish deleted.";
  render();
}

function zeroSnapshot(entry) {
  return ["kcal", "protein", "fatUnsat", "fatSat", "carbOther", "sugar", "fiber"]
    .every((key) => !Number(entry[key]));
}

function entryUnitNeedsRepair(entry, food) {
  if (!food || food.unit !== "count" || entry.unit === "count") return false;
  if (entry.unit === "g" && Number(food.servingGrams) > 0) return false;
  if (!(Number(entry.amount) > 0)) return false;
  return zeroSnapshot(entry);
}

async function repairEntryUnits() {
  const foods = new Map(state.foods.map((food) => [food.id, food]));
  const fixed = [];
  for (let i = 0; i < state.entries.length; i++) {
    const entry = state.entries[i];
    const food = foods.get(entry.foodId);
    if (!entryUnitNeedsRepair(entry, food)) continue;
    if (!fixed.length) state.entries = state.entries.slice();
    const next = { ...entry, unit: "count", ...scaleFood(food, entry.amount, "count") };
    state.entries[i] = next;
    fixed.push(next);
  }
  if (!fixed.length) return;
  persist();
  for (const entry of fixed) await cloud(() => pushEntry(entry));
}

function readExerciseName() {
  return document.getElementById("exercise")?.value ?? "";
}

function renameExercise(index, raw) {
  const list = exerciseSets();
  const previous = list[index];
  const name = String(raw || "").trim();
  if (!previous || !name || name === previous) return;
  if (list.some((item, itemIndex) => itemIndex !== index && item === name)) return;
  list[index] = name;
  writeExercises(list);
  const changed = [];
  state.days = state.days.map((day) => {
    if (day.person !== person || day.exercise !== previous) return day;
    const updated = { ...day, exercise: name };
    changed.push(updated);
    return updated;
  });
  if (!changed.length) return;
  persist();
  for (const day of changed) cloud(() => pushDay(day));
}

function matchesCalorieGuess(burnedText, guess) {
  if (burnedText === "") return true;
  const typed = Number(burnedText);
  if (!Number.isFinite(typed)) return false;
  return Math.abs(typed - guess) < 0.05;
}

function saveDayFromInputs(source) {
  const existing = state.days.find((d) => d.person === person && d.date === date) || { steps: 0, burned: 0, minutes: 0, exercise: "" };
  const steps = Number(document.getElementById("steps")?.value) || 0;
  const minutes = Number(document.getElementById("minutes")?.value) || 0;
  const weight = dayWeight(document.getElementById("weight")?.value);
  const avgHr = avgHeartRate(document.getElementById("avg-hr")?.value);
  const exercise = readExerciseName();
  let burnedText = document.getElementById("burned")?.value ?? "";
  if (source === "activity") {
    const previous = activityCalories(existing.steps, existing.minutes, existing.exercise, existing.avgHr);
    const stepsOnly = activityCalories(existing.steps, 0, "");
    const following = matchesCalorieGuess(burnedText, previous)
      || ((Number(existing.minutes) || 0) > 0 && matchesCalorieGuess(burnedText, stepsOnly));
    if (following) {
      const next = activityCalories(steps, minutes, exercise, avgHr);
      burnedText = next ? String(next) : "";
      const box = document.getElementById("burned");
      if (box) box.value = burnedText;
    }
  }
  const day = {
    ...existing,
    person,
    date,
    exercise,
    minutes,
    steps,
    weight,
    avgHr,
    burned: Number(burnedText) || 0,
  };
  const index = state.days.findIndex((d) => d.person === person && d.date === date);
  if (index >= 0) state.days[index] = day;
  else state.days.push(day);
  persist();
  queueDayPush(day);
}

async function repairStepOnlyBurn() {
  const changed = [];
  for (let i = 0; i < state.days.length; i++) {
    const day = state.days[i];
    const minutes = Number(day.minutes) || 0;
    if (!minutes) continue;
    const stepsOnly = activityCalories(day.steps, 0, "");
    const burned = Number(day.burned) || 0;
    if (Math.abs(burned - stepsOnly) >= 0.05) continue;
    const next = activityCalories(day.steps, minutes, day.exercise, day.avgHr);
    if (Math.abs(next - burned) < 0.05) continue;
    if (!changed.length) state.days = state.days.slice();
    const updated = { ...day, burned: next };
    state.days[i] = updated;
    changed.push(updated);
  }
  if (!changed.length) return;
  persist();
  for (const day of changed) await cloud(() => pushDay(day));
}

function saveGoalField(key, value) {
  const next = { ...goals(), [key]: Number(value) || 0 };
  state.goals[person] = next;
  persist();
  cloud(() => pushGoals(person, next));
}

function saveMinimum(bag, key, value) {
  const next = { ...goals(), [bag]: { ...goals()[bag], [key]: Number(value) || 0 } };
  state.goals[person] = next;
  persist();
  cloud(() => pushGoals(person, next));
}

function download(filename, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function downloadLog(from, to) {
  const header = ["Date", "Exercise", "Steps", "Weight_kg", "Avg_HR", "Uncounted", "Cal_burned", "Calories", "Protein", "Fat_unsat", "Fat_sat", "Carb_other", "Sugar", "Fibre", "Fat", "Carbohydrate", "Vitamins", "Minerals", "Foods"];
  const lines = [header.join(",")];
  const byDate = entriesByDate();
  const dayByDate = new Map();
  for (const day of state.days) {
    if (day.person === person) dayByDate.set(day.date, day);
  }
  const rows = [...new Set([...byDate.keys(), ...dayByDate.keys()])].sort().filter((when) => (!from || when >= from) && (!to || when <= to));
  const g = state.goals[person] || defaultGoals()[person] || demoGoals();
  for (const when of rows) {
    const entries = byDate.get(when) || [];
    const totals = sumEntries(entries);
    const meta = dayByDate.get(when) || {};
    const cells = [
      when, meta.exercise || "", meta.steps || 0, dayWeight(meta.weight), avgHeartRate(meta.avgHr), dayUncounted(meta.uncounted), meta.burned || 0, round1(totals.kcal), totals.protein,
      totals.fatUnsat, totals.fatSat, totals.carbOther, totals.sugar, totals.fiber,
      totals.fat, totals.carb,
      `${hitCount(totals, VITAMINS.map(([k]) => k), g.vitamins)}/${VITAMINS.length}`,
      `${hitCount(totals, MINERALS.map(([k]) => k), g.minerals)}/${MINERALS.length}`,
      foodsText(entries),
    ];
    lines.push(cells.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(","));
  }
  const filename = from && to ? `diet-log-${person}-${from}-to-${to}.csv` : `diet-log-${person}.csv`;
  download(filename, lines.join("\n"), "text/csv");
}

async function runSearch(q) {
  lookup.q = q;
  lookup.saved = searchSaved(currentFoods().filter((food) => !isTrigger(food)), q);
  lookup.found = searchDishes(dishes, q);
  lookup.status = q.trim().length < 2 ? "Type at least 2 letters." : "Searching packaged foods…";
  render();
  if (q.trim().length < 2) return;
  try {
    const [off, usda] = await Promise.all([
      searchOpenFoodFacts(q).catch(() => []),
      searchUsda(q, loadConfig().usdaKey || "").catch(() => []),
    ]);
    if (lookup.q !== q) return;
    const seen = new Set(lookup.found.map((f) => f.name.toLowerCase()));
    for (const food of [...usda, ...off]) {
      if (seen.has(food.name.toLowerCase())) continue;
      seen.add(food.name.toLowerCase());
      lookup.found.push(food);
    }
    lookup.status = lookup.found.length ? "Pick a match, then confirm the numbers." : "No published match. Enter the label yourself.";
  } catch (err) {
    lookup.status = "The food search did not answer. You can still type the numbers.";
  }
  render();
}

function applyPreview() {
  person = "surya";
  date = todayISO();
  const add = (meal, match, amount, unit) => {
    const food = state.foods.find((f) => f.name.toLowerCase().includes(match.toLowerCase()));
    if (!food) return;
    const scaled = scaleFood(food, amount, unit);
    state.entries.push({
      id: crypto.randomUUID(), person, date, meal, foodId: food.id, name: food.name, amount, unit, ...scaled,
    });
  };
  add("Lunch", "Chicken Breast", 180, "g");
  add("Snack", "Oikos Pro", 140, "g");
  add("Snack", "berry", 100, "g");
  add("Protocol", "B12", 1, "count");
  add("Protocol", "Greens", 1, "count");
}

function onClick(e) {
  const microBtn = e.target.closest("[data-micro-open]");
  if (microBtn) {
    microOpen = true;
    microJump = microBtn.dataset.microOpen === "minerals" ? "micro-minerals" : "";
    render();
    return;
  }
  if (e.target.closest("#micro-close")) {
    microOpen = false;
    render();
    return;
  }
  if (e.target.closest("#chart-expand")) {
    chartOpen = true;
    chartLo = 0;
    chartHi = -1;
    render();
    return;
  }
  if (e.target.closest("#demo-reset")) {
    resetDemo();
    return;
  }
  if (e.target.closest("#chart-close")) {
    chartOpen = false;
    sliceDrag = "";
    render();
    return;
  }
  const navBtn = e.target.closest("[data-nav]");
  if (navBtn) {
    chartOpen = false;
    microOpen = false;
    sliceDrag = "";
    const next = navBtn.dataset.nav;
    const keepPlate = next === "search" || (next === "add" && (view === "add" || view === "search"));
    if (!keepPlate) {
      editingMeal = "";
      plate = [];
    }
    if (next === "search") {
      searchReturn = view === "foods" ? "foods" : "add";
      lookup = { q: "", saved: [], found: [], status: "", form: null };
      editingId = "";
      skipCapture = true;
    }
    view = next;
    notice = "";
    if (view !== "search") {
      lookup.form = null;
      skipCapture = true;
    }
    render();
    return;
  }
  // The target is the icon inside the button, where a real tap lands.
  if (e.target.closest("#plate-mic")) { toggleSpeech(); return; }
  const meal = e.target.closest("[data-meal]");
  if (meal) { draft.meal = meal.dataset.meal; render(); return; }
  if (e.target.id === "unit-toggle") {
    // The amount follows the unit: one piece weighs the food's gram weight.
    const grams = Number(selectedFood()?.servingGrams) || 0;
    const amount = Number(draft.amount);
    const toGrams = selectedUnit() === "count";
    draft.unit = toGrams ? "g" : "count";
    if (grams > 0 && amount > 0) draft.amount = String(Math.round((toGrams ? amount * grams : amount / grams) * 100) / 100);
    render();
    return;
  }
  if (e.target.id === "read-plate") { readPlateLine(); return; }
  if (e.target.id === "save-entry") { addEntry(); return; }
  const markBox = e.target.closest("[data-uncounted]");
  if (markBox) {
    saveDayMark(markBox.dataset.uncounted, markBox.id === "uncounted-tile");
    return;
  }
  if (e.target.id === "add-another") { addAnother(); return; }
  if (e.target.id === "save-supplements") { saveSupplementTicks(); return; }
  const plateRemove = e.target.closest("[data-plate]");
  if (plateRemove) {
    plate.splice(Number(plateRemove.dataset.plate), 1);
    render();
    return;
  }
  const foodPick = e.target.closest("[data-food]");
  if (foodPick) {
    const picked = currentFoods().find((item) => item.id === foodPick.dataset.food);
    if (!picked) return;
    draft.category = picked.category;
    draft.foodId = picked.id;
    draft.unit = picked.unit;
    draft.amount = servingAmount(picked);
    draft.foodQuery = "";
    render();
    return;
  }
  const tick = e.target.closest("[data-supp]");
  if (tick) {
    ensureSupplementChecks();
    const foodId = tick.dataset.supp;
    const n = Number(tick.dataset.n) || 0;
    const current = Number(supplementChecks[foodId]) || 0;
    supplementChecks[foodId] = current === n ? n - 1 : n;
    render();
    return;
  }
  if (e.target.id === "supp-add") {
    const foodId = document.getElementById("supp-food")?.value || "";
    const count = Math.max(1, Math.round(Number(document.getElementById("supp-count")?.value) || 1));
    if (!foodId) {
      notice = "Choose a supplement.";
      render();
      return;
    }
    const list = (goals().supplements || []).filter((item) => item.foodId && item.foodId !== foodId);
    list.push({ foodId, count });
    writeSupplements(list);
    supplementChecks = null;
    notice = "";
    render();
    return;
  }
  if (e.target.id === "exercise-add") {
    const name = document.getElementById("exercise-add-name")?.value.trim() || "";
    const list = exerciseSets();
    if (name && !list.includes(name)) writeExercises([...list, name]);
    notice = "";
    render();
    return;
  }
  const exerciseRemove = e.target.closest("[data-exercise-remove]");
  if (exerciseRemove) {
    const index = Number(exerciseRemove.dataset.exerciseRemove);
    writeExercises(exerciseSets().filter((_, itemIndex) => itemIndex !== index));
    render();
    return;
  }
  const suppRemove = e.target.closest("[data-supp-remove]");
  if (suppRemove) {
    writeSupplements((goals().supplements || []).filter((item) => item.foodId !== suppRemove.dataset.suppRemove));
    supplementChecks = null;
    render();
    return;
  }
  if (e.target.id === "delete-food") { deleteFood(editingId); return; }
  const del = e.target.closest("[data-del]");
  if (del) { deleteEntry(del.dataset.del); return; }
  const mealEdit = e.target.closest("[data-meal-edit]");
  if (mealEdit) { beginEditMeal(mealEdit.dataset.mealEdit); return; }
  const jump = e.target.closest("[data-date]");
  if (jump) { date = jump.dataset.date; view = "today"; render(); return; }
  const openCat = e.target.closest("[data-open-cat]");
  if (openCat) {
    menuCategory = openCat.dataset.openCat;
    editingId = "";
    lookup.form = null;
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "cat-back") {
    menuCategory = null;
    editingId = "";
    lookup.form = null;
    skipCapture = true;
    render();
    return;
  }
  const edit = e.target.closest("[data-edit]");
  if (edit) {
    skipCapture = true;
    lookup.form = null;
    editingId = edit.dataset.edit;
    scrollTarget = "food-editor";
    render();
    return;
  }
  const pick = e.target.closest("[data-pick]");
  if (pick) {
    const index = Number(pick.dataset.pick);
    const saved = lookup.saved.map((f) => ({ kind: "saved", food: f }));
    const found = lookup.found.map((f) => ({ kind: "new", food: f }));
    const item = [...saved, ...found][index];
    if (!item) return;
    if (item.kind === "saved") {
      draft.category = item.food.category;
      draft.foodId = item.food.id;
      draft.unit = item.food.unit;
      draft.amount = servingAmount(item.food);
      view = "add";
      render();
      return;
    }
    const food = item.food;
    skipCapture = true;
    lookup.form = formFromSearch(food);
    scrollTarget = "food-editor";
    render();
    return;
  }
  if (e.target.id === "scale-serving") {
    applyServingResize();
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "read-label" || e.target.id === "read-label-file") {
    if (!labelReading) {
      const inputId = e.target.id === "read-label-file" ? "label-file" : "label-photo";
      document.getElementById(inputId)?.click();
    }
    return;
  }
  if (e.target.id === "search-go") {
    const box = document.getElementById("q");
    runSearch(box ? box.value : lookup.q);
    return;
  }
  if (e.target.id === "search-back") {
    skipCapture = true;
    lookup.form = null;
    view = searchReturn === "foods" ? "foods" : "add";
    render();
    return;
  }
  if (e.target.id === "blank-food") {
    skipCapture = true;
    lookup.form = {
      name: lookup.q, category: "", newCategory: false, newCategoryName: "",
      kcal: "", protein: "", fat: "", sat: "", carb: "", sugar: "", fiber: "", cholesterol: "",
      source: "Typed from a label", serving: "100", servingUnit: "g", numberBasis: 100,
      micros: blankMicros(), showMicros: false,
      recipe: [], recipeNote: "", recipeQuery: "", showRecipe: false,
    };
    scrollTarget = "food-editor";
    render();
    return;
  }
  if (e.target.id === "show-micros") {
    captureFoodForm();
    if (lookup.form) lookup.form.showMicros = true;
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "show-recipe") {
    captureFoodForm();
    if (lookup.form) {
      lookup.form.showRecipe = true;
      if (!Array.isArray(lookup.form.recipe)) lookup.form.recipe = [];
    }
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "recipe-hide") {
    captureFoodForm();
    if (lookup.form) lookup.form.showRecipe = false;
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "recipe-fill") {
    captureFoodForm();
    if (lookup.form) fillFormFromRecipe(lookup.form);
    skipCapture = true;
    render();
    return;
  }
  const recipeAdd = e.target.closest("[data-recipe-add]");
  if (recipeAdd) {
    captureFoodForm();
    const picked = currentFoods().find((item) => item.id === recipeAdd.dataset.recipeAdd);
    if (lookup.form && picked) {
      lookup.form.recipe = [...(lookup.form.recipe || []), { foodId: picked.id, amount: trimNum(recipeStartAmount(picked)), unit: picked.unit }];
      lookup.form.recipeQuery = "";
      lookup.form.showRecipe = true;
    }
    skipCapture = true;
    render();
    return;
  }
  const recipeRemove = e.target.closest("[data-recipe-remove]");
  if (recipeRemove) {
    captureFoodForm();
    if (lookup.form) lookup.form.recipe = (lookup.form.recipe || []).filter((_, index) => index !== Number(recipeRemove.dataset.recipeRemove));
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "add-trigger") {
    editingId = "";
    lookup.form = blankTriggerForm();
    notice = "";
    skipCapture = true;
    scrollTarget = "food-editor";
    render();
    return;
  }
  if (e.target.id === "trigger-cancel") {
    editingId = "";
    lookup.form = null;
    skipCapture = true;
    render();
    return;
  }
  if (e.target.id === "save-trigger" || e.target.id === "update-trigger") { saveTrigger(); return; }
  if (e.target.id === "save-food") { captureFoodForm(); beforeFoodSave(); saveNewFood(); return; }
  if (e.target.id === "update-food") { captureFoodForm(); beforeFoodSave(); updateFood(); return; }
  if (e.target.id === "cancel-edit") {
    editingMeal = "";
    plate = [];
    draft.amount = "";
    draft.foodId = "";
    draft.foodQuery = "";
    view = "today";
    render();
    return;
  }
  if (e.target.id === "download") { downloadLog(); return; }
  if (e.target.id === "download-range") {
    if (!logFrom || !logTo || logFrom > logTo) {
      notice = "Choose a start date and an end date.";
      render();
      return;
    }
    downloadLog(logFrom, logTo);
    return;
  }
  if (e.target.id === "export") {
    if (demoOn) {
      notice = "The demo profile keeps no backup. Choose your own name to download one.";
      render();
      return;
    }
    download("diet-log-backup.json", JSON.stringify({ foods: state.foods, entries: state.entries, days: state.days, goals: state.goals }, null, 2), "application/json");
  }
  if (e.target.id === "save-config") {
    // A phone that connects a database goes to its own profiles.
    if (demoOn) person = PEOPLE[0].id;
    saveConfig({
      supabaseUrl: document.getElementById("sb-url").value,
      supabaseKey: document.getElementById("sb-key").value,
      usdaKey: document.getElementById("usda-key").value,
    });
    resetClient();
    boot();
  }
}

function onChange(e) {
  if (e.target.id === "speech-lang") {
    localStorage.setItem("diet-log-speech-lang", e.target.value);
    return;
  }
  if (e.target.id === "label-photo" || e.target.id === "label-file") {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (file) readLabelPhoto(file);
    return;
  }
  if (e.target.id === "person") {
    person = e.target.value;
    // Demo is never saved as the phone's name, so a reload goes back to the last real name.
    if (person !== "demo") localStorage.setItem("diet-log-person", person);
    const leftDemo = demoOn && person !== "demo";
    syncDemo();
    clearPersonScreen();
    render();
    // The phone's own days may have moved on while the demo was in view.
    if (leftDemo) refreshRemote();
    return;
  }
  if (e.target.id === "date") { date = e.target.value || todayISO(); supplementChecks = null; render(); return; }
  if (e.target.dataset.suppCount) {
    const foodId = e.target.dataset.suppCount;
    const count = Math.max(1, Math.round(Number(e.target.value) || 1));
    writeSupplements((goals().supplements || []).map((item) => item.foodId === foodId ? { ...item, count } : item));
    supplementChecks = null;
    render();
    return;
  }
  if (e.target.id === "exercise") {
    saveDayFromInputs("activity");
    render();
    return;
  }
  const exerciseName = e.target.closest("[data-exercise-name]");
  if (exerciseName) {
    renameExercise(Number(exerciseName.dataset.exerciseName), exerciseName.value);
    render();
    return;
  }
  if (e.target.id === "log-from" || e.target.id === "log-to") {
    logFrom = document.getElementById("log-from")?.value || "";
    logTo = document.getElementById("log-to")?.value || "";
    logRangeCustom = true;
    chartLo = 0;
    chartHi = -1;
    render();
    return;
  }
  if (e.target.id === "nf-cat") { render(); return; }
  if (e.target.id === "category") {
    draft.category = e.target.value;
    draft.foodId = "";
    draft.unit = "";
    draft.amount = "";
    render();
    return;
  }
  if (e.target.id === "food") {
    draft.foodId = e.target.value;
    draft.unit = allowedUnit(selectedFood(), "");
    draft.amount = servingAmount(selectedFood());
    render();
    return;
  }
  if (e.target.dataset.goal) { saveGoalField(e.target.dataset.goal, e.target.value); return; }
  if (e.target.dataset.min) { saveMinimum(e.target.dataset.bag, e.target.dataset.min, e.target.value); return; }
  if (e.target.id === "import" && e.target.files?.[0]) {
    const file = e.target.files[0];
    if (demoOn) {
      e.target.value = "";
      notice = "The demo profile takes no backup. Choose your own name to restore one.";
      render();
      return;
    }
    file.text().then(async (text) => {
      const data = JSON.parse(text);
      if (data.foods) state.foods = data.foods.map(normalizeFood);
      if (data.entries) state.entries = data.entries;
      if (data.days) state.days = data.days;
      if (data.goals) state.goals = { ...defaultGoals(), ...data.goals };
      persist();
      if (mode === "shared") {
        await cloud(async () => {
          for (const food of state.foods) await pushFood(food);
          for (const entry of state.entries) await pushEntry(entry);
          for (const day of state.days) await pushDay(day);
          for (const [who, g] of Object.entries(state.goals)) await pushGoals(who, g);
        });
      }
      notice = "Backup imported.";
      render();
    }).catch(() => { notice = "That file is not a diet log backup."; render(); });
  }
}

async function readPlateLine() {
  plateLine = document.getElementById("plate-line")?.value || plateLine;
  const text = plateLine.trim();
  if (!text || plateReading) {
    plateNote = text ? plateNote : "Type what you ate.";
    render();
    return;
  }
  plateReading = true;
  // A dish with a recipe named in the line puts its foods on the plate first. The model reads what is left.
  const typed = expandRecipes(text);
  const notes = typed.notes.join(" ");
  if (!typed.rest) {
    plateReading = false;
    plateNote = notes;
    render();
    return;
  }
  plateNote = [notes, notes ? "Reading the rest…" : "Reading the line…"].filter(Boolean).join(" ");
  render();
  // A dish with a recipe is typed, so the model never sees it and cannot add it as one food.
  const foods = withoutRecipes(currentFoods()).map((food) => ({
    id: food.id,
    name: food.name,
    unit: food.unit === "ml" || food.unit === "count" ? food.unit : "g",
  }));
  const giveUp = new AbortController();
  const giveUpTimer = setTimeout(() => giveUp.abort(), plateWaitMs);
  try {
    const response = await fetch("/api/plate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: giveUp.signal,
      body: JSON.stringify({ text: typed.rest, foods }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      plateNote = [notes, data.error || "The plate reader did not answer."].filter(Boolean).join(" ");
      return;
    }
    const added = [];
    for (const item of data.items || []) {
      if (!foods.some((food) => food.id === item.id)) continue;
      const amount = String(item.amount);
      const existing = plate.find((line) => line.foodId === item.id);
      // What is read after a trigger adds to the line the trigger put there. Any other line takes the new amount.
      const summed = existing ? summedAmount(existing, item.unit, amount, currentFoods().find((food) => food.id === item.id)) : null;
      if (summed !== null) existing.amount = trimNum(summed);
      else if (existing && !existing.recipe) existing.amount = amount;
      else plate.push({ foodId: item.id, amount, unit: item.unit, name: item.name });
      added.push(item.name);
    }
    const missed = (data.unmatched || []).filter(Boolean);
    // A food the reader left out is named, so a line never loses a food in silence.
    const addedIds = new Set(plate.map((line) => line.foodId));
    const leftOut = [...new Set([...(data.dropped || []).map(String), ...missedFoods(typed.rest, foods, addedIds)])];
    const notAdded = leftOut.length ? ` Not added: ${leftOut.join(", ")}.` : "";
    const read = added.length
      ? `Matched ${added.join(", ")}.${missed.length ? ` Not on the menu: ${missed.join(", ")}.` : ""}${notAdded}`
      : `Nothing on the menu matched the rest of that line.${notAdded}`;
    plateNote = [notes, read].filter(Boolean).join(" ");
  } catch {
    plateNote = [notes, "The plate reader did not answer. Tap Read this line again."].filter(Boolean).join(" ");
  } finally {
    clearTimeout(giveUpTimer);
    plateReading = false;
    render();
  }
}

function onInput(e) {
  if (e.target.id === "plate-line") {
    plateLine = e.target.value;
    // Words typed while the microphone is on join the text the microphone writes after.
    if (listening) {
      speechBase = plateLine.replace(/\s+$/, "");
      speechFinal = "";
      speechInterim = "";
    }
    return;
  }
  if (e.target.id === "trigger-name") {
    if (lookup.form) lookup.form.name = e.target.value;
    return;
  }
  if (e.target.id === "recipe-query") {
    if (lookup.form) lookup.form.recipeQuery = e.target.value;
    render();
    return;
  }
  const recipeAmount = e.target.closest("[data-recipe-amount]");
  if (recipeAmount) {
    const index = Number(recipeAmount.dataset.recipeAmount);
    if (lookup.form?.recipe?.[index]) lookup.form.recipe[index].amount = e.target.value;
    render();
    return;
  }
  const plateAmount = e.target.closest("[data-plate-amount]");
  if (plateAmount) {
    const index = Number(plateAmount.dataset.plateAmount);
    if (plate[index]) plate[index].amount = e.target.value;
    render();
    return;
  }
  if (e.target.id === "amount") {
    draft.amount = e.target.value;
    const box = document.getElementById("portion");
    if (box) box.innerHTML = portionHTML(portionForDraft());
    return;
  }
  if (e.target.id === "food-query") {
    draft.foodQuery = e.target.value;
    render();
    return;
  }
  if (e.target.id === "minutes" || e.target.id === "steps" || e.target.id === "avg-hr") { saveDayFromInputs("activity"); return; }
  if (e.target.id === "burned" || e.target.id === "weight") { saveDayFromInputs(); return; }
  if (e.target.id === "food-filter") {
    draft.foodFilter = e.target.value;
    render();
    return;
  }
  if (e.target.id === "q") {
    lookup.q = e.target.value;
  }
}

async function applyBundledConfig() {
  try {
    const bundled = await import("./config.local.js");
    if (bundled.supabaseUrl && bundled.supabaseKey) {
      const existing = loadConfig();
      saveConfig({
        supabaseUrl: bundled.supabaseUrl,
        supabaseKey: bundled.supabaseKey,
        usdaKey: existing.usdaKey || "",
      });
    }
  } catch {
    // The hosted site has no config.local.js. Goals still accepts a pasted key.
  }
}

function mergeRemoteDays(remoteDays, localDays) {
  const local = new Map(localDays.map((day) => [`${day.person}|${day.date}`, day]));
  return remoteDays.map((day) => {
    const previous = local.get(`${day.person}|${day.date}`) || {};
    return {
      ...day,
      steps: day.steps == null ? (previous.steps || 0) : day.steps,
      minutes: day.minutes == null ? (previous.minutes || 0) : day.minutes,
      weight: day.weight == null ? previous.weight : day.weight,
      avgHr: day.avgHr == null ? previous.avgHr : day.avgHr,
      uncounted: day.uncounted == null ? (previous.uncounted || "") : day.uncounted,
    };
  });
}

// Sends the days whose mark has not reached the database yet. A day whose send fails again keeps waiting.
async function sendUnsentMarks() {
  for (const key of [...unsentDays]) {
    const day = state.days.find((item) => `${item.person}|${item.date}` === key);
    if (!day) {
      unsentDays = unsentDays.filter((item) => item !== key);
      saveUnsentDays(unsentDays);
      continue;
    }
    try {
      await pushDayTracked(day);
    } catch {
      // The day stays in the list for the next sync.
    }
  }
}

async function refreshRemote() {
  if (pulling || preview || demoOn) return;
  pulling = true;
  const version = stateVersion;
  const epoch = demoEpoch;
  let stale = false;
  let again = false;
  // A pull that was on its way when the demo came into view is dropped, and runs again once the phone's own
  // profile is back. Its result belongs to a moment before the demo, and the demo state is never replaced.
  const demoCame = () => {
    if (epoch === demoEpoch) return false;
    stale = true;
    again = true;
    return true;
  };
  try {
    const remote = await pullRemote(foodsSeed);
    if (demoCame()) return;
    // Marks that waited for the uncounted column go up before this pull replaces the days on the device.
    if (remote.state && remote.hasUncounted && unsentDays.length) {
      await sendUnsentMarks();
      const pulled = await pullRemote(foodsSeed);
      if (pulled.state) remote.state = pulled.state;
      if (demoCame()) return;
    }
    if (version !== stateVersion) {
      stale = true;
      return;
    }
    if (remote.state) {
      const localDays = state.days;
      state = remote.state;
      state.days = mergeRemoteDays(state.days, localDays);
      mode = "shared";
      syncError = "";
      lastPull = Date.now();
      flushLocal();
      await repairEntryUnits();
      await repairStepOnlyBurn();
      flushLocal();
    } else if (mode !== "shared") {
      mode = "local";
      // A phone that holds no keys is simply on its own; the plain banner says how to connect.
      const keys = loadConfig();
      syncError = keys.supabaseUrl && keys.supabaseKey ? remote.error || "" : "";
      await repairEntryUnits();
      await repairStepOnlyBurn();
    } else {
      syncError = remote.error || "";
    }
  } catch (err) {
    if (demoCame() || version !== stateVersion) {
      stale = true;
      return;
    }
    syncError = err.message || String(err);
    if (mode !== "shared") mode = "local";
  } finally {
    pulling = false;
    ready = true;
    if (!stale) render();
    if (again && !demoOn) refreshRemote();
  }
}

async function boot() {
  demoOn = false;
  realState = null;
  realDate = null;
  await applyBundledConfig();
  state = loadLocal(foodsSeed);
  if (preview) {
    state.entries = [];
    state.days = [];
    applyPreview();
  }
  if (!PEOPLE.some((p) => p.id === person)) person = "surya";
  // A phone that saved no name and holds no database keys opens on the demo profile.
  const saved = localStorage.getItem("diet-log-person");
  const keys = loadConfig();
  if (!preview && !params.has("e2e") && person !== "demo" && !saved && !(keys.supabaseUrl && keys.supabaseKey)) person = "demo";
  if (preview || params.has("e2e")) {
    await repairEntryUnits();
    await repairStepOnlyBurn();
    render();
    if (params.has("e2e")) {
      ready = true;
      await runE2E();
      return;
    }
    ready = true;
    render();
    return;
  }
  render();
  await refreshRemote();
}

async function runE2E() {
  state.entries = [];
  person = "surya";
  date = todayISO();
  const chicken = state.foods.find((f) => f.name.startsWith("Chicken Breast"));
  draft = { meal: "Lunch", category: chicken.category, foodId: chicken.id, amount: "180", unit: "g" };
  view = "add";
  render();
  await addEntry();
  const samb = searchDishes(dishes, "cayote sambhar")[0];
  lookup.form = {
    name: "Watery chayote dal sambhar",
    category: samb.category,
    kcal: samb.kcal,
    protein: samb.protein,
    fat: fatTotal(samb),
    sat: "",
    carb: carbTotal(samb),
    sugar: samb.sugar,
    fiber: samb.fiber,
    source: samb.source,
  };
  view = "search";
  render();
  await saveNewFood();
  draft.amount = "350";
  draft.unit = "g";
  await addEntry();
  const text = document.body.innerText;
  const pass = text.includes("Chicken") && text.includes("chayote") && text.includes("350");
  // A real tap on the box lands on its icon or label, so the clicks here start there.
  view = "today";
  render();
  document.querySelector("#uncounted-tile svg")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const marked = document.querySelector("#uncounted-tile")?.classList.contains("done") && Boolean(document.getElementById("uncounted-note"));
  document.querySelector("#uncounted-tile span")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const cleared = !document.querySelector("#uncounted-tile")?.classList.contains("done") && !document.getElementById("uncounted-note");
  // A dish with a recipe: its foods add up to the dish's numbers, and naming it in the plate line adds them.
  const wheyFood = state.foods.find((f) => f.name.includes("Whey"));
  const chiaFood = state.foods.find((f) => f.name.startsWith("Chia"));
  const toast = {
    id: "e2e-recipe-dish", name: "E2E recipe toast", category: "Added foods", unit: "count", servingCount: 1, servingGrams: null,
    servingLabel: "1 count", perAmount: 1, kcal: 0, protein: 0, fatUnsat: 0, fatSat: 0, fatSplit: true, carbOther: 0, sugar: 0,
    fiber: 0, sugarKnown: true, cholesterolKnown: false, micros: {}, source: "", approx: false, listId: "home",
    recipe: [{ foodId: wheyFood.id, amount: 2, unit: "count" }, { foodId: chiaFood.id, amount: 15, unit: "g" }],
  };
  state.foods.push(toast);
  const summed = recipeTotals(cleanRecipe(toast.recipe, state.foods), state.foods);
  const sumOk = Math.abs(summed.kcal - 330) < 0.05 && Math.abs(summed.protein - 50) < 0.05;
  plate = [];
  const typed = expandRecipes("2 e2e recipe toast and 15 g chia");
  const linesOk = plate.length === 2 && plate[0].name === wheyFood.name && plate[0].amount === "4" && plate[1].amount === "30" && typed.rest === "15 g chia";
  // A shorter name works too ("e2e toast" for "E2E recipe toast"), and the model never sees a dish with a recipe.
  const typedShort = expandRecipes("1 e2e toast");
  const shortOk = typedShort.rest === "" && plate.length === 2 && plate[0].amount === "2";
  const catalogOk = !withoutRecipes(state.foods).some((f) => f.id === toast.id);
  view = "search";
  lookup.form = formFromFood(toast);
  render();
  const rows0 = document.querySelectorAll("[data-recipe-amount]").length === 2;
  // A real tap lands on a button's inner part, so the clicks here start there.
  document.querySelector('[data-recipe-remove="1"]')?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const rows1 = document.querySelectorAll("[data-recipe-amount]").length === 1;
  document.getElementById("recipe-query").value = "chia";
  document.getElementById("recipe-query").dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("[data-recipe-add] b")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const rows2 = document.querySelectorAll("[data-recipe-amount]").length === 2 && lookup.form.recipe[1].foodId === chiaFood.id && lookup.form.recipeQuery === "";
  document.getElementById("recipe-fill")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const filled = lookup.form.kcal === "330" && lookup.form.serving === "1" && lookup.form.servingUnit === "count" && String(lookup.form.source).startsWith("From its recipe");
  const recipe = sumOk && linesOk && shortOk && catalogOk && rows0 && rows1 && rows2 && filled;
  state.foods = state.foods.filter((f) => f.id !== toast.id);
  lookup.form = null;
  skipCapture = true;
  plate = [];
  // A trigger made in the Menu: a name and its foods. It is saved with the numbers they add up to, listed
  // under Triggers, and its typed name puts the foods on the plate.
  menuCategory = null;
  draft.foodFilter = "";
  view = "foods";
  lookup.form = blankTriggerForm();
  render();
  const newFormOk = Boolean(document.getElementById("save-trigger")) && Boolean(document.getElementById("recipe-query")) && !document.getElementById("recipe-fill");
  document.getElementById("trigger-name").value = "E2E trigger";
  document.getElementById("trigger-name").dispatchEvent(new Event("input", { bubbles: true }));
  lookup.form.recipe = [{ foodId: wheyFood.id, amount: 2, unit: "count" }, { foodId: chiaFood.id, amount: 15, unit: "g" }];
  await saveTrigger();
  const triggerFood = state.foods.find((f) => f.name === "E2E trigger");
  const savedOk = Boolean(triggerFood) && isTrigger(triggerFood) && triggerFood.trigger === true && triggerFood.unit === "count" && Math.abs(triggerFood.kcal - 330) < 0.05 && triggerFood.recipe.length === 2 && String(triggerFood.source).startsWith("From its recipe");
  const listedOk = Boolean(document.querySelector(`[data-edit="${triggerFood?.id}"]`)) && !document.getElementById("save-trigger") && !menuFoods().some((f) => f.id === triggerFood?.id);
  plate = [];
  const typedTrigger = expandRecipes("1 e2e trigger");
  const typedOk = typedTrigger.rest === "" && plate.length === 2 && plate[0].amount === "2";
  // Tapping the saved trigger opens its form, and Cancel closes it.
  editingId = triggerFood?.id || "";
  lookup.form = null;
  render();
  const reopenedOk = document.getElementById("update-trigger")?.textContent === "Save changes" && document.getElementById("trigger-name")?.value === "E2E trigger" && document.getElementById("recipe-amount-0")?.value === "2";
  document.getElementById("trigger-cancel")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const cancelOk = !document.getElementById("update-trigger") && !editingId;
  // What is read after a trigger's name adds to the lines the trigger put there. A canned answer stands in
  // for the model.
  plate = [];
  const realFetch = window.fetch;
  let asked = "";
  window.fetch = async (input, init = {}) => {
    asked = JSON.parse(init.body).text;
    return new Response(JSON.stringify({ items: [
      { id: wheyFood.id, name: wheyFood.name, amount: 1, unit: "count" },
      { id: chiaFood.id, name: chiaFood.name, amount: 1, unit: "count" },
    ], unmatched: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  plateLine = "1 e2e trigger and 1 whey, 1 chia";
  await readPlateLine();
  window.fetch = realFetch;
  const summedOk = asked.includes("whey") && asked.includes("chia") && !asked.includes("trigger") && plate.length === 2 && plate[0].amount === "3" && plate[1].unit === "g" && plate[1].amount === "30";
  const trigger = newFormOk && savedOk && listedOk && typedOk && reopenedOk && cancelOk && summedOk;
  state.foods = state.foods.filter((f) => f !== triggerFood);
  lookup.form = null;
  skipCapture = true;
  plate = [];
  // A food the reader leaves out is named in the note, and a reader that does not answer gives up. Canned
  // answers stand in for the reader.
  plateLine = "1 scoop whey and 15 g chia seeds";
  plateNote = "";
  view = "add";
  render();
  window.fetch = async () => new Response(JSON.stringify({ items: [
    { id: wheyFood.id, name: wheyFood.name, amount: 1, unit: "count" },
  ], unmatched: [], dropped: ["Mystery dish"] }), { status: 200, headers: { "content-type": "application/json" } });
  await readPlateLine();
  const noteOk = plate.length === 1 && document.getElementById("plate-hint")?.textContent === "Matched ON Gold Standard 100% Whey. Not added: Mystery dish, Chia Seeds.";
  plateWaitMs = 200;
  window.fetch = (input, init = {}) => new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError"))));
  await readPlateLine();
  window.fetch = realFetch;
  plateWaitMs = 10000;
  const waitOk = document.getElementById("plate-hint")?.textContent === "The plate reader did not answer. Tap Read this line again." && !document.getElementById("read-plate")?.disabled;
  const reader = noteOk && waitOk;
  plate = [];
  plateLine = "";
  // The microphone button, with a scripted recognizer in place of the speech service of the browser. Every
  // tap here starts on the icon inside the button, where a real tap lands.
  const realSpeech = [window.SpeechRecognition, window.webkitSpeechRecognition];
  const speech = { started: 0, aborted: 0, last: null };
  class FakeSpeech {
    constructor() { this.onresult = null; this.onerror = null; this.onend = null; speech.last = this; }
    start() { speech.started += 1; }
    abort() { speech.aborted += 1; }
    say(words, final) {
      // The shape of a real result: each entry of results is a list of alternatives, the first carries the words.
      const result = [{ transcript: words }];
      result.isFinal = final;
      this.onresult?.({ resultIndex: 0, results: [result] });
    }
  }
  window.SpeechRecognition = FakeSpeech;
  window.webkitSpeechRecognition = FakeSpeech;
  const micTap = () => document.querySelector("#plate-mic svg")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  plate = [];
  plateLine = "";
  plateNote = "";
  view = "add";
  render();
  const micIdle = Boolean(document.getElementById("plate-mic")) && !document.getElementById("plate-mic").classList.contains("on") && speech.started === 0;
  document.getElementById("plate-line").value = "15 g chia";
  micTap();
  const micOn = speech.started === 1 && listening && document.getElementById("plate-mic").classList.contains("on") && document.getElementById("plate-mic").getAttribute("aria-pressed") === "true" && speech.last.lang === "en-IN";
  speech.last.say("250 grams of chicken", false);
  const micInterim = document.getElementById("plate-line").value === "15 g chia 250 grams of chicken";
  speech.last.say("250 grams of chicken breast", true);
  speech.last.say("and 300 grams", false);
  await new Promise((resolve) => setTimeout(resolve, SPEECH_PAUSE_MS + 400));
  const micPaused = !listening && speech.aborted === 1 && plateLine === "15 g chia 250 grams of chicken breast and 300 grams" && !document.getElementById("plate-mic").classList.contains("on") && document.getElementById("plate-mic").getAttribute("aria-label") === "Speak the plate";
  micTap();
  speech.last.say("one more line", true);
  micTap();
  const micSecondTap = !listening && speech.aborted === 2 && plateLine.endsWith("one more line");
  micTap();
  view = "today";
  render();
  const micLeft = !listening && speech.aborted === 3 && !document.getElementById("plate-mic");
  view = "add";
  plateLine = "";
  plateNote = "";
  render();
  micTap();
  speech.last.onerror({ error: "not-allowed" });
  speech.last.onend();
  const micRefused = !listening && document.getElementById("plate-hint").textContent === "The microphone is off for this app. Allow it in the browser or phone settings, then tap again.";
  micTap();
  speech.last.onend();
  const micNothing = document.getElementById("plate-hint").textContent === "Nothing heard. Tap the microphone and speak.";
  micTap();
  speech.last.say("2 eggs", true);
  speech.last.onend();
  const micEnded = !listening && plateLine === "2 eggs" && document.getElementById("plate-hint").textContent === "Tap the microphone and say the meal, or type it. Listening stops by itself after a 3 second pause.";
  micTap();
  speechHidden(true);
  const micHidden = !listening && speech.aborted === 4;
  // Seven taps started it seven times, and no drawing of the page ever did.
  const micTouchOnly = speech.started === 7;
  view = "goals";
  render();
  const langShown = document.getElementById("speech-lang")?.value === "en-IN";
  document.getElementById("speech-lang").value = "en-CA";
  document.getElementById("speech-lang").dispatchEvent(new Event("change", { bubbles: true }));
  const langSaved = localStorage.getItem("diet-log-speech-lang") === "en-CA";
  view = "add";
  render();
  micTap();
  const langUsed = speech.last.lang === "en-CA";
  micTap();
  localStorage.removeItem("diet-log-speech-lang");
  // A browser without speech shows the grey crossed-out button, and a tap on it does nothing.
  window.SpeechRecognition = undefined;
  window.webkitSpeechRecognition = undefined;
  plateNote = "";
  render();
  const micOff = document.querySelector(".mic.off")?.disabled === true && !document.getElementById("plate-mic") && document.getElementById("plate-hint").textContent === "One tap matches this line to foods on the menu. Typing a trigger's name adds its foods.";
  document.querySelector(".mic.off svg")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const speechOk = micIdle && micOn && micInterim && micPaused && micSecondTap && micLeft && micRefused && micNothing && micEnded && micHidden && micTouchOnly && langShown && langSaved && langUsed && micOff && speech.started === 8;
  window.SpeechRecognition = realSpeech[0];
  window.webkitSpeechRecognition = realSpeech[1];
  plate = [];
  plateLine = "";
  plateNote = "";
  // The demo profile: ninety days of its own and nothing today. A meal added on it stays in memory, the phone's
  // storage keeps what it had, Reset drops the change, the backup button stands still, and leaving it puts the
  // phone's own log back untouched.
  flushLocal();
  const storedBefore = localStorage.getItem("diet-log-v1");
  const realFoods = state.foods.length;
  const realEntries = state.entries.length;
  const realGoals = JSON.stringify(state.goals);
  const realVersion = stateVersion;
  const today = todayISO();
  person = "demo";
  view = "today";
  render();
  const lastDay = state.days[state.days.length - 1]?.date || "";
  const demoTrigger = state.foods.find((f) => f.name === "Egg sandwich");
  const demoCount = state.entries.length;
  // The demo opens on its last day, where its food is; today on the demo is empty.
  const demoOpen = demoOn && state === demoState && state !== realState && document.getElementById("person")?.value === "demo"
    && [...document.getElementById("person").options].pop()?.textContent === "Demo"
    && document.querySelector(".banner.demo #demo-reset")?.textContent === "Reset"
    && state.days.length === 90 && state.entries.every((entry) => entry.person === "demo")
    && date === lastDay && lastDay < today && document.getElementById("date")?.value === lastDay && dayEntries().length > 0
    && !state.entries.some((entry) => entry.date === today) && Boolean(demoTrigger) && isTrigger(demoTrigger)
    && goals().kcal === demoGoals().kcal && document.body.innerText.includes("2,050");
  date = today;
  render();
  draft = { meal: "Lunch", category: chicken.category, foodId: chicken.id, amount: "180", unit: "g" };
  view = "add";
  render();
  await addEntry();
  const demoAdded = state.entries.some((entry) => entry.person === "demo" && entry.date === date && entry.foodId === chicken.id)
    && realState.entries.length === realEntries && state.entries.length === demoCount + 1;
  saveGoalField("kcal", "2100");
  const demoGoal = goals().kcal === 2100 && JSON.stringify(realState.goals) === realGoals;
  plate = [];
  const typedDemo = expandRecipes("1 egg sandwich");
  const demoTyped = typedDemo.rest === "" && plate.length === 3 && plate.every((line) => line.recipe === demoTrigger?.id);
  view = "goals";
  render();
  document.getElementById("export")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const exportBlocked = document.querySelector(".warn")?.textContent === "The demo profile keeps no backup. Choose your own name to download one.";
  view = "today";
  render();
  document.getElementById("demo-reset")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const demoReset = state === demoState && state.entries.length === demoCount && !state.entries.some((entry) => entry.date === date) && goals().kcal === 2050;
  person = "surya";
  clearPersonScreen();
  render();
  const demoLeft = !demoOn && realState === null && realDate === null && date === today && state.foods.length === realFoods && state.entries.length === realEntries && JSON.stringify(state.goals) === realGoals && !state.foods.some((f) => f.id === demoTrigger?.id);
  const demoStored = localStorage.getItem("diet-log-v1") === storedBefore && localStorage.getItem("diet-log-person") !== "demo" && stateVersion > realVersion;
  const demoOk = demoOpen && demoAdded && demoGoal && demoTyped && exportBlocked && demoReset && demoLeft && demoStored;
  // A food chosen on the Add screen starts at its serving size, which is read from the menu item.
  person = "surya";
  view = "add";
  draft = { meal: "Lunch", category: "", foodId: "", amount: "", unit: "", foodQuery: "" };
  editingMeal = "";
  plate = [];
  render();
  document.getElementById("food-query").value = chicken.name;
  document.getElementById("food-query").dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("[data-food] b")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const servingPick = draft.amount === "100" && draft.unit === "g" && document.getElementById("amount")?.value === "100" && document.getElementById("portion")?.textContent.includes("200");
  await addEntry();
  const loggedServing = state.entries.filter((entry) => entry.date === today && entry.foodId === chicken.id).pop();
  const servingAdded = loggedServing?.amount === 100 && loggedServing?.kcal === 200;
  // A typed number gives way to the next food's serving, through the Food box too.
  view = "add";
  render();
  document.getElementById("amount").value = "150";
  document.getElementById("amount").dispatchEvent(new Event("input", { bubbles: true }));
  const categoryBox = document.getElementById("category");
  categoryBox.value = chicken.category;
  categoryBox.dispatchEvent(new Event("change", { bubbles: true }));
  const servingCleared = draft.amount === "" && draft.foodId === "";
  const eggs = state.foods.find((f) => f.name.includes("whole egg"));
  const foodBox = document.getElementById("food");
  foodBox.value = eggs.id;
  foodBox.dispatchEvent(new Event("change", { bubbles: true }));
  const servingBox = draft.amount === "105" && document.getElementById("amount")?.value === "105";
  lookup.saved = [eggs];
  lookup.found = [];
  view = "search";
  render();
  document.querySelector("[data-pick] b")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const servingSaved = view === "add" && draft.foodId === eggs.id && draft.amount === "105";
  lookup.saved = [];
  // The unit switch carries the amount across: one scoop of whey weighs 31 g.
  document.getElementById("food-query").value = "whey";
  document.getElementById("food-query").dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("[data-food] b")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const wheyPick = draft.amount === "1" && selectedUnit() === "count";
  document.getElementById("unit-toggle")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const toGrams = draft.unit === "g" && draft.amount === "31";
  document.getElementById("amount").value = "62";
  document.getElementById("amount").dispatchEvent(new Event("input", { bubbles: true }));
  document.getElementById("unit-toggle")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const toCount = draft.unit === "count" && draft.amount === "2";
  // A serving changed on the Menu shows at the next pick.
  const foodsBefore = state.foods;
  state.foods = state.foods.map((f) => (f.id === chicken.id ? { ...f, perAmount: 150, servingGrams: 150 } : f));
  document.getElementById("food-query").value = chicken.name;
  document.getElementById("food-query").dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("[data-food] b")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  const servingChanged = draft.amount === "150";
  state.foods = foodsBefore;
  const amountOk = servingPick && servingAdded && servingCleared && servingBox && servingSaved && wheyPick && toGrams && toCount && servingChanged;
  const flag = document.createElement("pre");
  flag.id = "e2e";
  flag.textContent = pass && marked && cleared && recipe && trigger && reader && speechOk && demoOk && amountOk ? "E2E PASS" : `E2E FAIL ${text.slice(0, 300)} box ${marked}/${cleared} recipe ${sumOk}/${linesOk}/${shortOk}/${catalogOk}/${rows0}/${rows1}/${rows2}/${filled} trigger ${newFormOk}/${savedOk}/${listedOk}/${typedOk}/${reopenedOk}/${cancelOk}/${summedOk} reader ${noteOk}/${waitOk} speech ${micIdle}/${micOn}/${micInterim}/${micPaused}/${micSecondTap}/${micLeft}/${micRefused}/${micNothing}/${micEnded}/${micHidden}/${micTouchOnly}/${langShown}/${langSaved}/${langUsed}/${micOff} demo ${demoOpen}/${demoAdded}/${demoGoal}/${demoTyped}/${exportBlocked}/${demoReset}/${demoLeft}/${demoStored} amount ${servingPick}/${servingAdded}/${servingCleared}/${servingBox}/${servingSaved}/${wheyPick}/${toGrams}/${toCount}/${servingChanged} log ${pass}`;
  app.prepend(flag);
}

if (params.has("selftest")) {
  const lines = [...selfTest(foodsSeed), ...demoSelfTest(foodsSeed)];
  const synthetic = [];
  for (let i = 0; i < 125; i++) {
    const cursor = new Date(2026, 6, 25 + i);
    const date = todayISO(cursor);
    const gap = date === "2026-10-29" || (date >= "2026-09-14" && date <= "2026-09-16");
    synthetic.push(gap
      ? { date, gap: true }
      : { date, gap: false, eaten: 1700 + (i % 20) * 35, burn: 2100 + (i % 13) * 25 });
  }
  const svg = logChartSvg(synthetic, 2050);
  const loggedN = synthetic.filter((row) => !row.gap).length;
  const copper = (svg.match(/fill="#e0a15c"/g) || []).length;
  const sage = (svg.match(/fill="#b7c7a4"/g) || []).length;
  const sep = (svg.match(/data-date="2026-09-/g) || []).length / 2;
  const oct = (svg.match(/data-date="2026-10-/g) || []).length / 2;
  const finite = !svg.includes("NaN") && !svg.includes("Infinity");
  lines.push(`${copper === loggedN && sage === loggedN && finite ? "PASS" : "FAIL"} long chart draws every logged day copper ${copper} sage ${sage} of ${loggedN}`);
  lines.push(`${sep === 27 && oct === 30 ? "PASS" : "FAIL"} long chart keeps September and October sep ${sep} oct ${oct}`);
  app.innerHTML = `<pre id="selftest">${lines.join("\n")}</pre>`;
} else {
  app.addEventListener("click", onClick);
  app.addEventListener("change", onChange);
  app.addEventListener("input", onInput);
  app.addEventListener("pointerdown", onChartPointer);
  app.addEventListener("pointermove", onChartPointer);
  app.addEventListener("pointerdown", onSlicePointer);
  app.addEventListener("pointermove", onSlicePointer);
  app.addEventListener("pointerup", onSlicePointer);
  app.addEventListener("pointercancel", onSlicePointer);
  // The app out of sight takes the microphone off, and nothing starts it again by itself.
  document.addEventListener("visibilitychange", () => speechHidden(document.hidden));
  window.addEventListener("pagehide", () => speechHidden(true));
  window.addEventListener("resize", () => {
    const pop = document.getElementById("chart-pop");
    if (!pop) return;
    pop.classList.toggle("rotate", window.innerHeight > window.innerWidth);
  });
  document.addEventListener("keydown", (e) => {
    if (onSliceKey(e)) return;
    if (e.key === "Enter" && e.target?.id === "q") {
      e.preventDefault();
      runSearch(e.target.value);
      return;
    }
    if (e.key === "Escape" && (chartOpen || microOpen)) {
      chartOpen = false;
      microOpen = false;
      sliceDrag = "";
      render();
    }
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      flushPending();
      return;
    }
    // A full reload is about 1 MB. Skip it when this phone just loaded the log.
    if (mode === "shared" && Date.now() - lastPull > 15000) refreshRemote();
  });
  window.addEventListener("pagehide", flushPending);
  boot();
}
