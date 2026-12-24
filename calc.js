export const PEOPLE = [
  { id: "surya", name: "Surya" },
  { id: "sahi", name: "Sahi" },
  { id: "nonu", name: "Nonu" },
  // The demo profile comes last everywhere. Its data lives in demo.js and never in the goals of the real people.
  { id: "demo", name: "Demo" },
];

export function listForPerson(personId) {
  return personId === "nonu" ? "nonu" : "home";
}

export function normalizeFood(food) {
  const listId = food.listId === "nonu" ? "nonu" : "home";
  return food.listId === listId ? food : { ...food, listId };
}

export const MEALS = ["Breakfast", "Lunch", "Snack", "Dinner", "Protocol"];

export const VITAMINS = [
  ["vit_a", "Retinol - A", "mcg"],
  ["vit_b1", "Thiamine - B1", "mg"],
  ["vit_b2", "Riboflavin - B2", "mg"],
  ["vit_b3", "Niacin - B3", "mg"],
  ["vit_b4", "Adenine - B4", "mg"],
  ["vit_b5", "Pantothenic acid - B5", "mg"],
  ["vit_b6", "Pyridoxine - B6", "mg"],
  ["vit_b7", "Biotin - B7", "mcg"],
  ["vit_b9", "Folate - B9", "mcg"],
  ["vit_b12", "Cobalamin - B12", "mcg"],
  ["vit_c", "Ascorbic acid - C", "mg"],
  ["vit_d", "Calciferol - D", "mcg"],
  ["vit_e", "Tocopherol - E", "mg"],
  ["vit_k", "Phylloquinone - K", "mcg"],
];

export const MINERALS = [
  ["min_na", "Sodium", "mg"],
  ["min_k", "Potassium", "mg"],
  ["min_ca", "Calcium", "mg"],
  ["min_fe", "Iron", "mg"],
  ["min_zn", "Zinc", "mg"],
  ["min_i", "Iodine", "mcg"],
  ["min_mg", "Magnesium", "mg"],
  ["min_mn", "Manganese", "mg"],
  ["min_cr", "Chromium", "mcg"],
  ["min_cu", "Copper", "mg"],
  ["min_mo", "Molybdenum", "mcg"],
  ["min_p", "Phosphorus", "mg"],
  ["min_se", "Selenium", "mcg"],
];

const VITAMIN_MIN = {
  vit_a: 50, vit_b1: 0.1, vit_b2: 0.05, vit_b3: 1, vit_b4: 1,
  vit_b5: 0.5, vit_b6: 0.1, vit_b7: 3, vit_b9: 20, vit_b12: 0.5,
  vit_c: 10, vit_d: 1, vit_e: 1, vit_k: 5,
};

const MINERAL_MIN = {
  min_na: 50, min_k: 150, min_ca: 50, min_fe: 1, min_zn: 1, min_i: 15,
  min_mg: 20, min_mn: 0.1, min_cr: 1, min_cu: 0.1, min_mo: 5, min_p: 50, min_se: 5,
};

// Recommended daily amounts for the three people. Surya and Sahi use the US National Academies figures that
// Health Canada also uses, for men 31-50 and women 19-30. Nonu uses India's ICMR 2020 figures for the
// nutrients it publishes, and the Canadian figures for women 31-50 for the rest. fiber is in grams.
const RECOMMENDED = {
  surya: {
    vit_a: 900, vit_b1: 1.2, vit_b2: 1.3, vit_b3: 16, vit_b4: 0, vit_b5: 5, vit_b6: 1.3, vit_b7: 30,
    vit_b9: 400, vit_b12: 2.4, vit_c: 90, vit_d: 15, vit_e: 15, vit_k: 120,
    min_na: 1500, min_k: 3400, min_ca: 1000, min_fe: 8, min_zn: 11, min_i: 150, min_mg: 420,
    min_mn: 2.3, min_cr: 35, min_cu: 0.9, min_mo: 45, min_p: 700, min_se: 55, fiber: 38,
  },
  sahi: {
    vit_a: 700, vit_b1: 1.1, vit_b2: 1.1, vit_b3: 14, vit_b4: 0, vit_b5: 5, vit_b6: 1.3, vit_b7: 30,
    vit_b9: 400, vit_b12: 2.4, vit_c: 75, vit_d: 15, vit_e: 15, vit_k: 90,
    min_na: 1500, min_k: 2600, min_ca: 1000, min_fe: 18, min_zn: 8, min_i: 150, min_mg: 310,
    min_mn: 1.8, min_cr: 25, min_cu: 0.9, min_mo: 45, min_p: 700, min_se: 55, fiber: 25,
  },
  nonu: {
    vit_a: 840, vit_b1: 1.7, vit_b2: 2.4, vit_b3: 14, vit_b4: 0, vit_b5: 5, vit_b6: 1.9, vit_b7: 30,
    vit_b9: 220, vit_b12: 2.2, vit_c: 65, vit_d: 15, vit_e: 15, vit_k: 90,
    min_na: 1500, min_k: 2600, min_ca: 1000, min_fe: 29, min_zn: 13, min_i: 150, min_mg: 370,
    min_mn: 1.8, min_cr: 25, min_cu: 0.9, min_mo: 45, min_p: 700, min_se: 55, fiber: 25,
  },
};

// Harmful daily doses for adults: the US National Academies tolerable upper intake levels. Sodium uses its
// chronic-disease line, because no upper level is set. A nutrient left out has no known harmful dose.
export const HARMFUL = {
  vit_a: 3000, vit_b3: 35, vit_b6: 100, vit_b9: 1000, vit_c: 2000, vit_d: 100, vit_e: 1000,
  min_na: 2300, min_ca: 2500, min_fe: 45, min_zn: 40, min_i: 1100, min_mg: 350, min_mn: 11,
  min_cu: 10, min_mo: 2000, min_p: 4000, min_se: 400,
};

const MICRO_ALIAS = {
  Vit_A_mcg: "vit_a", Vit_B1_mg: "vit_b1", Vit_B2_mg: "vit_b2", Vit_B3_mg: "vit_b3",
  Vit_B4: "vit_b4", Vit_B5_mg: "vit_b5", Vit_B6_mg: "vit_b6", Vit_B7_mcg: "vit_b7",
  Vit_B9_mcg: "vit_b9", Vit_B12_mcg: "vit_b12", Vit_C_mg: "vit_c", Vit_D_mcg: "vit_d",
  Vit_E_mg: "vit_e", Vit_K_mcg: "vit_k",
  Min_Na_mg: "min_na", Min_K_mg: "min_k", Min_Ca_mg: "min_ca", Min_Fe_mg: "min_fe",
  Min_Zn_mg: "min_zn", Min_I_mcg: "min_i", Min_Mg_mg: "min_mg", Min_Mn_mg: "min_mn",
  Min_Cr_mcg: "min_cr", Min_Cu_mg: "min_cu", Min_Mo_mcg: "min_mo", Min_P_mg: "min_p",
  Min_Se_mcg: "min_se",
};

