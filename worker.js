const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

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

  const catalog = foods.map((food) => `${food.id} | ${food.name} | ${food.unit}`).join("\n");
  let result;
  try {
    result = await env.AI.run(MODEL, {
      messages: [
        {
          role: "system",
          content: "Match foods to the menu. Reply with JSON only, no other words. Shape: {\"items\":[{\"id\":\"menu id\",\"amount\":1}],\"unmatched\":[\"words\"]}. Use only ids from the menu. amount is how many of that menu unit they ate. Put foods that are not on the menu in unmatched.",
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
  const seen = new Set();
  for (const row of Array.isArray(parsed?.items) ? parsed.items : []) {
    const food = byId.get(String(row?.id || ""));
    const amount = Math.round(Number(row?.amount) * 10) / 10;
    if (!food || seen.has(food.id) || !(amount > 0) || amount > 5000) continue;
    seen.add(food.id);
    items.push({ id: food.id, name: food.name, amount, unit: food.unit });
  }
  const unmatched = Array.isArray(parsed?.unmatched)
    ? parsed.unmatched.map((item) => String(item).trim().slice(0, 80)).filter(Boolean).slice(0, 8)
    : [];
  return json({ items, unmatched });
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/plate" || url.pathname === "/vAI/api/plate") return readPlate(request, env);
    if (url.pathname === "/api/think" || url.pathname === "/vAI/api/think") return readThink(request, env);
    return env.ASSETS.fetch(request);
  },
};
