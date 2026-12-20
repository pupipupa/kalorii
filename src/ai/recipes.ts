/** A week of recipes from the daily calorie goal and what is in the fridge. */
import { languageName } from "llm-connect";
import type { Goals, PantryItem, WeeklyRecipe } from "../data/model";
import { newId } from "../data/model";
import { type CallContext, structured } from "./call";
import { type WeeklyPlanAnswer, weeklyPlanSchema } from "./schema";

export function recipesInstructions(language: string | undefined): string {
  return [
    "You plan a week of home-cooked meals for a calorie tracker.",
    "Prefer foods that are currently in the pantry. You may add a few staples (oil, salt, spices) if needed.",
    "Cover Monday–Sunday (dayOfWeek 0–6). Include breakfast, lunch and dinner each day; snacks only if they help hit the calorie goal.",
    "Each recipe's macros.calories should be a realistic share of the daily calorie goal.",
    "Keep protein reasonably high. Instructions: 3–6 short steps.",
    "Ingredient units must be one of: г, мл, шт, банка, уп.",
    `Write titles and instructions in ${languageName(language)}.`,
  ].join("\n");
}

export function planToRecipes(plan: WeeklyPlanAnswer): WeeklyRecipe[] {
  return plan.recipes.map((r) => ({
    id: newId(),
    dayOfWeek: r.dayOfWeek,
    mealType: r.mealType,
    title: r.title.trim(),
    ingredients: r.ingredients,
    macros: r.macros,
    instructions: r.instructions.trim(),
  }));
}

export async function generateWeekPlan(
  ctx: CallContext,
  goals: Goals,
  pantry: PantryItem[],
): Promise<WeeklyRecipe[]> {
  const stock = pantry.filter((p) => p.quantity > 0);
  const text = [
    `Daily goal: ${goals.kcal} kcal, protein ${goals.protein} g, carbs ${goals.carbs} g, fat ${goals.fat} g.`,
    stock.length
      ? `Pantry (use first):\n${JSON.stringify(
          stock.map((p) => ({
            name: p.name,
            brand: p.brand,
            quantity: p.quantity,
            unit: p.unit,
            nutritionPer100g: p.nutritionPer100g,
          })),
        )}`
      : "The pantry is empty: plan simple meals from common supermarket foods.",
  ].join("\n");
  const plan = await structured(
    ctx,
    weeklyPlanSchema,
    "weekPlan",
    recipesInstructions(ctx.settings.language),
    [{ role: "user", content: text }],
  );
  return planToRecipes(plan);
}
