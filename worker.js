const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const LABEL_MODEL = "@cf/cloudflare/clairic-flash";

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function menuFoods(raw) {
  if (!Array.isArray(raw)) return [];
  const foods = [];
  for (const item of raw.slice(0, 250)) {
    const id = String(item?.id || "").trim().slice(0, 80);
    const name = String(item?.name || "").trim().slice(0, 80);
    const unit = item?.unit === "ml" || item?.unit === "count" ? item.unit : "g";
    if (id && name) foods.push({ id, name, unit });
  }
  return foods;
}

function readJson(text) {
  const raw = String(text || "");
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
}

async function readPlate(request, env) {
  if (request.method === "GET") return json({ ok: true, model: MODEL, connected: Boolean(env.AI) });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The plate line was not readable." }, 400);
  }
  const text = String(body.text || "").trim().slice(0, 400);
  const foods = menuFoods(body.foods);
  if (!text) return json({ error: "Type what you ate." }, 400);
  if (!foods.length) return json({ error: "The menu is empty." }, 400);
  if (!env.AI) return json({ error: "The plate reader is not connected." }, 500);

  // The model picks a food by row number. A long id is easy to copy wrongly, and a wrong copy loses the food.
  const catalog = foods.map((food, index) => `${index + 1} | ${food.name} | ${food.unit}`).join("\n");
  let result;
  try {
    result = await env.AI.run(MODEL, {
      messages: [
        {
          role: "system",
          content: "Match foods to the menu. Reply with JSON only, no other words. Shape: {\"items\":[{\"n\":1,\"name\":\"menu name\",\"amount\":1}],\"unmatched\":[\"words\"]}. n is the number of the menu row. amount is how many of that menu unit they ate. Put foods that are not on the menu in unmatched.",
        },
        { role: "user", content: `Ate: ${text}\n\nMenu:\n${catalog}` },
      ],
      max_tokens: 400,
      temperature: 0,
    });
  } catch (err) {
    return json({ error: "The plate reader did not answer.", detail: String(err && err.message || err || "").slice(0, 180) }, 502);
  }

  const responseText = typeof result?.response === "string"
    ? result.response
    : JSON.stringify(result?.response ?? result ?? "");
  const parsed = result?.response && typeof result.response === "object"
    ? result.response
    : readJson(responseText);
  const byId = new Map(foods.map((food) => [food.id, food]));
  const items = [];
  const dropped = [];
  const seen = new Set();
  for (const row of Array.isArray(parsed?.items) ? parsed.items : []) {
    const pick = Number(row?.n ?? row?.id);
    const food = Number.isInteger(pick) && pick >= 1 && pick <= foods.length
      ? foods[pick - 1]
      : byId.get(String(row?.n ?? row?.id ?? ""));
    const amount = Math.round(Number(row?.amount) * 10) / 10;
    // A row that points at no menu food goes back by its name, so the app can say it was left out.
    if (!food) {
      const name = String(row?.name || "").trim().slice(0, 60);
      if (name && !dropped.includes(name)) dropped.push(name);
      continue;
    }
    if (seen.has(food.id) || !(amount > 0) || amount > 5000) continue;
    seen.add(food.id);
    items.push({ id: food.id, name: food.name, amount, unit: food.unit });
  }
  const unmatched = Array.isArray(parsed?.unmatched)
    ? parsed.unmatched.map((item) => String(item).trim().slice(0, 80)).filter(Boolean).slice(0, 8)
    : [];
  return json({ items, unmatched, dropped });
}

function clampNum(value, max) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(Math.min(n, max) * 10) / 10;
}

function clampInt(value, max) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(n, max);
}

const THINK_KINDS = [
  ["calories", (day, rules) => day.kcal <= rules.kcalMax],
  ["protein", (day, rules) => day.protein >= rules.proteinMin],
  ["fat", (day, rules) => day.fat <= rules.fatMax],
  ["carbohydrate", (day, rules) => day.carb <= rules.carbMax],
  ["sugar", (day, rules) => day.sugar < rules.sugarMax],
  ["fiber", (day, rules) => day.fiber >= rules.fiberMin],
];