export function microValue(micros, key) {
  if (!micros) return null;
  if (micros[key] != null && micros[key] !== "") return micros[key];
  for (const [alias, canon] of Object.entries(MICRO_ALIAS)) {
    if (canon === key && micros[alias] != null && micros[alias] !== "") return micros[alias];
  }
  return null;
}

function canonMicro(key) {
  return MICRO_ALIAS[key] || key;
}

export function defaultGoals() {
  const base = {
    kcal: 1800,
    protein: 80,
    fatMax: 60,
    carbMax: 200,
    sugarMax: 36,
    fiberMin: 25,
    vitamins: { ...VITAMIN_MIN },
    minerals: { ...MINERAL_MIN },
    supplements: [],
    restingBurn: 0,
  };
  const exercises = () => ["Push", "Pull, Legs & Abs", "Hiking"];
  return {
    surya: { ...base, kcal: 2050, protein: 130, fiberMin: 30, restingBurn: 1500, vitamins: { ...VITAMIN_MIN }, minerals: { ...MINERAL_MIN }, exercises: exercises() },
    sahi: { ...base, vitamins: { ...VITAMIN_MIN }, minerals: { ...MINERAL_MIN }, exercises: exercises() },
    nonu: { ...base, vitamins: { ...VITAMIN_MIN }, minerals: { ...MINERAL_MIN }, exercises: exercises() },
  };
}

export function round1(n) {
  return Math.round((Number(n) || 0) * 10) / 10;
}

export function fromLabelTotals(src) {
  const fat = Number(src.fat) || 0;
  const satKnown = src.sat !== null && src.sat !== undefined && src.sat !== "";
  const sat = satKnown ? Number(src.sat) || 0 : 0;
  const fiber = Number(src.fiber) || 0;
  const sugarKnown = src.sugar !== null && src.sugar !== undefined && src.sugar !== "";
  const sugar = sugarKnown ? Number(src.sugar) || 0 : 0;
  const carb = Number(src.carb) || 0;
  const cholesterolKnown = src.cholesterol !== null && src.cholesterol !== undefined && src.cholesterol !== "";
  return {
    kcal: round1(src.kcal),
    protein: round1(src.protein),
    fatUnsat: round1(Math.max(0, fat - sat)),
    fatSat: round1(sat),
    fatSplit: satKnown,
    carbOther: round1(Math.max(0, carb - sugar - fiber)),
    sugar: round1(sugar),
    fiber: round1(fiber),
    sugarKnown,
    cholesterol: cholesterolKnown ? round1(src.cholesterol) : null,
    cholesterolKnown,
  };
}

export function referenceAmount(food, unit) {
  const use = unit || food.unit || "g";
  if (use === "count") {
    if (food.unit === "count" && Number(food.perAmount) > 0) return Number(food.perAmount);
    return Number(food.servingCount) > 0 ? Number(food.servingCount) : 1;
  }
  if (food.unit !== "count" && Number(food.perAmount) > 0) return Number(food.perAmount);
  if (/per\s*100\s*(g|ml)\b/i.test(String(food.source || ""))) return 100;
  const grams = Number(food.servingGrams);
  return grams > 0 ? grams : 0;
}

export function scaleFood(food, amount, unit) {
  const use = unit || food.unit;
  const basis = referenceAmount(food, use);
  const factor = basis ? Number(amount) / basis : 0;
  const n = (v) => round1((Number(v) || 0) * factor);
  const cholesterolKnown = food.cholesterolKnown !== false && food.cholesterol != null && food.cholesterol !== "";
  const micros = {};
  for (const [k, v] of Object.entries(food.micros || {})) {
    if (v === null || v === undefined || v === "") continue;
    const key = canonMicro(k);
    micros[key] = round1((micros[key] || 0) + Number(v) * factor);
  }
  return {
    kcal: n(food.kcal),
    protein: n(food.protein),
    fatUnsat: n(food.fatUnsat),
    fatSat: n(food.fatSat),
    fatSplit: food.fatSplit !== false,
    carbOther: n(food.carbOther),
    sugar: n(food.sugar),
    fiber: n(food.fiber),
    sugarKnown: food.sugarKnown !== false,
    cholesterol: cholesterolKnown ? n(food.cholesterol) : null,
    cholesterolKnown,
    micros,
    factor,
  };
}

export function fatTotal(row) {
  return (Number(row.fatUnsat) || 0) + (Number(row.fatSat) || 0);
}

export function carbTotal(row) {
  return (Number(row.carbOther) || 0) + (Number(row.sugar) || 0) + (Number(row.fiber) || 0);
}

// A recipe lists the menu foods a dish is made of, each with an amount in that food's unit.
export function recipeUnit(food, unit) {
  if (!food) return unit || "g";
  if (unit === food.unit) return unit;
  if (food.unit === "count" && unit === "g" && Number(food.servingGrams) > 0) return "g";
  return food.unit || "g";
}

// Keeps the rows that point at a food on this list, one row for each food.
export function cleanRecipe(list, foods) {
  const rows = [];
  const seen = new Set();
  for (const row of Array.isArray(list) ? list : []) {
    const food = (foods || []).find((item) => item.id === row?.foodId);
    const amount = Number(row?.amount);
    if (!food || seen.has(food.id) || !(amount > 0) || amount > 100000) continue;
    seen.add(food.id);
    rows.push({ foodId: food.id, amount, unit: recipeUnit(food, row.unit) });
  }
  return rows;
}

// What a recipe row starts with: one piece, or the size the food's numbers are written for.
export function recipeStartAmount(food) {
  if (food?.unit === "count") return 1;
  const basis = referenceAmount(food, food?.unit);
  return basis > 0 ? basis : 100;
}

