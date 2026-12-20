/** What the model answers, checked with Zod before it reaches the app. */
import { z } from "zod";
import { MEAL_TYPES, PANTRY_UNITS } from "../data/model";

const grams = z.number().min(0).describe("Grams");

export const pantryMatchSchema = z.object({
  itemName: z.string().describe("The meal item name this match belongs to"),
  pantryId: z.string().describe("id of the matching pantry item"),
  amount: z.number().min(0).describe("Amount to deduct from that pantry item"),
  unit: z.enum(PANTRY_UNITS),
});

export const foodItemSchema = z.object({
  name: z.string().min(1).describe("Short food name, e.g. 'Scrambled eggs'"),
  quantity: z.string().describe("Estimated portion, e.g. '2 eggs (100 g)'"),
  kcal: z.number().min(0),
  protein: grams,
  carbs: grams,
  fat: grams,
});

export const mealSchema = z.object({
  title: z.string().min(1).describe("A short name for the whole meal"),
  mealType: z.enum(MEAL_TYPES),
  items: z.array(foodItemSchema).min(1),
  confidence: z
    .enum(["low", "medium", "high"])
    .describe("How sure the estimate is: low when portions had to be guessed"),
  notes: z
    .string()
    .describe("One or two sentences: assumptions made, or what would sharpen the estimate"),
  heard: z
    .string()
    .describe("For a voice recording: what the person said, word for word. Otherwise empty."),
  pantryMatches: z
    .array(pantryMatchSchema)
    .optional()
    .describe("Pantry items used in this meal, with amounts to deduct"),
});
export type MealAnswer = z.infer<typeof mealSchema>;

export const goalsSchema = z.object({
  kcal: z.number().min(800).max(6000),
  protein: grams,
  carbs: grams,
  fat: grams,
  rationale: z.string().describe("Two to four sentences explaining the numbers"),
});
export type GoalsAnswer = z.infer<typeof goalsSchema>;

const grams100 = z.number().min(0).describe("Per 100 g");

export const pantryNutritionSchema = z.object({
  calories: grams100.describe("kcal per 100 g"),
  protein: grams100,
  fat: grams100,
  carbs: grams100,
  fiber: grams100.optional(),
  salt: grams100.optional(),
});

export const pantryDraftSchema = z.object({
  name: z.string().min(1),
  brand: z.string().optional(),
  quantity: z.number().min(0),
  unit: z.enum(PANTRY_UNITS),
  packageSize: z.number().min(0).optional(),
  nutritionPer100g: pantryNutritionSchema,
  sourceUrl: z.string().optional(),
  needsVerification: z.boolean(),
  aliases: z.array(z.string()).optional(),
});

export const pantryListSchema = z.object({
  items: z.array(pantryDraftSchema),
});
export type PantryDraft = z.infer<typeof pantryDraftSchema>;
export type PantryListAnswer = z.infer<typeof pantryListSchema>;

export const recipeIngredientSchema = z.object({
  name: z.string().min(1),
  quantity: z.number().min(0),
  unit: z.enum(PANTRY_UNITS),
});

export const weeklyRecipeDraftSchema = z.object({
  dayOfWeek: z.number().int().min(0).max(6).describe("0 = Monday, 6 = Sunday"),
  mealType: z.enum(MEAL_TYPES),
  title: z.string().min(1),
  ingredients: z.array(recipeIngredientSchema).min(1),
  macros: z.object({
    calories: z.number().min(0),
    protein: grams,
    carbs: grams,
    fat: grams,
  }),
  instructions: z.string().describe("Short cooking steps"),
});

export const weeklyPlanSchema = z.object({
  recipes: z.array(weeklyRecipeDraftSchema).min(1),
});
export type WeeklyPlanAnswer = z.infer<typeof weeklyPlanSchema>;
