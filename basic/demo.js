// The demo profile: ninety days of meals, built the same way at every open from a fixed plan and a fixed
// seed, ending the day before. Nothing here reads or writes storage or the network. app.js keeps this state in
// memory only while Demo is selected, and gives the phone its own state back afterwards.
import {
  PEOPLE, defaultGoals, normalizeFood, scaleFood, sumEntries, todayISO, cleanRecipe, recipeTotals, recipeStartAmount, activityCalories, round1,
} from "./calc.js";

export const DEMO_DAYS = 90;
const DEMO_PERSON = "demo";
const TRIGGER_ID = "custom-demo-egg-sandwich";

// Numbers from a fixed seed, so every open draws the same ninety days.
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The goals of the demo profile: the first profile's numbers under their own name, so the real goals never
// hold a demo entry.
export function demoGoals() {
  const { surya } = defaultGoals();
  return {
    ...surya,
    vitamins: { ...surya.vitamins },
    minerals: { ...surya.minerals },
    supplements: [],
    exercises: Array.isArray(surya.exercises) ? [...surya.exercises] : [],
  };
}

// The foods of the plan, each named by a piece of its name on the menu.
const NAMES = {
  wrap: "bfree", roti: "multigrain flour", tortilla: "protein tortilla", loaf: "whole grains loaf", pasta: "di martino",
  sourdough: "sourdough", bagel: "protein bagel", cereal: "vector",
  paneer: "malai paneer", milk: "2% milk", slice: "kraft singles", yogurt: "zesty lemon", oikos: "oikos pro", cup: "protein yogurt cup",
  espresso: "espresso shot", quencher: "protein quencher", juice: "tropicana",
  kathi: "kathi roll", burger: "wendy",
  avocado: "avocado", berries: "berry",
  eggCurry: "egg curry", bhurji: "paneer bhurji",
  almonds: "almonds", pistachios: "pistachios", cashews: "cashews", walnuts: "walnuts", peanutButter: "peanut butter",
  chicken: "chicken breast", eggs: "whole egg",
  chia: "chia", creatine: "creatine", biotin: "biotin", vitaminD: "k2 + d3", drink: "kirkland signature protein drink",
  greens: "greens", whey: "whey", fishOil: "fish oil", iron: "ferofit", shake: "premier protein", b12: "b12",
  calcium: "calcium citrate", vitaminC: "vitamin c",
};

// A line is a food of the plan, an amount and its unit. A weight in grams moves a little with the day's
// appetite, a number of pieces stays whole, and the trigger brings the foods of its recipe.
const BREAKFASTS = [
  [["trigger", 1], ["espresso", 2, "count"]],
  [["oikos", 1, "count"], ["berries", 80, "g"], ["cereal", 40, "g"], ["chia", 15, "g"], ["almonds", 20, "g"]],
  [["bagel", 1, "count"], ["slice", 2, "count"], ["espresso", 2, "count"]],
  [["cup", 1, "count"], ["whey", 1, "count"], ["peanutButter", 15, "g"], ["juice", 250, "g"]],
  [["bhurji", 80, "g"], ["roti", 60, "g"]],
  [["sourdough", 80, "g"], ["avocado", 70, "g"], ["eggs", 105, "g"]],
  [["eggCurry", 210, "g"], ["roti", 60, "g"]],
  [["cereal", 55, "g"], ["milk", 250, "g"], ["whey", 1, "count"]],
];
const LUNCHES = [
  [["chicken", 200, "g"], ["pasta", 85, "g"]],
  [["chicken", 180, "g"], ["loaf", 86, "g"], ["avocado", 70, "g"]],
  [["kathi", 150, "g"], ["quencher", 1, "count"]],
  [["paneer", 110, "g"], ["roti", 90, "g"]],
  [["chicken", 180, "g"], ["wrap", 2, "count"], ["slice", 1, "count"]],
  [["pasta", 85, "g"], ["chicken", 120, "g"], ["slice", 2, "count"]],
  [["eggCurry", 210, "g"], ["roti", 90, "g"], ["oikos", 1, "count"]],
];
const DINNERS = [
  [["chicken", 200, "g"], ["roti", 60, "g"]],
  [["bhurji", 120, "g"], ["roti", 60, "g"]],
  [["chicken", 180, "g"], ["sourdough", 80, "g"]],
  [["kathi", 150, "g"], ["oikos", 1, "count"], ["milk", 250, "g"]],
  [["eggCurry", 210, "g"], ["roti", 90, "g"]],
  [["chicken", 200, "g"], ["tortilla", 2, "count"], ["slice", 1, "count"]],
  [["paneer", 110, "g"], ["roti", 60, "g"], ["milk", 250, "g"]],
  [["pasta", 85, "g"], ["chicken", 150, "g"]],
  [["bhurji", 80, "g"], ["roti", 90, "g"], ["oikos", 1, "count"]],
];
const SNACKS = [
  [["oikos", 1, "count"], ["berries", 80, "g"], ["chia", 15, "g"]],
  [["almonds", 20, "g"], ["quencher", 1, "count"]],
  [["shake", 1, "count"]],
  [["drink", 1, "count"], ["juice", 250, "g"]],
  [["pistachios", 25, "g"], ["yogurt", 1, "count"]],
  [["cup", 1, "count"], ["peanutButter", 15, "g"]],
  [["burger", 1, "count"]],
  [["cashews", 30, "g"], ["walnuts", 15, "g"]],
  [["oikos", 1, "count"], ["espresso", 2, "count"]],
  [["loaf", 86, "g"], ["peanutButter", 15, "g"], ["milk", 250, "g"]],
  [["eggs", 105, "g"], ["tortilla", 1, "count"]],
];