function thinkBrief(body) {
  const person = ["Surya", "Sahi", "Nonu"].includes(body?.person) ? body.person : "This person";
  const rules = {
    kcalMax: clampNum(body?.rules?.kcalMax, 20000),
    proteinMin: clampNum(body?.rules?.proteinMin, 1000),
    fatMax: clampNum(body?.rules?.fatMax, 1000),
    carbMax: clampNum(body?.rules?.carbMax, 2000),
    sugarMax: clampNum(body?.rules?.sugarMax, 1000),
    fiberMin: clampNum(body?.rules?.fiberMin, 500),
  };
  const days = [];
  for (const row of (Array.isArray(body?.days) ? body.days : []).slice(0, 7)) {
    const date = String(row?.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    if (!row?.logged) {
      days.push({ date, logged: false });
      continue;
    }
    days.push({
      date,
      logged: true,
      kcal: Math.round(clampNum(row.kcal, 20000)),
      protein: clampNum(row.protein, 1000),
      fat: clampNum(row.fat, 1000),
      carb: clampNum(row.carb, 2000),
      sugar: clampNum(row.sugar, 1000),
      fiber: clampNum(row.fiber, 500),
      vitamins: clampInt(row.vitamins, 14),
      minerals: clampInt(row.minerals, 13),
    });
  }
  return { person, rules, days };
}

function factSheet(brief) {
  const logged = brief.days.filter((day) => day.logged);
  const lines = [
    `Person: ${brief.person}`,
    `Goals: calories at or under ${brief.rules.kcalMax}, protein at least ${brief.rules.proteinMin} g, fat at or under ${brief.rules.fatMax} g, carbohydrate at or under ${brief.rules.carbMax} g, sugar under ${brief.rules.sugarMax} g, fiber at least ${brief.rules.fiberMin} g.`,
    "Vitamins are counted out of 14. Minerals are counted out of 13.",
    `Days listed: ${brief.days.length}.`,
  ];
  for (const day of brief.days) {
    if (!day.logged) {
      lines.push(`${day.date}: no food logged.`);
      continue;
    }
    const on = [];
    const off = [];
    for (const [name, hit] of THINK_KINDS) (hit(day, brief.rules) ? on : off).push(name);
    lines.push(
      `${day.date}: ${day.kcal} kcal, ${day.protein} g protein, ${day.fat} g fat, ${day.carb} g carbohydrate, ${day.sugar} g sugar, ${day.fiber} g fiber, vitamins ${day.vitamins} of 14, minerals ${day.minerals} of 13. On goal: ${on.join(", ") || "none"}. Off goal: ${off.join(", ") || "none"}.`,
    );
  }
  const tally = THINK_KINDS.map(([name, hit]) => `${name} on ${logged.filter((day) => hit(day, brief.rules)).length} of ${logged.length}`);
  lines.push(`Logged days: ${logged.length}. Empty days: ${brief.days.length - logged.length}. ${tally.join(". ")}.`);
  return lines.join("\n");
}

function candidateLines(parsed, responseText) {
  const found = [];
  const push = (line) => {
    const text = String(line || "").trim();
    if (text && !found.includes(text)) found.push(text);
  };
  if (Array.isArray(parsed?.lines)) {
    parsed.lines.forEach(push);
    return found;
  }
  if (typeof parsed?.lines === "string") push(parsed.lines);
  const re = /"([^"\\]{20,})"/g;
  let match;
  while ((match = re.exec(String(responseText || "")))) push(match[1]);
  return found;
}

function allowedNumbers(text) {
  const allowed = new Set();
  for (const match of String(text).matchAll(/\d+(?:\.\d+)?/g)) {
    allowed.add(match[0]);
    const n = Number(match[0]);
    if (Number.isFinite(n)) allowed.add(String(n));
  }
  return allowed;
}

function groundedLines(parsed, allowed) {
  const rows = Array.isArray(parsed?.lines) ? parsed.lines : [];
  const lines = [];
  for (const row of rows) {
    const line = String(row || "").replace(/\s+/g, " ").trim().slice(0, 220);
    if (!line) continue;
    const flat = line.replace(/(\d),(\d)/g, "$1$2");
    const nums = flat.match(/\d+(?:\.\d+)?/g) || [];
    if (!nums.every((n) => allowed.has(n) || allowed.has(String(Number(n))))) continue;
    lines.push(line);
    if (lines.length === 3) break;
  }
  return lines;
}

