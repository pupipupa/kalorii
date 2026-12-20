/** Match logged foods to fridge items, scale macros, and deduct stock. */
import { putPantryItem } from "./db";
import {
  type FoodItem,
  type Nutrients,
  type PantryItem,
  type PantryUnit,
  PANTRY_UNITS,
  type RecipeIngredient,
} from "./model";
import { roundItem } from "./stats";

export interface PantryMatch {
  itemName: string;
  pantryId: string;
  amount: number;
  unit: PantryUnit;
}

export interface Deduction {
  id: string;
  name: string;
  amount: number;
  unit: PantryUnit;
  remaining: number;
  depleted: boolean;
}

export type Deductible = {
  name: string;
  quantity: string | number;
  unit?: PantryUnit;
  pantryId?: string;
  amount?: number;
};

const UNIT_ALIASES: Record<string, PantryUnit> = {
  г: "г",
  g: "г",
  gr: "г",
  gram: "г",
  grams: "г",
  мл: "мл",
  ml: "мл",
  шт: "шт",
  pc: "шт",
  pcs: "шт",
  piece: "шт",
  pieces: "шт",
  банка: "банка",
  can: "банка",
  tin: "банка",
  уп: "уп",
  pack: "уп",
  pkg: "уп",
};

export function normalizeName(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9а-яё]+/giu, " ")
    .trim();
}