// What the recipe adds up to for one dish, in the shape of a food's numbers. Cholesterol is known when at
// least one food lists it; the foods that do not list it add nothing to it.
export function recipeTotals(recipe, foods) {
  const sum = { kcal: 0, protein: 0, fatUnsat: 0, fatSat: 0, carbOther: 0, sugar: 0, fiber: 0, cholesterol: 0, micros: {} };
  let rows = 0;
  let fatSplit = true;
  let sugarKnown = true;
  let cholesterolKnown = false;
  for (const row of Array.isArray(recipe) ? recipe : []) {
    const food = (foods || []).find((item) => item.id === row.foodId);
    if (!food) continue;
    const part = scaleFood(food, row.amount, row.unit);
    rows += 1;
    for (const key of ["kcal", "protein", "fatUnsat", "fatSat", "carbOther", "sugar", "fiber"]) sum[key] += Number(part[key]) || 0;
    for (const [key, value] of Object.entries(part.micros)) sum.micros[key] = (sum.micros[key] || 0) + (Number(value) || 0);
    fatSplit = fatSplit && part.fatSplit !== false;
    sugarKnown = sugarKnown && part.sugarKnown !== false;
    if (part.cholesterolKnown) {
      sum.cholesterol += Number(part.cholesterol) || 0;
      cholesterolKnown = true;
    }
  }
  const micros = {};
  for (const [key, value] of Object.entries(sum.micros)) micros[key] = round1(value);
  return {
    rows,
    kcal: round1(sum.kcal),
    protein: round1(sum.protein),
    fatUnsat: round1(sum.fatUnsat),
    fatSat: round1(sum.fatSat),
    fatSplit,
    carbOther: round1(sum.carbOther),
    sugar: round1(sum.sugar),
    fiber: round1(sum.fiber),
    sugarKnown,
    cholesterol: cholesterolKnown ? round1(sum.cholesterol) : null,
    cholesterolKnown,
    micros,
  };
}

// The words of a typed line or a dish name: runs of letters and digits, lower case, with a plural ending taken
// off, so "sandwiches" and "sandwich" are one word.
function typedWords(text) {
  const words = [];
  for (const match of String(text || "").matchAll(/[\p{L}\p{N}]+/gu)) {
    const word = match[0].toLowerCase();
    const root = word.replace(/(es|s)$/, "");
    if (root) words.push({ word, root, start: match.index, end: match.index + match[0].length });
  }
  return words;
}

// The dishes with a recipe named in the line, each with the number typed before the name. The typed words may
// skip words of the name, so "egg sandwich" names "Egg protein sandwich", when they end with its last word.
// The longest name is taken first, so a short name cannot cut a longer one in two.
export function recipeHits(text, foods) {
  const hits = [];
  let rest = String(text || "");
  const dishes = (Array.isArray(foods) ? foods : [])
    .filter((food) => Array.isArray(food?.recipe) && food.recipe.length && String(food.name || "").trim())
    .sort((a, b) => String(b.name).length - String(a.name).length);
  for (const food of dishes) {
    const name = typedWords(food.name).map((item) => item.root);
    const typed = typedWords(rest);
    let best = null;
    for (let first = 0; first < typed.length; first++) {
      let at = name.indexOf(typed[first].root);
      if (at < 0) continue;
      let last = first;
      while (last + 1 < typed.length) {
        const next = name.indexOf(typed[last + 1].root, at + 1);
        if (next < 0) break;
        at = next;
        last += 1;
      }
      // The typed words have to end with the last word of the name, and to be the whole name or at least two words.
      if (at !== name.length - 1 || last - first + 1 < Math.min(2, name.length)) continue;
      if (!best || last - first > best.last - best.first) best = { first, last };
    }
    if (!best) continue;
    const before = typed[best.first - 1];
    const number = before && /^(\d+(?:\.\d+)?)x?$/.test(before.word) ? Number(before.word.replace(/x$/, "")) : null;
    const from = number || (before && ["a", "an", "one"].includes(before.root)) ? before.start : typed[best.first].start;
    hits.push({ foodId: food.id, name: food.name, count: number || 1 });
    rest = `${rest.slice(0, from)} ${rest.slice(typed[best.last].end)}`;
  }
  return { hits, rest };
}

// A dish with a recipe is a trigger when its record says so, or when its numbers come only from the recipe:
// typing its name on the Add screen adds the recipe's foods, and the dish itself stays out of the food lists there.
export function isTrigger(food) {
  if (!(Array.isArray(food?.recipe) && food.recipe.length > 0)) return false;
  return food.trigger === true || String(food.source || "").startsWith("From its recipe");
}

// The foods the plate model may match. A dish with a recipe is left out, because naming it adds its foods.
export function withoutRecipes(foods) {
  return (Array.isArray(foods) ? foods : []).filter((food) => !(Array.isArray(food?.recipe) && food.recipe.length));
}

// What a line put on the plate by a trigger holds after one more amount of the same food is read for it, in
// the line's unit. The units have to match, or the food is sold by the piece with a gram weight. A line that
// did not come from a trigger takes the new amount in its place, so this returns null for it.
export function summedAmount(line, unit, amount, food) {
  if (!line?.recipe) return null;
  const have = Number(line.amount);
  const more = Number(amount);
  if (!(have >= 0) || !(more > 0)) return null;
  if (line.unit === unit) return have + more;
  const piece = Number(food?.servingGrams);
  if (!(piece > 0)) return null;
  if (line.unit === "count" && unit === "g") return have + more / piece;
  if (line.unit === "g" && unit === "count") return have + more * piece;
  return null;
}

// The menu foods whose full name is in the line and that the plate reader left out, so the note can say so.
// A food that is typed as a trigger is left alone, and a name inside a matched food's name is covered by it.
export function missedFoods(text, foods, matched) {
  const list = Array.isArray(foods) ? foods : [];
  const done = new Set(Array.isArray(matched) ? matched : []);
  const words = typedWords(text).map((item) => item.root);
  const hasRun = (haystack, needle) => haystack.some((_, start) => needle.every((word, at) => haystack[start + at] === word));
  const missed = [];
  for (const food of list) {
    if (done.has(food.id) || (Array.isArray(food?.recipe) && food.recipe.length)) continue;
    const name = typedWords(food.name).map((item) => item.root);
    if (String(food.name || "").trim().length < 4 || !hasRun(words, name)) continue;
    const covered = list.some((other) => done.has(other.id) && hasRun(typedWords(other.name).map((item) => item.root), name));
    if (!covered) missed.push(food.name);
  }
  return missed;
}

// What is left of a typed line once the dish names and the joins around them are taken out.
export function recipeRest(text) {
  let rest = String(text || "");
  for (let pass = 0; pass < 5; pass++) {
    const next = rest
      .replace(/^[\s,;+&]+/, "")
      .replace(/^(?:and|plus|with|then)\b[\s,;+&]*/i, "")
      .replace(/[\s,;+&]+(?:(?:and|plus|with|then)[\s,;+&]*)?$/i, "");
    if (next === rest) break;
    rest = next;
  }
  return rest.trim();
}

export function sumEntries(entries) {
  const totals = {
    kcal: 0, protein: 0, fatUnsat: 0, fatSat: 0,
    carbOther: 0, sugar: 0, fiber: 0, micros: {},
  };
  for (const e of entries) {
    totals.kcal += Number(e.kcal) || 0;
    totals.protein += Number(e.protein) || 0;
    totals.carbOther += Number(e.carbOther) || 0;
    totals.sugar += Number(e.sugar) || 0;
    totals.fiber += Number(e.fiber) || 0;
    totals.fatUnsat += Number(e.fatUnsat) || 0;
    totals.fatSat += Number(e.fatSat) || 0;
    for (const [k, v] of Object.entries(e.micros || {})) {
      const key = canonMicro(k);
      totals.micros[key] = (totals.micros[key] || 0) + (Number(v) || 0);
    }
  }
  for (const k of Object.keys(totals)) {
    if (k === "micros") continue;
    totals[k] = round1(totals[k]);
  }
  totals.fat = round1(totals.fatUnsat + totals.fatSat);
  totals.carb = round1(totals.carbOther + totals.sugar + totals.fiber);
  return totals;
}

