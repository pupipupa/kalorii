/** Open Food Facts product pages → pantry fields, via their public JSON API. */
import type { NutritionPer100g, PantryItem, PantryUnit } from "./model";
import { isPantryUnit, parseAmount } from "./pantry";

const URL_RE = /https?:\/\/[^\s<>"']+/gi;

export function extractUrls(text: string): string[] {
  return [...new Set((text.match(URL_RE) ?? []).map((u) => u.replace(/[),.;]+$/, "")))];
}

export function offBarcodeFromUrl(url: string): string | null {
  try {
    const u = new URL(url);
    if (!/(^|\.)openfoodfacts\.(org|net)$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/\/(?:cgi\/)?product\/(\d{8,14})/i);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

interface OffProduct {
  product_name?: string;
  product_name_en?: string;
  product_name_fr?: string;
  brands?: string;
  quantity?: string;
  product_quantity?: number;
  nutriments?: Record<string, number | undefined>;
  url?: string;
}

function num(v: number | undefined): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

function nutrition(n: OffProduct["nutriments"]): NutritionPer100g | null {
  if (!n) return null;
  const calories = num(n["energy-kcal_100g"]) ?? num(n.energy_kcal_100g);
  const protein = num(n.proteins_100g);
  const fat = num(n.fat_100g);
  const carbs = num(n.carbohydrates_100g);
  if (calories == null && protein == null && fat == null && carbs == null) return null;
  return {
    calories: calories ?? 0,
    protein: protein ?? 0,
    fat: fat ?? 0,
    carbs: carbs ?? 0,
    ...(num(n.fiber_100g) != null ? { fiber: n.fiber_100g } : {}),
    ...(num(n.salt_100g) != null ? { salt: n.salt_100g } : {}),
  };
}

function unitFromQuantity(q: string | undefined, fallback: PantryUnit): PantryUnit {
  if (!q) return fallback;
  const parsed = parseAmount(q, fallback);
  return parsed?.unit ?? fallback;
}

export function pantryFromOff(product: OffProduct, sourceUrl: string, id: string): PantryItem {
  const n = nutrition(product.nutriments);
  const qty = product.quantity;
  const parsed = qty ? parseAmount(qty, "г") : null;
  const packageSize =
    parsed && (parsed.unit === "г" || parsed.unit === "мл")
      ? parsed.amount
      : typeof product.product_quantity === "number"
        ? product.product_quantity
        : undefined;
  const unit = parsed?.unit ?? unitFromQuantity(qty, packageSize ? "г" : "шт");
  const name =
    product.product_name?.trim() ||
    product.product_name_fr?.trim() ||
    product.product_name_en?.trim() ||
    "Unknown product";
  return {
    id,
    name,
    ...(product.brands?.trim() ? { brand: product.brands.trim() } : {}),
    quantity: packageSize ?? 1,
    unit: isPantryUnit(unit) ? unit : "г",
    ...(packageSize ? { packageSize } : {}),
    nutritionPer100g: n ?? { calories: 0, protein: 0, fat: 0, carbs: 0 },
    sourceUrl,
    needsVerification: !n || n.calories <= 0,
    updatedAt: Date.now(),
  };
}

export async function fetchOffProduct(barcode: string, sourceUrl: string, id: string): Promise<PantryItem | null> {
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${barcode}.json`, {
      headers: { Accept: "application/json" },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { status?: number; product?: OffProduct };
    if (json.status !== 1 || !json.product) return null;
    return pantryFromOff(json.product, sourceUrl, id);
  } catch {
    return null;
  }
}