// The day's supplements, logged as the Protocol meal. Biotin goes with a training day, iron on Mondays and
// Thursdays.
const PROTOCOL = ["creatine", "fishOil", "vitaminD", "vitaminC", "calcium", "b12", "greens"];

// The week's routine, from Sunday: two push days, two pull days, a hike on Thursday, and a walk on Wednesday.
const WEEK = [
  { steps: 5200 },
  { steps: 6800, minutes: 62, exercise: 0, hr: 133 },
  { steps: 6400, minutes: 72, exercise: 1, hr: 127 },
  { steps: 9200 },
  { steps: 11800, minutes: 95, exercise: 2, hr: 148 },
  { steps: 5900, minutes: 58, exercise: 0, hr: 130 },
  { steps: 7600, minutes: 66, exercise: 1, hr: 124 },
];

// An entry's amount and unit in the food's own unit, the way the app writes it. A weight of a food sold by
// the piece becomes pieces.
function portion(food, amount, unit) {
  if (food.unit === unit) return [amount, unit];
  const grams = Number(food.servingGrams) || 0;
  if (food.unit === "count" && grams > 0 && (unit === "g" || unit === "ml")) return [Math.round((amount / grams) * 100) / 100, "count"];
  if (unit === "count" && grams > 0) return [Math.round(amount * grams * 10) / 10, food.unit];
  return [amount, food.unit];
}

// One trigger on the demo menu, saved the way the Menu's trigger form saves one: a name, its foods, and the
// numbers they add up to.
function demoTrigger(foods) {
  const pick = (key) => foods.find((food) => food.name.toLowerCase().includes(NAMES[key]));
  // Each row starts at one piece, or at the size the food's numbers are written for, as the form does.
  const recipe = cleanRecipe([pick("tortilla"), pick("eggs"), pick("slice")]
    .filter(Boolean)
    .map((food) => ({ foodId: food.id, amount: recipeStartAmount(food), unit: food.unit })), foods);
  if (recipe.length < 2) return null;
  const { rows: _rows, ...totals } = recipeTotals(recipe, foods);
  const source = recipe.map((row) => {
    const food = foods.find((item) => item.id === row.foodId);
    const word = row.unit === "g" ? " g" : row.unit === "ml" ? " ml" : " ×";
    return `${row.amount}${word} ${food.name}`;
  }).join(", ");
  return {
    id: TRIGGER_ID,
    name: "Egg sandwich",
    category: "Triggers",
    unit: "count",
    servingCount: 1,
    servingGrams: null,
    servingLabel: "1 count",
    perAmount: 1,
    ...totals,
    source: `From its recipe: ${source}.`,
    approx: true,
    listId: "home",
    recipe,
    trigger: true,
  };
}