export function hitCount(totals, keys, minimums) {
  let n = 0;
  for (const key of keys) {
    const got = Number(totals.micros[key]) || 0;
    const min = Number(minimums?.[key]) || 0;
    if (got > min) n += 1;
  }
  return n;
}

export function recommendedFor(personId) {
  return RECOMMENDED[personId] || RECOMMENDED.surya;
}

// Where a day's amount sits for a nutrient to reach. "short" is under both lines, "low" met the lower one
// (the minimum or the recommended amount), "met" reached both, and "over" reached the harmful dose.
export function targetZone(amount, { minimum = 0, recommended = 0, harmful = 0 } = {}) {
  const got = Number(amount) || 0;
  if (harmful > 0 && got >= harmful) return "over";
  const lines = [minimum, recommended].map(Number).filter((n) => n > 0);
  const low = lines.length ? Math.min(...lines) : 0;
  const high = lines.length ? Math.max(...lines) : 0;
  if (high > 0 && got >= high) return "met";
  if (low > 0 ? got >= low : got > 0) return "low";
  return "short";
}

// The amount a ring fills to: the line where it turns green.
export function fillLine({ minimum = 0, recommended = 0 } = {}) {
  return Math.max(Number(minimum) || 0, Number(recommended) || 0);
}

// The same for a nutrient to keep down. "met" is under the ideal, "low" is up to the limit, and "over" is at it.
export function limitZone(amount, { ideal = 0, limit = 0 } = {}) {
  const got = Number(amount) || 0;
  if (limit > 0 && got >= limit) return "over";
  return ideal > 0 && got < ideal ? "met" : "low";
}

// The number inside a ring: the amount against the recommended amount, as a whole number with no cap.
export function ringPercent(amount, recommended) {
  const target = Number(recommended);
  return target > 0 ? Math.round(((Number(amount) || 0) / target) * 100) : null;
}

// How many nutrients reached their recommended amount, out of the ones that have a recommendation.
export function recommendedHits(totals, list, recommended) {
  let hit = 0;
  let total = 0;
  for (const [key] of list) {
    const target = Number(recommended?.[key]) || 0;
    if (!(target > 0)) continue;
    total += 1;
    if ((Number(totals.micros[key]) || 0) >= target) hit += 1;
  }
  return { hit, total };
}

// WHO's lines for sugar are 5% of energy as the ideal and 10% as the limit. Saturated fat shows green under
// 6% of energy and red from 10%. Four kcal to a gram of sugar and nine to a gram of fat.
export function sugarIdeal(kcal) {
  return round1(((Number(kcal) || 0) * 0.05) / 4);
}

export function satFatLines(kcal) {
  const energy = Number(kcal) || 0;
  return { ideal: round1((energy * 0.06) / 9), limit: round1((energy * 0.1) / 9) };
}

// How much of a target is reached, from empty (0) to full (1). Draws the small Record pies.
export function targetShare(value, target) {
  const goal = Number(target);
  if (!(goal > 0)) return 0;
  return Math.max(0, Math.min(1, (Number(value) || 0) / goal));
}

// A typed body weight in kilograms. Anything that is not a positive number means none was recorded.
export function dayWeight(raw) {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Micro amounts run from hundreds of milligrams down to hundredths, so they need finer text than fmt.
export function microNum(n) {
  const value = Number(n) || 0;
  if (!value) return "0";
  if (value >= 100) return String(Math.round(value));
  if (value >= 10) return String(round1(value));
  return String(Number(value.toFixed(3)));
}

export function foodsText(entries) {
  return entries.map((e) => {
    const n = Number(e.amount);
    const shown = Number.isInteger(n) ? String(n) : String(round1(n));
    if (e.unit === "count") return `${shown}x ${e.name}`;
    if (e.unit === "ml") return `${shown}ml ${e.name}`;
    return `${shown}g ${e.name}`;
  }).join("; ");
}

export function orderedEntries(entries) {
  const rank = (meal) => {
    const index = MEALS.indexOf(meal);
    return index < 0 ? MEALS.length : index;
  };
  return entries
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => rank(a.entry.meal) - rank(b.entry.meal) || a.index - b.index)
    .map((row) => row.entry);
}

export function mealGroups(entries) {
  const order = [];
  const map = new Map();
  for (const e of orderedEntries(entries)) {
    if (!map.has(e.meal)) {
      map.set(e.meal, []);
      order.push(e.meal);
    }
    map.get(e.meal).push(e);
  }
  return order.map((meal) => ({ meal, entries: map.get(meal), totals: sumEntries(map.get(meal)) }));
}

// Steps cost a fixed 0.024 kcal each above rest. A hard exercise set costs 4.4 kcal a minute above rest and
// a normal one 4.1, the general strength row (5.0 MET) at about 62 kg. An easier set costs less.
export const KCAL_PER_STEP = 0.024;
export const KCAL_PER_MIN = 4.4;

// A typed average heart rate for an exercise set, in beats per minute. Anything outside 60 to 230 means none.
export function avgHeartRate(raw) {
  const n = Math.round(Number(raw));
  return Number.isFinite(n) && n >= 60 && n <= 230 ? n : 0;
}

// An exercise that is paid by its steps, such as a walk or a hike, instead of by its minutes.
export function paidBySteps(exercise) {
  const name = String(exercise || "").trim().toLowerCase();
  return name.includes("walk") || name.includes("hik");
}

// Kcal a minute above rest for an exercise set. A hard session (130 or more) and a session with no heart
// rate use the base rate. A normal session (110 to 129) uses 4.1 and an easy one (under 110) uses 3.2.
export function effortRate(base, heartRate) {
  const hr = Number(heartRate) || 0;
  if (!(hr > 0) || hr >= 130) return base;
  return Math.min(base, hr >= 110 ? 4.1 : 3.2);
}

// A walk or hike costs more than its flat-ground steps when its average heart rate runs above a usual walking
// pulse. The uplift reaches double at 150.
export function hillsUplift(heartRate) {
  const hr = Number(heartRate) || 0;
  if (!(hr > 120)) return 1;
  return Math.min(2, 1 + (hr - 120) / 30);
}