export function parseAmount(
  quantity: string | number,
  fallbackUnit?: PantryUnit,
): { amount: number; unit: PantryUnit } | null {
  if (typeof quantity === "number" && Number.isFinite(quantity)) {
    return fallbackUnit ? { amount: quantity, unit: fallbackUnit } : null;
  }
  const raw = String(quantity).trim();
  const m = raw.match(/([\d]+(?:[.,]\d+)?)\s*([^\d\s,;]+)?/);
  if (!m?.[1]) return null;
  const amount = Number(m[1].replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  const token = (m[2] ?? "").toLowerCase().replace(/\.$/, "");
  const unit = (token && UNIT_ALIASES[token]) || fallbackUnit;
  return unit ? { amount, unit } : fallbackUnit ? { amount, unit: fallbackUnit } : null;
}

function gramsOf(amount: number, unit: PantryUnit, item: PantryItem): number | null {
  if (unit === "г" || unit === "мл") return amount;
  if (item.packageSize && (unit === "шт" || unit === "банка" || unit === "уп")) {
    return amount * item.packageSize;
  }
  if (item.unit === "г" || item.unit === "мл") return null;
  return null;
}

export function toGrams(amount: number, unit: PantryUnit, item: PantryItem): number | null {
  if (unit === item.unit) {
    if (unit === "г" || unit === "мл") return amount;
    return item.packageSize ? amount * item.packageSize : null;
  }
  const from = gramsOf(amount, unit, item);
  if (from != null) return from;
  if ((item.unit === "г" || item.unit === "мл") && item.packageSize && unit !== "г" && unit !== "мл") {
    return amount * item.packageSize;
  }
  return null;
}

export function scaleNutrition(item: PantryItem, grams: number): Nutrients {
  const f = grams / 100;
  const n = item.nutritionPer100g;
  return {
    kcal: n.calories * f,
    protein: n.protein * f,
    fat: n.fat * f,
    carbs: n.carbs * f,
  };
}

function tokens(s: string): string[] {
  return normalizeName(s).split(" ").filter((t) => t.length > 1);
}

export function matchScore(item: PantryItem, name: string): number {
  const n = normalizeName(name);
  if (!n) return 0;
  const names = [item.name, item.brand ?? "", ...(item.aliases ?? [])].map(normalizeName).filter(Boolean);
  if (names.includes(n)) return 4;
  if (names.some((c) => c.includes(n) || n.includes(c))) return 3;
  const nt = tokens(name);
  if (!nt.length) return 0;
  let best = 0;
  for (const c of names) {
    const ct = c.split(" ").filter((t) => t.length > 1);
    const hit = nt.filter((t) => ct.includes(t)).length;
    best = Math.max(best, hit / Math.max(nt.length, ct.length));
  }
  return best >= 0.5 ? 1 + best : 0;
}

export function findPantryMatch(name: string, pantry: PantryItem[]): PantryItem | null {
  let best: PantryItem | null = null;
  let score = 0;
  for (const item of pantry) {
    const s = matchScore(item, name);
    if (s > score) {
      score = s;
      best = item;
    }
  }
  return score >= 1 ? best : null;
}

export function applyPantryNutrition(
  items: FoodItem[],
  pantry: PantryItem[],
  matches: PantryMatch[] = [],
): FoodItem[] {
  const byId = new Map(pantry.map((p) => [p.id, p]));
  return items.map((item) => {
    const hinted = matches.find((m) => m.itemName === item.name);
    const match =
      (hinted ? byId.get(hinted.pantryId) : undefined) ?? findPantryMatch(item.name, pantry);
    if (!match) return item;
    const parsed = hinted
      ? { amount: hinted.amount, unit: hinted.unit }
      : parseAmount(item.quantity, match.unit);
    if (!parsed) return item;
    const grams = toGrams(parsed.amount, parsed.unit, match);
    if (grams == null) return item;
    return roundItem({ ...item, ...scaleNutrition(match, grams) });
  });
}

function deductAmount(item: PantryItem, amount: number, unit: PantryUnit): number {
  if (unit === item.unit) return amount;
  const grams = toGrams(amount, unit, item);
  if (grams == null) return amount;
  if (item.unit === "г" || item.unit === "мл") return grams;
  if (item.packageSize && item.packageSize > 0) return grams / item.packageSize;
  return amount;
}

export async function deductFromPantry(
  mealItems: Deductible[],
  pantry: PantryItem[],
  matches: PantryMatch[] = [],
): Promise<{ deductions: Deduction[]; items: PantryItem[] }> {
  const stock = pantry.map((p) => ({ ...p }));
  const byId = new Map(stock.map((p) => [p.id, p]));
  const used = new Map<string, { amount: number; unit: PantryUnit }>();

  for (const meal of mealItems) {
    const hinted = matches.find(
      (m) => m.itemName === meal.name || (meal.pantryId && m.pantryId === meal.pantryId),
    );
    const item =
      (meal.pantryId ? byId.get(meal.pantryId) : undefined) ??
      (hinted ? byId.get(hinted.pantryId) : undefined) ??
      findPantryMatch(meal.name, stock);
    if (!item) continue;
    const parsed =
      meal.amount != null && meal.unit
        ? { amount: meal.amount, unit: meal.unit }
        : hinted
          ? { amount: hinted.amount, unit: hinted.unit }
          : parseAmount(meal.quantity, meal.unit ?? item.unit);
    if (!parsed) continue;
    const delta = deductAmount(item, parsed.amount, parsed.unit);
    const prev = used.get(item.id);
    used.set(item.id, {
      amount: (prev?.amount ?? 0) + delta,
      unit: item.unit,
    });
  }

  const out: Deduction[] = [];
  for (const [id, take] of used) {
    const item = byId.get(id);
    if (!item) continue;
    item.quantity = Math.round((item.quantity - take.amount) * 100) / 100;
    item.updatedAt = Date.now();
    await putPantryItem(item);
    out.push({
      id: item.id,
      name: item.name,
      amount: Math.round(take.amount * 100) / 100,
      unit: item.unit,
      remaining: item.quantity,
      depleted: item.quantity <= 0,
    });
  }
  return { deductions: out, items: stock };
}

export function deductionToast(list: Deduction[]): string {
  if (!list.length) return "";
  return list
    .map((d) =>
      d.depleted
        ? `${d.name}: −${d.amount} ${d.unit} (finished)`
        : `${d.name}: −${d.amount} ${d.unit} (${d.remaining} ${d.unit} left)`,
    )
    .join(" · ");
}

export function isPantryUnit(value: string): value is PantryUnit {
  return (PANTRY_UNITS as readonly string[]).includes(value);
}

export function asDeductible(ing: RecipeIngredient): Deductible {
  return { name: ing.name, quantity: ing.quantity, unit: ing.unit, amount: ing.quantity };
}