async function readThink(request, env) {
  if (request.method === "GET") return json({ ok: true, model: MODEL, connected: Boolean(env.AI) });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The counts were not readable." }, 400);
  }
  const brief = thinkBrief(body);
  if (!brief.days.some((day) => day.logged)) return json({ error: "Log a meal first." }, 400);
  if (!env.AI) return json({ error: "Think is not connected." }, 500);
  const facts = factSheet(brief);
  let result;
  try {
    result = await env.AI.run(MODEL, {
      messages: [
        {
          role: "system",
          content: "You write three sentences for a diet log. Use only the facts in the user message. Do not invent foods, days, or numbers. Do not give medical advice. Do not tell them to change a saved meal. Sugar is on goal only when it is under the maximum. Plain sentences. No markdown. Reply with JSON only, and lines must be an array of three strings, like {\"lines\":[\"First sentence.\",\"Second sentence.\",\"Third sentence.\"]}",
        },
        { role: "user", content: facts },
      ],
      max_tokens: 320,
      temperature: 0,
    });
  } catch (err) {
    return json({ error: "Think did not answer.", detail: String(err && err.message || err || "").slice(0, 180) }, 502);
  }
  const responseText = typeof result?.response === "string"
    ? result.response
    : JSON.stringify(result?.response ?? result ?? "");
  const parsed = result?.response && typeof result.response === "object"
    ? result.response
    : readJson(responseText);
  const lines = groundedLines({ lines: candidateLines(parsed, responseText) }, allowedNumbers(facts));
  if (!lines.length) {
    return json({ error: "The note did not stay on these numbers.", detail: responseText.slice(0, 180) }, 502);
  }
  return json({ lines });
}

const LABEL_MICROS = {
  vit_a: { unit: "mcg", max: 100000 },
  vit_b1: { unit: "mg", max: 5000 },
  vit_b2: { unit: "mg", max: 5000 },
  vit_b3: { unit: "mg", max: 5000 },
  vit_b4: { unit: "mg", max: 5000 },
  vit_b5: { unit: "mg", max: 5000 },
  vit_b6: { unit: "mg", max: 5000 },
  vit_b7: { unit: "mcg", max: 100000 },
  vit_b9: { unit: "mcg", max: 100000 },
  vit_b12: { unit: "mcg", max: 100000 },
  vit_c: { unit: "mg", max: 10000 },
  vit_d: { unit: "mcg", max: 1000, iuPer: 40 },
  vit_e: { unit: "mg", max: 5000 },
  vit_k: { unit: "mcg", max: 100000 },
  min_na: { unit: "mg", max: 20000 },
  min_k: { unit: "mg", max: 20000 },
  min_ca: { unit: "mg", max: 20000 },
  min_fe: { unit: "mg", max: 5000 },
  min_zn: { unit: "mg", max: 5000 },
  min_i: { unit: "mcg", max: 100000 },
  min_mg: { unit: "mg", max: 20000 },
  min_mn: { unit: "mg", max: 5000 },
  min_cr: { unit: "mcg", max: 100000 },
  min_cu: { unit: "mg", max: 5000 },
  min_mo: { unit: "mcg", max: 100000 },
  min_p: { unit: "mg", max: 20000 },
  min_se: { unit: "mcg", max: 100000 },
};

function labelRound(n) {
  return Math.round(n * 10) / 10;
}

function unitName(raw) {
  const text = String(raw || "").trim().toLowerCase().replace(/[µμ]/g, "u").replace(/\s+/g, "");
  if (!text) return "";
  if (text === "mcg" || text === "ug") return "mcg";
  if (text === "mg") return "mg";
  if (text === "g" || text === "gram" || text === "grams") return "g";
  if (text === "iu") return "iu";
  if (text.includes("%") || text === "dv") return "%";
  return "";
}

function parseAmount(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number") return { n: raw, unit: "" };
  if (typeof raw === "object") {
    const unit = unitName(raw.unit);
    if (unit === "%") return { drop: true };
    return { n: Number(raw.value ?? raw.amount), unit };
  }
  const text = String(raw).trim();
  if (/%/.test(text)) return { drop: true };
  const match = text.match(/^(-?\d+(?:\.\d+)?)\s*([a-zµμ%]+)?/i);
  if (!match) return null;
  return { n: Number(match[1]), unit: unitName(match[2] || "") };
}