// Calories above rest for a day: steps at the fixed rate plus the exercise minutes at their rate. A walk or
// hike with steps is paid once, by those steps.
export function activityCalories(steps, minutes, exercise, heartRate) {
  const hr = avgHeartRate(heartRate);
  const stepKcal = (Number(steps) || 0) * KCAL_PER_STEP;
  const mins = Number(minutes) || 0;
  const raw = mins > 0 && paidBySteps(exercise)
    ? (stepKcal > 0 ? stepKcal * hillsUplift(hr) : mins * effortRate(KCAL_PER_MIN, hr))
    : stepKcal + mins * effortRate(KCAL_PER_MIN, hr);
  return raw ? round1(raw) : 0;
}

export function chartBurn(activity, resting) {
  return round1((Number(activity) || 0) + (Number(resting) || 0));
}

export function datesBetween(from, to) {
  if (!from || !to || from > to) return [];
  const out = [];
  const [y, m, d] = from.split("-").map(Number);
  const cursor = new Date(y, m - 1, d);
  while (todayISO(cursor) <= to) {
    out.push(todayISO(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

function shiftISO(iso, days) {
  const [y, m, d] = String(iso || "").split("-").map(Number);
  if (!y || !m || !d) return "";
  const cursor = new Date(y, m - 1, d);
  cursor.setDate(cursor.getDate() + days);
  return todayISO(cursor);
}

export function logChartDates(loggedAsc, { custom = false, from = "", to = "", count = 7, end = "" } = {}) {
  if (custom) return datesBetween(from, to);
  const logged = (loggedAsc || []).filter(Boolean);
  const anchor = end || logged[logged.length - 1] || "";
  if (!anchor) return [];
  const days = Math.max(1, Number(count) || 7);
  return datesBetween(shiftISO(anchor, 1 - days), anchor);
}

export function chartSlice(count, start, end) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (n <= 1) return [0, 0];
  const minSpan = 1;
  let lo = Math.round(Number(start));
  let hi = Math.round(Number(end));
  if (!Number.isFinite(lo)) lo = 0;
  if (!Number.isFinite(hi)) hi = n - 1;
  if (lo > hi) [lo, hi] = [hi, lo];
  lo = Math.max(0, Math.min(n - 1, lo));
  hi = Math.max(0, Math.min(n - 1, hi));
  if (hi - lo >= minSpan) return [lo, hi];
  const mid = (lo + hi) / 2;
  lo = Math.round(mid - minSpan / 2);
  hi = lo + minSpan;
  if (lo < 0) {
    lo = 0;
    hi = minSpan;
  }
  if (hi > n - 1) {
    hi = n - 1;
    lo = hi - minSpan;
  }
  return [lo, hi];
}

export function nearestChartIndex(x, left, plotWidth, count) {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  if (n <= 1) return 0;
  const width = Number(plotWidth) || 0;
  const t = width ? (Number(x) - Number(left)) / width : 0;
  return Math.max(0, Math.min(n - 1, Math.round(t * (n - 1))));
}

// A day's mark: "day" for a whole uncounted day, "rest" for the rest of that day, and "" for a counted day.
export function dayUncounted(raw) {
  const value = String(raw || "").trim().toLowerCase();
  return value === "day" || value === "rest" ? value : "";
}

// Whether a chart row counts toward a food average. A day with no food is left out, and so is an uncounted
// day, while its activity still counts.
export function foodCounted(row) {
  return Boolean(row) && !row.gap && !row.uncounted;
}

export function meanLogged(rows, pick) {
  const logged = (rows || []).filter((row) => row && !row.gap);
  if (!logged.length) return 0;
  return logged.reduce((sum, row) => sum + (Number(pick(row)) || 0), 0) / logged.length;
}

export function onGoal(kind, totals, goals) {
  const fields = { kcal: "kcal", protein: "protein", fat: "fat", carb: "carb", sugar: "sugar", fiber: "fiber" };
  const value = Number(totals?.[fields[kind] || "kcal"]) || 0;
  if (kind === "kcal") return value <= Number(goals.kcal);
  if (kind === "protein") return value >= Number(goals.protein);
  if (kind === "fat") return value <= Number(goals.fatMax);
  if (kind === "sugar") return value < Number(goals.sugarMax);
  if (kind === "carb") return value <= Number(goals.carbMax);
  if (kind === "fiber") return value >= Number(goals.fiberMin);
  return false;
}

export function todayISO(d = new Date()) {
  const z = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
}

export function formatDate(iso) {
  const [y, m, day] = iso.split("-").map(Number);
  const d = new Date(y, m - 1, day);
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

export function selfTest(foods) {
  const lines = [];
  const check = (name, cond, detail) => lines.push(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " " + detail}`);
  const chicken = foods.find((f) => f.name.startsWith("Chicken Breast"));
  const c = scaleFood(chicken, 180, "g");
  check("chicken 180 kcal", Math.abs(c.kcal - 360) < 0.05, c.kcal);
  check("chicken protein", Math.abs(c.protein - 55.8) < 0.05, c.protein);
  check("chicken fat parts", Math.abs(fatTotal(c) - 14.4) < 0.05, fatTotal(c));
  const whey = foods.find((f) => f.name.includes("Whey"));
  const w = scaleFood(whey, 2, "count");
  check("whey 2 servings", Math.abs(w.kcal - 260) < 0.05, w.kcal);
  const chia = foods.find((f) => f.name.startsWith("Chia"));
  const ch = scaleFood(chia, 24, "g");
  check("chia 24g scales from 15g", Math.abs(ch.kcal - 70 * 24 / 15) < 0.15, ch.kcal);
  const milk = foods.find((f) => f.name.includes("2% Milk"));
  const mk = scaleFood(milk, 250, "g");
  check("milk calories", Math.abs(mk.kcal - 130) < 0.05, mk.kcal);
  check("milk carb parts sum to 13", Math.abs(carbTotal(mk) - 13) < 0.05, carbTotal(mk));
  const oj = foods.find((f) => f.name.includes("Tropicana"));
  const o = scaleFood(oj, 250, "g");
  check("juice carb parts sum to 12", Math.abs(carbTotal(o) - 12) < 0.05, carbTotal(o));
  const berries = foods.find((f) => f.name.includes("berry"));
  const b = scaleFood(berries, 80, "g");
  check("berries carb parts sum to 11", Math.abs(carbTotal(b) - 11) < 0.05, carbTotal(b));
  const split = fromLabelTotals({ kcal: 97, protein: 3.4, fat: 4.4, sat: null, carb: 10.6, sugar: 3.3, fiber: 3.5 });
  check("sambar other carbs", Math.abs(split.carbOther - 3.8) < 0.05, split.carbOther);
  check("sambar fat kept as total", split.fatSplit === false && Math.abs(fatTotal(split) - 4.4) < 0.05, fatTotal(split));
  const plate = scaleFood({ ...split, unit: "g", servingGrams: 100, micros: {} }, 350, "g");
  check("sambar 350g calories", Math.abs(plate.kcal - 339.5) < 0.2, plate.kcal);
  const totals = sumEntries([
    { ...c, fatSplit: true, micros: {} },
    { ...plate, micros: {} },
  ]);
  check("day fat adds", Math.abs(totals.fat - (14.4 + 15.4)) < 0.2, totals.fat);
  check("unknown sat counts as unsaturated", Math.abs(totals.fatUnsat - (c.fatUnsat + plate.fatUnsat)) < 0.2, totals.fatUnsat);
  check("day has no unsplit fat", totals.fatUnsplit == null);
  check("day carbs add", Math.abs(totals.carb - carbTotal(plate)) < 0.2, totals.carb);
  const greens = scaleFood(foods.find((f) => f.name.includes("Greens")), 1, "count");
  const gday = sumEntries([greens]);
  const mins = defaultGoals().surya;
  check("sheet vitamin columns", VITAMINS.length === 14, VITAMINS.length);
  check("sheet mineral columns", MINERALS.length === 13, MINERALS.length);
  check("greens vitamins", hitCount(gday, VITAMINS.map(([k]) => k), mins.vitamins) === 8, hitCount(gday, VITAMINS.map(([k]) => k), mins.vitamins));
  check("greens minerals", hitCount(gday, MINERALS.map(([k]) => k), mins.minerals) === 2, hitCount(gday, MINERALS.map(([k]) => k), mins.minerals));
  const pill = scaleFood(foods.find((f) => f.name.includes("B12")), 1, "count");
  check("b12 pill counts", hitCount(sumEntries([pill]), ["vit_b12"], mins.vitamins) === 1, pill.micros.vit_b12);
  check("nonu has her own list", listForPerson("nonu") === "nonu" && listForPerson("surya") === "home" && listForPerson("sahi") === "home");
  check("sheet foods stay with Surya and Sahi", normalizeFood(foods[0]).listId === "home");
  const two = scaleFood({ kcal: 100, protein: 0, fatUnsat: 0, fatSat: 0, fatSplit: true, carbOther: 0, sugar: 0, fiber: 0, unit: "count", servingCount: 2, micros: {} }, 1, "count");
  check("count serving of 2", Math.abs(two.kcal - 50) < 0.05, two.kcal);
  const ml = scaleFood({ kcal: 40, protein: 0, fatUnsat: 0, fatSat: 0, fatSplit: true, carbOther: 0, sugar: 0, fiber: 0, unit: "ml", servingGrams: 200, micros: {} }, 100, "ml");
  check("ml scales like a serving", Math.abs(ml.kcal - 20) < 0.05, ml.kcal);
  const legacy = scaleFood({
    kcal: 97, protein: 3.4, fatUnsat: 4.4, fatSat: 0, fatSplit: false,
    carbOther: 3.8, sugar: 3.3, fiber: 3.5, sugarKnown: true,
    unit: "ml", servingGrams: 350, source: "Approximate, per 100 g.", micros: {},
  }, 350, "ml");
  check("eaten amount uses per 100 g when the serving label drifted", Math.abs(legacy.kcal - 339.5) < 0.2, legacy.kcal);
  const matched = scaleFood({
    kcal: 291, protein: 10.2, fatUnsat: 13.2, fatSat: 0, fatSplit: false,
    carbOther: 11.4, sugar: 9.9, fiber: 10.5, sugarKnown: true,
    unit: "g", servingGrams: 300, perAmount: 300, source: "Approximate, per 100 g.", micros: {},
  }, 150, "g");
  check("rescaled serving is the basis", Math.abs(matched.kcal - 145.5) < 0.2, matched.kcal);
  const labeled = fromLabelTotals({ kcal: 100, protein: 0, fat: 10, sat: 5, carb: 30, sugar: 8, fiber: 4, cholesterol: 30 });
  check("label fat remainder", labeled.fatUnsat === 5 && labeled.fatSat === 5, labeled.fatUnsat);
  check("label carb remainder", labeled.carbOther === 18, labeled.carbOther);
  check("cholesterol stored in mg", labeled.cholesterol === 30 && labeled.cholesterolKnown === true, labeled.cholesterol);
  const noChol = fromLabelTotals({ kcal: 1, protein: 0, fat: 1, sat: "", carb: 1, sugar: 0, fiber: 0, cholesterol: "" });
  check("blank cholesterol stays unknown", noChol.cholesterolKnown === false && noChol.cholesterol == null);
  const half = scaleFood({ ...labeled, unit: "g", servingGrams: 100, micros: {} }, 50, "g");
  check("cholesterol scales with the portion", half.cholesterol === 15, half.cholesterol);
  const firstGoals = defaultGoals();
  firstGoals.surya.exercises.push("Extra");
  const freshGoals = defaultGoals();
  check("exercise sets start as three", freshGoals.surya.exercises.join("|") === "Push|Pull, Legs & Abs|Hiking");
  check("exercise lists stay separate", freshGoals.sahi.exercises.length === 3 && freshGoals.nonu.exercises.length === 3);
  const ordered = orderedEntries([
    { meal: "Lunch", name: "later" },
    { meal: "Breakfast", name: "first" },
    { meal: "Snack", name: "mid" },
    { meal: "Breakfast", name: "second" },
  ]).map((entry) => `${entry.meal}:${entry.name}`);
  check("meals stay in breakfast to protocol order", ordered.join("|") === "Breakfast:first|Breakfast:second|Lunch:later|Snack:mid", ordered.join("|"));
  check("surya resting burn is 1500", defaultGoals().surya.restingBurn === 1500 && defaultGoals().sahi.restingBurn === 0);
  check("chart burn adds rest", chartBurn(420, 1500) === 1920, chartBurn(420, 1500));
  const logged = ["2026-11-01", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-08", "2026-11-09", "2026-11-10"];
  check("chart defaults to the last 7 days", logChartDates(logged, { end: "2026-11-10" }).join(",") === "2026-11-04,2026-11-05,2026-11-06,2026-11-07,2026-11-08,2026-11-09,2026-11-10");
  check("last 7 days include days with no log", logChartDates(["2026-11-01", "2026-11-03"], { end: "2026-11-05" }).join(",") === "2026-10-30,2026-10-31,2026-11-01,2026-11-02,2026-11-03,2026-11-04,2026-11-05");
  check("custom chart range keeps gaps", logChartDates(logged, { custom: true, from: "2026-11-01", to: "2026-11-04" }).join(",") === "2026-11-01,2026-11-02,2026-11-03,2026-11-04");
  check("slice keeps the handles in order", chartSlice(30, 20, 8).join(",") === "8,20");
  check("slice stays at least two days", chartSlice(30, 10, 10).join(",") === "10,11");
  check("nearest day follows the finger", nearestChartIndex(100, 0, 200, 5) === 2);
  const suryaGoals = defaultGoals().surya;
  check("calorie goal is a ceiling", onGoal("kcal", { kcal: 2050 }, suryaGoals) && !onGoal("kcal", { kcal: 2051 }, suryaGoals));
  check("protein goal is a minimum", onGoal("protein", { protein: 130 }, suryaGoals) && !onGoal("protein", { protein: 129 }, suryaGoals));
  check("sugar goal is strict", !onGoal("sugar", { sugar: 36 }, suryaGoals) && onGoal("sugar", { sugar: 35 }, suryaGoals));
  check("fiber goal is a minimum", suryaGoals.fiberMin === 30 && onGoal("fiber", { fiber: 30 }, suryaGoals) && !onGoal("fiber", { fiber: 29 }, suryaGoals));
  const skipped = meanLogged(
    [{ gap: false, eaten: 100 }, { gap: true, eaten: 0 }, { gap: false, eaten: 300 }],
    (row) => row.eaten,
  );
  check("averages skip days with no food", skipped === 200, skipped);
  check("pie share fills to the target and stops full", targetShare(30, 36) === 30 / 36 && targetShare(40, 36) === 1 && targetShare(5, 0) === 0, targetShare(40, 36));
  check("weight keeps a positive number only", dayWeight("63.5") === 63.5 && dayWeight("") === 0 && dayWeight("-2") === 0 && dayWeight("abc") === 0, dayWeight("63.5"));
  check("micro text keeps small targets", microNum(0.05) === "0.05" && microNum(1234.5) === "1235" && microNum(12.34) === "12.3" && microNum(0) === "0", microNum(0.05));
  const lines3 = { minimum: 5, recommended: 50, harmful: 400 };
  check("zone runs short, low, met, over", targetZone(1, lines3) === "short" && targetZone(5, lines3) === "low" && targetZone(49.9, lines3) === "low" && targetZone(50, lines3) === "met" && targetZone(399, lines3) === "met" && targetZone(400, lines3) === "over", targetZone(50, lines3));
  check("a zero minimum needs a real amount", targetZone(0, { minimum: 0 }) === "short" && targetZone(0.1, { minimum: 0 }) === "low", targetZone(0, { minimum: 0 }));
  check("a minimum above the recommended amount turns green there", targetZone(20, { minimum: 30, recommended: 25 }) === "short" && targetZone(26, { minimum: 30, recommended: 25 }) === "low" && targetZone(30, { minimum: 30, recommended: 25 }) === "met" && fillLine({ minimum: 30, recommended: 25 }) === 30, targetZone(26, { minimum: 30, recommended: 25 }));
  check("limit zone is met under the ideal and over at the limit", limitZone(10, { ideal: 25, limit: 36 }) === "met" && limitZone(25, { ideal: 25, limit: 36 }) === "low" && limitZone(35.9, { ideal: 25, limit: 36 }) === "low" && limitZone(36, { ideal: 25, limit: 36 }) === "over", limitZone(36, { ideal: 25, limit: 36 }));
  check("ring percent is whole and uncapped", ringPercent(5004, 2.4) === 208500 && ringPercent(37.8, 50) === 76 && ringPercent(5, 0) === null, ringPercent(5004, 2.4));
  const hits = recommendedHits({ micros: { vit_a: 900, vit_b1: 1, vit_b4: 5 } }, VITAMINS, recommendedFor("surya"));
  check("recommended hits skip nutrients without a recommendation", hits.hit === 1 && hits.total === 13, JSON.stringify(hits));
  check("each person has their own recommended amounts", recommendedFor("surya").min_fe === 8 && recommendedFor("sahi").min_fe === 18 && recommendedFor("nonu").min_fe === 29 && recommendedFor("nonu").min_mg === 370, recommendedFor("nonu").min_fe);
  check("every nutrient has a recommended amount except adenine", [...VITAMINS, ...MINERALS].every(([key]) => key === "vit_b4" || recommendedFor("sahi")[key] > 0));
  check("sugar and saturated fat lines follow calories", sugarIdeal(2050) === 25.6 && satFatLines(2050).ideal === 13.7 && satFatLines(2050).limit === 22.8, JSON.stringify(satFatLines(2050)));
  check("steps keep the fixed multiplier", activityCalories(6000, 0, "") === 144 && activityCalories(0, 0, "") === 0, activityCalories(6000, 0, ""));
  check("heart rate keeps a pulse in beats per minute", avgHeartRate("") === 0 && avgHeartRate("135") === 135 && avgHeartRate("134.6") === 135 && avgHeartRate(59) === 0 && avgHeartRate(231) === 0 && avgHeartRate("abc") === 0, avgHeartRate("134.6"));
  check("exercise minutes follow the average heart rate", activityCalories(0, 60, "Push", 0) === 264 && activityCalories(0, 60, "Push", 135) === 264 && activityCalories(0, 60, "Pull", 116) === 246 && activityCalories(0, 60, "Legs & Abs", 100) === 192, activityCalories(0, 60, "Pull", 116));
  check("steps and a session add up", activityCalories(6000, 60, "Push", 130) === 408, activityCalories(6000, 60, "Push", 130));
  check("a walk or hike is paid by its steps once", activityCalories(6000, 60, "Hiking", 0) === 144 && activityCalories(6000, 60, "Walking", 135) === 216 && activityCalories(0, 60, "Hiking", 150) === 264 && hillsUplift(200) === 2, activityCalories(6000, 60, "Walking", 135));
  check("a day's mark keeps whole day or rest only", dayUncounted("day") === "day" && dayUncounted(" Rest ") === "rest" && dayUncounted("") === "" && dayUncounted("cheat") === "", dayUncounted(" Rest "));
  const marked = [{ gap: false, uncounted: "", eaten: 100 }, { gap: false, uncounted: "day", eaten: 900 }, { gap: true, eaten: 0 }, { gap: false, uncounted: "rest", eaten: 800 }];
  const countedRows = marked.filter(foodCounted);
  check("uncounted days leave the food averages and keep the burned days", countedRows.length === 1 && meanLogged(countedRows, (row) => row.eaten) === 100 && meanLogged(marked, (row) => row.eaten) === 600, meanLogged(marked, (row) => row.eaten));
  const rWhey = foods.find((f) => f.name.includes("Whey"));
  const rChia = foods.find((f) => f.name.startsWith("Chia"));
  const rDish = {
    id: "toast", name: "Egg toast", unit: "count", servingCount: 1, perAmount: 1, kcal: 0, protein: 0, fatUnsat: 0, fatSat: 0,
    fatSplit: true, carbOther: 0, sugar: 0, fiber: 0, sugarKnown: true, cholesterolKnown: false, micros: {},
    recipe: [
      { foodId: rWhey.id, amount: 2, unit: "count" },
      { foodId: rChia.id, amount: 15, unit: "g" },
      { foodId: "gone", amount: 1, unit: "g" },
      { foodId: rChia.id, amount: 99, unit: "g" },
    ],
  };
  const rRows = cleanRecipe(rDish.recipe, [rWhey, rChia]);
  check("recipe keeps one row for each food on the list", rRows.length === 2 && rRows[0].amount === 2 && rRows[1].unit === "g", JSON.stringify(rRows));
  const rGram = { ...rChia, unit: "g", perAmount: 15, servingCount: null, servingGrams: 15 };
  check("a recipe row starts at one piece or the food's own size", recipeStartAmount(rWhey) === 1 && recipeStartAmount(rGram) === 15 && recipeStartAmount({ ...rGram, perAmount: 0 }) === 15 && recipeStartAmount({ unit: "g", source: "" }) === 100 && recipeUnit(rGram, "ml") === "g", recipeStartAmount(rGram));
  const rSum = recipeTotals(rRows, [rWhey, rChia]);
  check("recipe adds up its foods", Math.abs(rSum.kcal - 330) < 0.05 && Math.abs(rSum.protein - 50) < 0.05 && Math.abs(carbTotal(rSum) - 14) < 0.05, rSum.kcal);
  check("recipe adds the vitamins and minerals of its foods", rSum.micros.min_k === 350 && rSum.cholesterolKnown === false, JSON.stringify(rSum.micros));
  const rPlate = recipeHits("2 egg toast and 15 g chia", [{ ...rDish, recipe: rRows }]);
  check("a typed dish name is found with its number", rPlate.hits.length === 1 && rPlate.hits[0].count === 2, JSON.stringify(rPlate));
  check("what is left of the line goes to the model", recipeRest(rPlate.rest) === "15 g chia", recipeRest(rPlate.rest));
  const rOne = recipeHits("an Egg Toast", [{ ...rDish, recipe: rRows }]);
  const rMany = recipeHits("3 egg toasts, coffee", [{ ...rDish, recipe: rRows }]);
  check("one dish needs no number and a plural is the same dish", rOne.hits.length === 1 && rOne.hits[0].count === 1 && rMany.hits[0].count === 3 && recipeRest(rMany.rest) === "coffee", JSON.stringify(rMany));
  check("other words and a dish without a recipe stay for the model", recipeHits("egg toaster", [{ ...rDish, recipe: rRows }]).hits.length === 0 && recipeHits("egg toast", [{ ...rDish, recipe: [] }]).hits.length === 0 && recipeHits("egg toast", []).hits.length === 0);
  const rSandwich = { id: "sandwich", name: "Egg protein sandwich", recipe: rRows };
  const rShort = recipeHits("1 egg sandwich", [rSandwich, { ...rDish, recipe: rRows }]);
  const rSkipped = recipeHits("2 protein sandwiches and 15 g chia", [rSandwich]);
  check("typed words may skip words of the dish name", rShort.hits.length === 1 && rShort.hits[0].foodId === "sandwich" && rShort.hits[0].count === 1 && recipeRest(rShort.rest) === "" && rSkipped.hits[0].count === 2 && recipeRest(rSkipped.rest) === "15 g chia", JSON.stringify(rShort));
  const rCut = ["egg protein shake", "protein bread and an egg", "1 sandwich", "an egg"].map((line) => recipeHits(line, [rSandwich]).hits.length);
  check("a name cut before its last word stays for the model", rCut.every((n) => n === 0), JSON.stringify(rCut));
  const rNoMark = recipeHits("2 dempsters protein bread", [{ id: "bread", name: "Dempster’s Protein bread", recipe: rRows }]);
  check("a typed name works without the apostrophe", rNoMark.hits.length === 1 && rNoMark.hits[0].count === 2, JSON.stringify(rNoMark));
  const rModel = withoutRecipes([rWhey, rSandwich]);
  check("the model never sees a dish with a recipe", rModel.length === 1 && rModel[0].id === rWhey.id, JSON.stringify(rModel.map((food) => food.id)));
  const flagged = isTrigger({ ...rSandwich, trigger: true, source: "Read from a label photo." });
  const unflagged = isTrigger({ ...rSandwich, trigger: true, recipe: [], source: "From its recipe: x" });
  const sumPiece = { id: "bread", name: "Bread", unit: "count", servingGrams: 40 };
  const sumSame = summedAmount({ foodId: rWhey.id, amount: "2", unit: "count", recipe: "toast" }, "count", 1, rWhey);
  const sumToPiece = summedAmount({ foodId: "bread", amount: "1", unit: "count", recipe: "toast" }, "g", 40, sumPiece);
  const sumToGrams = summedAmount({ foodId: "bread", amount: "80", unit: "g", recipe: "toast" }, "count", 1, sumPiece);
  const sumApart = summedAmount({ foodId: "milk", amount: "100", unit: "ml", recipe: "toast" }, "g", 50, { id: "milk", unit: "ml", servingGrams: 240 });
  const sumPlain = summedAmount({ foodId: rWhey.id, amount: "2", unit: "count" }, "count", 1, rWhey);
  check("a dish is a trigger by its flag or by numbers that come only from its recipe", isTrigger({ ...rSandwich, source: "From its recipe: 2 scoops whey." }) && flagged && !isTrigger({ ...rSandwich, source: "Read from a label photo." }) && !isTrigger({ ...rWhey, source: "From its recipe: x" }) && !unflagged, `${flagged} ${unflagged} ${isTrigger(rSandwich)}`);
  check("an amount read after a trigger adds to its line when the units can be joined", sumSame === 3 && sumToPiece === 2 && sumToGrams === 120 && sumApart === null && sumPlain === null, `${sumSame} ${sumToPiece} ${sumToGrams} ${sumApart} ${sumPlain}`);
  const mFoods = [{ id: "pp", name: "Palak paneer" }, { id: "cb", name: "Chicken Breast cooked" }, { id: "ch", name: "Chicken" }, { id: "mp", name: "Matar paneer" }, { id: "sand", name: "Egg sandwich", recipe: rRows }];
  const missLine = missedFoods("250 g chicken breast and 300 g palak paneer", mFoods, ["cb"]);
  const missOnly = missedFoods("250 g chicken breast", mFoods, ["cb"]);
  const missNone = missedFoods("250 g chicken breast", mFoods, []);
  const missTrigger = missedFoods("1 egg sandwich and palak paneer", mFoods, []);
  check("foods named in the line that the reader left out are found for the note", JSON.stringify(missLine) === JSON.stringify(["Palak paneer"]) && missOnly.length === 0 && JSON.stringify(missNone) === JSON.stringify(["Chicken"]) && JSON.stringify(missTrigger) === JSON.stringify(["Palak paneer"]), `${JSON.stringify(missLine)} ${JSON.stringify(missOnly)} ${JSON.stringify(missNone)} ${JSON.stringify(missTrigger)}`);
  return lines;
}