export function buildDemo(seedFoods, today = todayISO()) {
  const rand = random(20261223);
  // A copy, so a change made to the demo menu never reaches the shipped foods the real profiles use.
  const foods = JSON.parse(JSON.stringify(Array.isArray(seedFoods) ? seedFoods : [])).map(normalizeFood);
  const named = (key) => foods.find((food) => food.name.toLowerCase().includes(NAMES[key]));
  const trigger = demoTrigger(foods);
  if (trigger) foods.push(trigger);
  const goals = demoGoals();
  const b12 = named("b12");
  const greens = named("greens");
  if (b12 && greens) goals.supplements = [{ foodId: b12.id, count: 1 }, { foodId: greens.id, count: 1 }];
  const entries = [];
  const days = [];
  let serial = 0;
  // The foods of a line with their amounts at a scale: the trigger opens into the foods of its recipe, and
  // a weight in grams moves with the scale. No scale leaves the weights out, which gives the fixed part.
  const resolve = ([key, amount, unit], scale) => {
    if (key === "trigger") {
      return trigger ? trigger.recipe.map((row) => {
        const food = foods.find((item) => item.id === row.foodId);
        return food ? [food, row.amount, row.unit] : null;
      }).filter(Boolean) : [];
    }
    const food = named(key);
    if (!food || (unit === "g" && !(scale > 0))) return [];
    const size = unit === "g" ? Math.max(1, Math.round(amount * scale)) : amount;
    return [[food, ...portion(food, size, unit)]];
  };
  const calories = (lines, scale) => lines.reduce((sum, line) => {
    for (const [food, amount, unit] of resolve(line, scale)) sum += scaleFood(food, amount, unit).kcal;
    return sum;
  }, 0);
  const write = (date, meal, [food, amount, unit], supplement = false) => {
    entries.push({
      id: `demo-e-${serial}`,
      person: DEMO_PERSON,
      date,
      meal,
      foodId: food.id,
      name: food.name,
      amount,
      unit,
      ...scaleFood(food, amount, unit),
      ...(supplement ? { supplement: true } : {}),
    });
    serial += 1;
  };
  const [year, month, day] = String(today).split("-").map(Number);
  for (let i = 0; i < DEMO_DAYS; i++) {
    const when = new Date(year, month - 1, day - (DEMO_DAYS - i));
    const date = todayISO(when);
    // Most days land near the calorie line. About one day in six goes over and about one in nine is light.
    const roll = rand();
    const target = roll < 0.16 ? 2250 + rand() * 360 : roll < 0.27 ? 1560 + rand() * 260 : 1790 + rand() * 280;
    const stepsRoll = rand();
    const minutesRoll = rand();
    const pulseRoll = rand();
    const weightRoll = rand();
    const meals = [
      ["Breakfast", BREAKFASTS[i % BREAKFASTS.length]],
      ["Lunch", LUNCHES[i % LUNCHES.length]],
      ["Snack", SNACKS[(i * 5) % SNACKS.length]],
      ["Dinner", DINNERS[i % DINNERS.length]],
    ];
    // Pieces and the trigger stay as they are. The weights move until the day reaches its calories.
    const lines = meals.flatMap(([, plan]) => plan);
    const fixed = calories(lines, null);
    const moving = calories(lines, 1) - fixed;
    const scale = moving > 0 ? Math.min(1.25, Math.max(0.8, (target - fixed) / moving)) : 1;
    for (const [meal, plan] of meals) {
      for (const line of plan) {
        for (const food of resolve(line, scale)) write(date, meal, food);
      }
    }
    const routine = WEEK[when.getDay()];
    const minutes = routine.minutes ? Math.max(20, routine.minutes + Math.round((minutesRoll - 0.5) * 12)) : 0;
    const avgHr = routine.hr ? routine.hr + Math.round((pulseRoll - 0.5) * 8) : 0;
    const exercise = minutes ? (goals.exercises[routine.exercise] || "") : "";
    const weekday = when.getDay();
    const pills = [...PROTOCOL];
    if (minutes && routine.exercise !== 2) pills.push("biotin");
    if (weekday === 1 || weekday === 4) pills.push("iron");
    for (const key of pills) {
      const food = named(key);
      if (food) write(date, "Protocol", [food, 1, "count"], true);
    }
    const share = i / (DEMO_DAYS - 1);
    const weight = i === 0 ? 84.6 : i === DEMO_DAYS - 1 ? 82.1 : round1(84.6 - 2.5 * share + (weightRoll - 0.5) * 0.45);
    const steps = Math.round((routine.steps * (0.85 + stepsRoll * 0.3)) / 10) * 10;
    days.push({
      person: DEMO_PERSON,
      date,
      exercise,
      burned: activityCalories(steps, minutes, exercise, avgHr),
      steps,
      minutes,
      weight,
      avgHr,
      uncounted: "",
    });
  }
  return { foods, entries, days, goals: { [DEMO_PERSON]: goals } };
}

