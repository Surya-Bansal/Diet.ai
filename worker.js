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
  const payload = { items, unmatched };
  if (!items.length) payload.raw = responseText.slice(0, 800);
  return json(payload);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/vAI/api/plate") return readPlate(request, env);
    return env.ASSETS.fetch(request);
  },
};
