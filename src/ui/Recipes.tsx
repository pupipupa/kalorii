/** Weekly meal plan, generated from pantry stock and the calorie goal. */
import { useMemo, useState } from "react";
import { AiError } from "../ai/call";
import { generateWeekPlan } from "../ai/recipes";
import { dayKey } from "../data/dates";
import { NOT_STORED } from "../data/db";
import {
  MEAL_LABELS,
  MEAL_TYPES,
  type MealType,
  newId,
  type RecipeIngredient,
  type WeeklyRecipe,
  WEEKDAY_LABELS,
  PANTRY_UNITS,
  type PantryUnit,
} from "../data/model";
import { asDeductible, deductFromPantry, deductionToast } from "../data/pantry";
import { Button, Icon, Notice, PageTitle } from "./kit";
import { BlobImg, PhotoDialog, PhotoPicker } from "./Photo";
import { go } from "./router";
import { useApp } from "./state";

export function Recipes() {
  const {
    recipes,
    pantryItems,
    goals,
    settings,
    saveRecipe,
    removeRecipe,
    replaceRecipes,
    saveEntry,
    refreshPantry,
    showToast,
  } = useApp();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<WeeklyRecipe | "new" | null>(null);
  const [open, setOpen] = useState<WeeklyRecipe | null>(null);

  const byDay = useMemo(() => {
    return WEEKDAY_LABELS.map((_, day) => recipes.filter((r) => r.dayOfWeek === day));
  }, [recipes]);

  async function generate() {
    if (!settings) {
      go({ name: "settings" });
      return;
    }
    setBusy("Planning the week…");
    setError(null);
    try {
      const plan = await generateWeekPlan({ settings }, goals, pantryItems);
      await replaceRecipes(plan);
    } catch (err) {
      setError(err instanceof AiError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function logRecipe(recipe: WeeklyRecipe) {
    setError(null);
    const now = Date.now();
    const kept = await saveEntry({
      id: newId(),
      date: dayKey(),
      time: now,
      mealType: recipe.mealType,
      title: recipe.title,
      items: [
        {
          name: recipe.title,
          quantity: "1 serving",
          kcal: recipe.macros.calories,
          protein: recipe.macros.protein,
          carbs: recipe.macros.carbs,
          fat: recipe.macros.fat,
        },
      ],
      source: "manual",
      ...(recipe.photo ? { photo: recipe.photo } : {}),
    }).then(
      () => true,
      () => false,
    );
    if (!kept) {
      setError(NOT_STORED);
      return;
    }
    const { deductions } = await deductFromPantry(
      recipe.ingredients.map(asDeductible),
      pantryItems,
    );
    await refreshPantry();
    const msg = deductionToast(deductions);
    showToast(msg ? `Logged · ${msg}` : `Logged “${recipe.title}”`);
    go({ name: "day" });
  }

  return (
    <>
      <PageTitle title="Recipes" subtitle="A week of meals, mostly from what is already in the pantry.">
        <Button icon="spark" busy={!!busy} onClick={() => void generate()}>
          {busy ?? (settings ? "Generate the week (AI)" : "Connect a model")}
        </Button>
      </PageTitle>

      {error ? (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      <div className="mb-4">
        <Button variant="secondary" onClick={() => setEditing("new")}>
          Add a recipe
        </Button>
      </div>

      <div className="grid gap-4">
        {WEEKDAY_LABELS.map((label, day) => (
          <section key={label} className="card">
            <h2 className="text-sm font-semibold tracking-wide text-stone-500 uppercase dark:text-stone-400">
              {label}
            </h2>
            {byDay[day]?.length ? (
              <ul className="mt-2 grid gap-2">
                {byDay[day]?.map((r) => (
                  <li key={r.id} className="flex gap-3 rounded-xl border border-stone-100 p-2 dark:border-stone-800">
                    {r.photo ? (
                      <button type="button" className="shrink-0" onClick={() => setOpen(r)}>
                        <BlobImg blob={r.photo} alt="" className="size-16 rounded-lg object-cover" />
                      </button>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="font-medium">{r.title}</div>
                      <div className="text-xs text-stone-500">
                        {MEAL_LABELS[r.mealType]} · {Math.round(r.macros.calories)} kcal
                      </div>
                      <p className="mt-1 truncate text-xs text-stone-500">
                        {r.ingredients.map((i) => `${i.name} ${i.quantity} ${i.unit}`).join(" · ")}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Button
                          variant="secondary"
                          className="px-3 py-1 text-xs"
                          onClick={() => void logRecipe(r)}
                        >
                          I ate this
                        </Button>
                        <button
                          type="button"
                          className="rounded-lg p-1.5 text-stone-400 hover:text-stone-800"
                          aria-label={`Edit ${r.title}`}
                          onClick={() => setEditing(r)}
                        >
                          <Icon name="edit" className="size-4" />
                        </button>
                        <button
                          type="button"
                          className="rounded-lg p-1.5 text-stone-400 hover:text-rose-600"
                          aria-label={`Delete ${r.title}`}
                          onClick={() => void removeRecipe(r.id)}
                        >
                          <Icon name="trash" className="size-4" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-sm text-stone-500">Nothing planned.</p>
            )}
          </section>
        ))}
      </div>

      {editing ? (
        <RecipeForm
          recipe={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (r) => {
            try {
              await saveRecipe(r);
              setEditing(null);
            } catch {
              setError(NOT_STORED);
            }
          }}
        />
      ) : null}

      {open?.photo ? (
        <PhotoDialog
          photo={open.photo}
          title={open.title}
          nutrients={{
            kcal: open.macros.calories,
            protein: open.macros.protein,
            carbs: open.macros.carbs,
            fat: open.macros.fat,
          }}
          extra={<p className="mt-3 text-sm text-stone-600 dark:text-stone-300">{open.instructions}</p>}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

function emptyIngredient(): RecipeIngredient {
  return { name: "", quantity: 0, unit: "г" };
}

function RecipeForm({
  recipe,
  onClose,
  onSave,
}: {
  recipe: WeeklyRecipe | null;
  onClose: () => void;
  onSave: (r: WeeklyRecipe) => void;
}) {
  const [draft, setDraft] = useState<WeeklyRecipe>(
    recipe ?? {
      id: newId(),
      dayOfWeek: 0,
      mealType: "dinner",
      title: "",
      ingredients: [emptyIngredient()],
      macros: { calories: 0, protein: 0, carbs: 0, fat: 0 },
      instructions: "",
    },
  );

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/70 p-4" role="dialog">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl dark:border-stone-800 dark:bg-stone-900">
        <h2 className="mb-3 text-lg font-semibold">{recipe ? "Edit recipe" : "New recipe"}</h2>
        <div className="grid gap-3">
          <label>
            <span className="label">Title</span>
            <input className="input" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label>
              <span className="label">Day</span>
              <select
                className="input"
                value={draft.dayOfWeek}
                onChange={(e) => setDraft({ ...draft, dayOfWeek: Number(e.target.value) })}
              >
                {WEEKDAY_LABELS.map((l, i) => (
                  <option key={l} value={i}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Meal</span>
              <select
                className="input"
                value={draft.mealType}
                onChange={(e) => setDraft({ ...draft, mealType: e.target.value as MealType })}
              >
                {MEAL_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {MEAL_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-4 gap-2">
            {(["calories", "protein", "carbs", "fat"] as const).map((k) => (
              <label key={k}>
                <span className="label">{k === "calories" ? "kcal" : k}</span>
                <input
                  className="input num"
                  type="number"
                  min={0}
                  step="any"
                  value={draft.macros[k]}
                  onChange={(e) =>
                    setDraft({ ...draft, macros: { ...draft.macros, [k]: Number(e.target.value) || 0 } })
                  }
                />
              </label>
            ))}
          </div>
          <div>
            <span className="label">Ingredients</span>
            {draft.ingredients.map((ing, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: rows have no identity of their own
              <div key={i} className="mb-1 grid grid-cols-[1fr_4.5rem_4.5rem_auto] gap-1">
                <input
                  className="input px-2"
                  aria-label="Ingredient"
                  value={ing.name}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ingredients: draft.ingredients.map((x, j) =>
                        j === i ? { ...x, name: e.target.value } : x,
                      ),
                    })
                  }
                />
                <input
                  className="input num px-2"
                  type="number"
                  min={0}
                  step="any"
                  aria-label="Amount"
                  value={ing.quantity}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ingredients: draft.ingredients.map((x, j) =>
                        j === i ? { ...x, quantity: Number(e.target.value) || 0 } : x,
                      ),
                    })
                  }
                />
                <select
                  className="input px-1"
                  value={ing.unit}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ingredients: draft.ingredients.map((x, j) =>
                        j === i ? { ...x, unit: e.target.value as PantryUnit } : x,
                      ),
                    })
                  }
                >
                  {PANTRY_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="p-1 text-stone-400"
                  aria-label="Remove ingredient"
                  onClick={() =>
                    setDraft({ ...draft, ingredients: draft.ingredients.filter((_, j) => j !== i) })
                  }
                >
                  <Icon name="close" className="size-4" />
                </button>
              </div>
            ))}
            <button
              type="button"
              className="chip mt-1"
              onClick={() => setDraft({ ...draft, ingredients: [...draft.ingredients, emptyIngredient()] })}
            >
              + Ingredient
            </button>
          </div>
          <label>
            <span className="label">Instructions</span>
            <textarea
              className="input min-h-24"
              value={draft.instructions}
              onChange={(e) => setDraft({ ...draft, instructions: e.target.value })}
            />
          </label>
          <div>
            {draft.photo ? (
              <BlobImg blob={draft.photo} alt="" className="mb-2 max-h-32 rounded-xl object-cover" />
            ) : null}
            <PhotoPicker
              className="chip"
              label={draft.photo ? "Replace photo" : "Add photo"}
              onPick={(photo) => setDraft({ ...draft, photo })}
            />
          </div>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={!draft.title.trim() || draft.ingredients.every((i) => !i.name.trim())}
            onClick={() =>
              onSave({ ...draft, ingredients: draft.ingredients.filter((i) => i.name.trim()) })
            }
          >
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}