function amountInUnit(raw, spec) {
  const parsed = parseAmount(raw);
  if (!parsed || parsed.drop) return null;
  const n = parsed.n;
  if (!Number.isFinite(n) || n < 0) return null;
  let converted = n;
  const unit = parsed.unit;
  if (unit && unit !== spec.unit) {
    if (unit === "iu") {
      if (!spec.iuPer) return null;
      converted = n / spec.iuPer;
    } else if (unit === "g" && spec.unit === "mg") converted = n * 1000;
    else if (unit === "g" && spec.unit === "mcg") converted = n * 1e6;
    else if (unit === "mg" && spec.unit === "mcg") converted = n * 1000;
    else if (unit === "mcg" && spec.unit === "mg") converted = n / 1000;
    else if (unit === "mg" && spec.unit === "g") converted = n / 1000;
    else if (unit === "mcg" && spec.unit === "g") converted = n / 1e6;
    else return null;
  }
  if (converted > spec.max) return null;
  const rounded = labelRound(converted);
  if (rounded === 0 && converted > 0) return null;
  return rounded;
}

function labelMacro(raw, max) {
  return amountInUnit(raw, { unit: "g", max });
}

export function sanitizeLabel(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const block = source.serving && typeof source.serving === "object" ? source.serving : {};
  const unitText = String(block.unit ?? source.servingUnit ?? "").toLowerCase();
  const amount = Number(block.amount ?? source.servingAmount ?? (typeof source.serving === "number" ? source.serving : NaN));
  const amountOk = Number.isFinite(amount) && amount > 0 && amount <= 5000;
  let servingUnit = "";
  if (/\bml\b|millilit/.test(unitText)) servingUnit = "ml";
  else if (/count|tablet|capsule|piece|softgel|gummy|scoop/.test(unitText)) servingUnit = "count";
  else if (unitText === "" || /\b(g|gram)/.test(unitText)) servingUnit = "g";
  const household = /cup|tbsp|tablespoon|tsp|teaspoon|oz|ounce/.test(unitText);
  const servingKnown = Boolean(servingUnit) && amountOk && !(household && servingUnit !== "ml" && servingUnit !== "g");
  const serving = servingKnown ? labelRound(amount) : 100;
  if (!servingKnown) servingUnit = "g";
  const micros = {};
  const bag = source.micros && typeof source.micros === "object" ? source.micros : {};
  for (const [key, spec] of Object.entries(LABEL_MICROS)) {
    const value = amountInUnit(bag[key] ?? source[key], spec);
    if (value == null) continue;
    micros[key] = value;
  }
  const kcal = amountInUnit(source.kcal, { unit: "kcal", max: 10000 });
  return {
    name: String(source.name || "").replace(/\s+/g, " ").trim().slice(0, 80),
    serving,
    servingUnit,
    servingKnown,
    kcal,
    protein: labelMacro(source.protein, 1000),
    fat: labelMacro(source.fat, 1000),
    sat: labelMacro(source.sat, 1000),
    carb: labelMacro(source.carb, 1000),
    sugar: labelMacro(source.sugar, 1000),
    fiber: labelMacro(source.fiber, 1000),
    cholesterol: amountInUnit(source.cholesterol, { unit: "mg", max: 5000 }),
    micros,
  };
}