export function demoSelfTest(seedFoods) {
  const lines = [];
  const check = (name, cond, detail) => lines.push(`${cond ? "PASS" : "FAIL"} ${name}${cond ? "" : " " + detail}`);
  const before = JSON.stringify(seedFoods);
  const demo = buildDemo(seedFoods, "2026-12-23");
  const goals = demo.goals[DEMO_PERSON];
  const byDate = new Map();
  for (const entry of demo.entries) {
    if (!byDate.has(entry.date)) byDate.set(entry.date, []);
    byDate.get(entry.date).push(entry);
  }
  const eaten = demo.days.map((row) => sumEntries(byDate.get(row.date) || []).kcal);
  const over = eaten.filter((n) => n > goals.kcal).length;
  const first = demo.days[0];
  const last = demo.days[demo.days.length - 1];
  const trigger = demo.foods.find((food) => food.id === TRIGGER_ID);
  check("demo is the last name in the Who list", PEOPLE[PEOPLE.length - 1]?.id === DEMO_PERSON, PEOPLE.map((p) => p.id).join(","));
  check("real goals leave the demo out", !("demo" in defaultGoals()) && goals.kcal === defaultGoals().surya.kcal && goals.protein === defaultGoals().surya.protein, `${Object.keys(defaultGoals())} ${goals.kcal}`);
  check("the demo holds ninety days ending the day before", demo.days.length === DEMO_DAYS && first.date === "2026-09-24" && last.date === "2026-12-22" && !byDate.has("2026-12-23") && demo.days.every((row, at) => row.date === todayISO(new Date(2026, 8, 24 + at))), `${demo.days.length} ${first.date} ${last.date}`);
  check("every demo day is logged with its weight, steps and burn", demo.days.every((row) => (byDate.get(row.date) || []).length >= 3 && row.weight > 0 && row.steps > 0 && !row.uncounted && Math.abs(row.burned - activityCalories(row.steps, row.minutes, row.exercise, row.avgHr)) < 0.05), JSON.stringify(demo.days[3]));
  check("most demo days sit near the calorie line and some go over", over >= 10 && over <= 24 && eaten.every((n) => n >= 1350 && n <= 2900), `${over} over of ${eaten.length}, lowest ${Math.min(...eaten)}, highest ${Math.max(...eaten)}`);
  check("demo weight runs from 84.6 to 82.1", first.weight === 84.6 && last.weight === 82.1 && demo.days.every((row, at) => at === 0 || row.weight < 85), `${first.weight} ${last.weight}`);
  check("the demo is the same at every open", JSON.stringify(buildDemo(seedFoods, "2026-12-23")) === JSON.stringify(demo));
  check("the demo follows the calendar", buildDemo(seedFoods, "2027-01-05").days[DEMO_DAYS - 1].date === "2027-01-04" && buildDemo(seedFoods, "2027-01-05").days[0].date === "2026-10-07");
  check("the demo trigger adds up from foods on its menu", Boolean(trigger) && trigger.trigger === true && trigger.recipe.length === 3 && Math.abs(trigger.kcal - recipeTotals(trigger.recipe, demo.foods).kcal) < 0.05 && trigger.recipe.every((row) => demo.foods.some((food) => food.id === row.foodId && food.id !== TRIGGER_ID)), trigger ? `${trigger.kcal} ${trigger.recipe.length}` : "missing");
  check("one demo sandwich is a full wrap, two eggs and a slice", Boolean(trigger) && trigger.recipe.every((row) => row.unit === "g") && trigger.recipe[0].amount === 43 && trigger.recipe[1].amount === 105 && trigger.recipe[2].amount === 21 && trigger.kcal > 250 && trigger.kcal < 500 && trigger.protein > 20, trigger ? JSON.stringify(trigger.recipe) : "missing");
  check("the demo leaves the shipped foods as they were", JSON.stringify(seedFoods) === before && seedFoods.every((food) => food.id !== TRIGGER_ID));
  check("every demo entry has its food and its numbers", demo.entries.length >= 600 && demo.entries.every((entry) => entry.person === DEMO_PERSON && demo.foods.some((food) => food.id === entry.foodId) && entry.factor > 0 && Number.isFinite(entry.kcal)), `${demo.entries.length}`);
  check("the demo goals tick B12 and greens", goals.supplements.length === 2 && goals.supplements.every((item) => demo.foods.some((food) => food.id === item.foodId)), JSON.stringify(goals.supplements));
  return lines;
}