function labelImage(raw) {
  const image = String(raw || "").trim().replace(/\s+/g, "");
  if (!/^data:image\/(?:jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(image)) return { error: "Use a photo of the label." };
  if (image.length > 2000000) return { error: "That photo is too large. Move closer and try again." };
  return { image };
}

const LABEL_AMOUNT = "Printed amount for one serving. Use the amount column, not the % Daily Value. Null when that amount is not printed.";

function labelNumberField(unit, instructions) {
  return {
    type: "number",
    unit,
    decimals: 1,
    minimum: 0,
    instructions: instructions || LABEL_AMOUNT,
  };
}

function labelFields() {
  return {
    serving_g: labelNumberField("g", "Gram weight in parentheses for one serving, such as 50 in '1/2 cup (50 g)'. Null when no gram weight is printed."),
    serving_ml: labelNumberField("ml", "Millilitres of one serving. Null when no ml amount is printed."),
    serving_count: labelNumberField("count", "Tablets, capsules, or pieces in one serving. Null when the serving is a weight."),
    kcal: labelNumberField("kcal", "The calorie number on the Calories line. Not a percent."),
    fat: labelNumberField("g", "Grams on the Fat line. Not saturated fat and not the percent."),
    sat: labelNumberField("g", "Grams on the Saturated line only. Not trans fat and not the percent."),
    trans: labelNumberField("g", "Grams on the Trans line. Use 0 when the label prints 0. Null when trans fat is not printed."),
    carb: labelNumberField("g", "Grams on the Carbohydrate line. Not fibre and not sugar."),
    fiber: labelNumberField("g", "Grams on the Fibre or Fiber line. Not the percent."),
    sugar: labelNumberField("g", "Grams on the Sugars line. Not the percent."),
    protein: labelNumberField("g", "Grams on the Protein line."),
    cholesterol: labelNumberField("mg", "Milligrams on the Cholesterol line. Use 0 when the label prints 0."),
    min_na: labelNumberField("mg", "Milligrams on the Sodium line. Not the percent column."),
    min_k: labelNumberField("mg", "Milligrams on the Potassium line. Not the percent column and not the sodium number."),
    min_ca: labelNumberField("mg", "Milligrams on the Calcium line. Not the percent column."),
    min_fe: labelNumberField("mg", "Milligrams on the Iron line. Not the percent column."),
    vit_a: labelNumberField("mcg", "Micrograms of vitamin A printed as an amount. Null when only a percent is printed."),
    vit_c: labelNumberField("mg", "Milligrams of vitamin C printed as an amount. Null when only a percent is printed."),
    vit_d: labelNumberField("mcg", "Micrograms of vitamin D. Null when vitamin D is printed only in IU or only as a percent."),
    vit_d_iu: labelNumberField("IU", "Vitamin D printed in IU. Null when it is printed in mcg or is absent."),
  };
}

function clairicAnswers(result) {
  if (result?.answers) return result.answers;
  if (result?.result?.answers) return result.result.answers;
  if (result?.response?.answers) return result.response.answers;
  return null;
}

function clairicValue(answer) {
  if (!answer || answer.value == null || answer.valid === false || answer.failure_reason) return null;
  if (typeof answer.p_null === "number" && answer.p_null >= 0.5) return null;
  if (answer.source === "readout") return null;
  return answer.value;
}

export function labelFromClairic(result) {
  const answers = clairicAnswers(result) || {};
  const take = (key) => clairicValue(answers[key]);
  const grams = take("serving_g");
  const ml = take("serving_ml");
  const count = take("serving_count");
  const trans = take("trans");
  let sat = take("sat");
  if (typeof sat === "number" && typeof trans === "number") sat = sat + trans;
  else if (sat == null && typeof trans === "number") sat = trans;
  const serving = grams != null ? { amount: grams, unit: "g" }
    : ml != null ? { amount: ml, unit: "ml" }
    : count != null ? { amount: count, unit: "count" }
    : {};
  const micros = {};
  for (const key of Object.keys(LABEL_MICROS)) {
    const value = take(key);
    if (value != null) micros[key] = value;
  }
  if (micros.vit_d == null) {
    const iu = take("vit_d_iu");
    if (iu != null) micros.vit_d = { value: iu, unit: "IU" };
  }
  return sanitizeLabel({
    serving,
    kcal: take("kcal"),
    protein: take("protein"),
    fat: take("fat"),
    sat,
    carb: take("carb"),
    sugar: take("sugar"),
    fiber: take("fiber"),
    cholesterol: take("cholesterol"),
    micros,
  });
}

async function readLabel(request, env) {
  if (request.method === "GET") return json({ ok: true, model: LABEL_MODEL, connected: Boolean(env.AI) });
  if (request.method !== "POST") return json({ error: "Use POST." }, 405);
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ error: "The label photo was not readable." }, 400);
  }
  const photo = labelImage(body.image);
  if (photo.error) return json({ error: photo.error }, 400);
  if (!env.AI) return json({ error: "The label reader is not connected." }, 500);
  let result;
  try {
    result = await env.AI.run(LABEL_MODEL, {
      model: "clairic-flash",
      state: "Nutrition facts label. Read the printed amount for one serving.",
      images: [photo.image],
      fields: labelFields(),
    });
  } catch (err) {
    return json({ error: "The label reader did not answer.", detail: String(err && err.message || err || "").slice(0, 180) }, 502);
  }
  if (!clairicAnswers(result)) {
    return json({ error: "The label reader did not answer.", detail: "No amounts came back." }, 502);
  }
  return json(labelFromClairic(result));
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/plate" || url.pathname === "/vAI/api/plate") return readPlate(request, env);
    if (url.pathname === "/api/think" || url.pathname === "/vAI/api/think") return readThink(request, env);
    if (url.pathname === "/api/label" || url.pathname === "/vAI/api/label") return readLabel(request, env);
    return env.ASSETS.fetch(request);
  },
};
