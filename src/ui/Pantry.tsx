/** Fridge / products: stock, smart add from text/URLs/photos, quantity edits. */
import { useMemo, useRef, useState } from "react";
import { AiError } from "../ai/call";
import { preparePhoto } from "../ai/image";
import type { ModelImage } from "../ai/meal";
import { parsePantryInput } from "../ai/pantry";
import { NOT_STORED } from "../data/db";
import {
  newId,
  type NutritionPer100g,
  type PantryItem,
  type PantryUnit,
  PANTRY_UNITS,
} from "../data/model";
import { Button, Icon, Notice, PageTitle } from "./kit";
import { go } from "./router";
import { useApp } from "./state";

const EMPTY_N: NutritionPer100g = { calories: 0, protein: 0, fat: 0, carbs: 0 };

function stepFor(unit: PantryUnit): number {
  return unit === "г" || unit === "мл" ? 10 : 1;
}

export function Pantry() {
  const { pantryItems, settings, savePantryItem, removePantryItem } = useApp();
  const [showEmpty, setShowEmpty] = useState(false);
  const [text, setText] = useState("");
  const [photos, setPhotos] = useState<{ model: ModelImage; url: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<PantryItem | "new" | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const visible = useMemo(
    () => pantryItems.filter((p) => (showEmpty ? p.quantity <= 0 : p.quantity > 0)),
    [pantryItems, showEmpty],
  );

  async function addFromInput() {
    if (!settings) {
      go({ name: "settings" });
      return;
    }
    if (!text.trim() && photos.length === 0) return;
    setBusy("Reading products…");
    setError(null);
    try {
      const items = await parsePantryInput(
        { settings },
        { text, images: photos.map((p) => p.model) },
        () => setBusy("Searching the web…"),
      );
      if (!items.length) {
        setError("Nothing could be read. Paste the product page text, or photograph the label.");
        return;
      }
      for (const item of items) {
        await savePantryItem(item);
      }
      setText("");
      for (const p of photos) URL.revokeObjectURL(p.url);
      setPhotos([]);
    } catch (err) {
      setError(err instanceof AiError || err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function pickPhotos(list: FileList | null) {
    if (!list?.length) return;
    setError(null);
    try {
      const next = await Promise.all(
        [...list].map(async (file) => {
          const p = await preparePhoto(file);
          return { model: p.model, url: URL.createObjectURL(p.thumbnail) };
        }),
      );
      setPhotos((old) => [...old, ...next]);
    } catch {
      setError("This image could not be read. Try a JPEG or PNG.");
    }
  }

  async function bump(item: PantryItem, delta: number) {
    const quantity = Math.round((item.quantity + delta) * 100) / 100;
    try {
      await savePantryItem({ ...item, quantity });
    } catch {
      setError(NOT_STORED);
    }
  }

  return (
    <>
      <PageTitle title="Pantry" subtitle="What is in the fridge, with exact macros when you log it.">
        <button type="button" className="chip" aria-pressed={showEmpty} onClick={() => setShowEmpty((v) => !v)}>
          {showEmpty ? "Hide finished" : "Show finished"}
        </button>
      </PageTitle>

      <div className="card grid gap-3">
        <label>
          <span className="label">Add products</span>
          <textarea
            className="input min-h-28 resize-y text-base"
            placeholder="Mix a shopping list, Open Food Facts or shop URLs (one per line), and paste text from a product page."
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => void pickPhotos(e.target.files)}
        />
        {photos.length ? (
          <div className="flex flex-wrap gap-2">
            {photos.map((p) => (
              <img key={p.url} src={p.url} alt="" className="size-16 rounded-lg object-cover" />
            ))}
          </div>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon="camera"
            onClick={() => fileInput.current?.click()}
          >
            Label / receipt photo
          </Button>
          <Button variant="ghost" onClick={() => setEditing("new")}>
            Add by hand
          </Button>
          <Button
            icon="spark"
            busy={!!busy}
            disabled={!text.trim() && photos.length === 0}
            onClick={() => void addFromInput()}
          >
            {busy ?? (settings ? "Add to pantry" : "Connect a model")}
          </Button>
        </div>
      </div>

      {error ? (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      ) : null}

      {visible.length === 0 ? (
        <div className="card mt-4 text-center text-sm text-stone-500 dark:text-stone-400">
          {showEmpty
            ? "No finished products yet."
            : "The fridge is empty. Paste a list or a product link to fill it."}
        </div>
      ) : (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {visible.map((item) => (
            <li
              key={item.id}
              className={`card grid gap-2 ${item.quantity <= 0 ? "opacity-70" : ""}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className={`font-medium ${item.quantity <= 0 ? "line-through" : ""}`}>
                    {item.name}
                  </div>
                  {item.brand ? (
                    <div className="text-xs text-stone-500 dark:text-stone-400">{item.brand}</div>
                  ) : null}
                </div>
                <div className="flex items-center gap-1">
                  {item.sourceUrl ? (
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg p-1.5 text-stone-400 hover:text-brand-700"
                      aria-label="Product page"
                    >
                      <Icon name="link" className="size-4" />
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="rounded-lg p-1.5 text-stone-400 hover:text-stone-800 dark:hover:text-white"
                    aria-label={`Edit ${item.name}`}
                    onClick={() => setEditing(item)}
                  >
                    <Icon name="edit" className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="rounded-lg p-1.5 text-stone-400 hover:text-rose-600"
                    aria-label={`Delete ${item.name}`}
                    onClick={() => void removePantryItem(item.id)}
                  >
                    <Icon name="trash" className="size-4" />
                  </button>
                </div>
              </div>
              <div className="num text-sm font-semibold">
                {item.quantity} {item.unit}
              </div>
              <p className="num text-xs text-stone-500 dark:text-stone-400">
                {Math.round(item.nutritionPer100g.calories)} kcal · P {item.nutritionPer100g.protein} · C{" "}
                {item.nutritionPer100g.carbs} · F {item.nutritionPer100g.fat} / 100 g
              </p>
              {item.needsVerification ? (
                <span className="w-fit rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-200">
                  Check macros
                </span>
              ) : null}
              <div className="flex flex-wrap items-center gap-1 pt-1">
                {item.quantity <= 0 ? (
                  <Button
                    variant="secondary"
                    onClick={() => void bump(item, item.packageSize || 1)}
                  >
                    Restore
                  </Button>
                ) : (
                  <>
                    <Button
                      variant="secondary"
                      className="px-2"
                      aria-label="Decrease"
                      onClick={() => void bump(item, -stepFor(item.unit))}
                    >
                      <Icon name="minus" className="size-4" />
                    </Button>
                    <Button
                      variant="secondary"
                      className="px-2"
                      aria-label="Increase"
                      onClick={() => void bump(item, stepFor(item.unit))}
                    >
                      <Icon name="plus" className="size-4" />
                    </Button>
                    {item.packageSize ? (
                      <Button variant="secondary" onClick={() => void bump(item, item.packageSize ?? 0)}>
                        +1 pack
                      </Button>
                    ) : null}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {editing ? (
        <PantryForm
          item={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSave={async (item) => {
            try {
              await savePantryItem(item);
              setEditing(null);
            } catch {
              setError(NOT_STORED);
            }
          }}
        />
      ) : null}
    </>
  );
}

function PantryForm({
  item,
  onClose,
  onSave,
}: {
  item: PantryItem | null;
  onClose: () => void;
  onSave: (item: PantryItem) => void;
}) {
  const [draft, setDraft] = useState<PantryItem>(
    item ?? {
      id: newId(),
      name: "",
      quantity: 0,
      unit: "г",
      nutritionPer100g: EMPTY_N,
      needsVerification: false,
      updatedAt: Date.now(),
    },
  );
  const n = draft.nutritionPer100g;
  const setN = (patch: Partial<NutritionPer100g>) =>
    setDraft({ ...draft, nutritionPer100g: { ...n, ...patch } });

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/70 p-4" role="dialog">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl dark:border-stone-800 dark:bg-stone-900">
        <h2 className="mb-3 text-lg font-semibold">{item ? "Edit product" : "New product"}</h2>
        <div className="grid gap-3">
          <label>
            <span className="label">Name</span>
            <input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </label>
          <label>
            <span className="label">Brand</span>
            <input
              className="input"
              value={draft.brand ?? ""}
              onChange={(e) => setDraft({ ...draft, brand: e.target.value || undefined })}
            />
          </label>
          <div className="grid grid-cols-3 gap-2">
            <label>
              <span className="label">Stock</span>
              <input
                className="input num"
                type="number"
                min={0}
                step="any"
                value={draft.quantity}
                onChange={(e) => setDraft({ ...draft, quantity: Number(e.target.value) || 0 })}
              />
            </label>
            <label>
              <span className="label">Unit</span>
              <select
                className="input"
                value={draft.unit}
                onChange={(e) => setDraft({ ...draft, unit: e.target.value as PantryUnit })}
              >
                {PANTRY_UNITS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Pack size</span>
              <input
                className="input num"
                type="number"
                min={0}
                step="any"
                value={draft.packageSize ?? ""}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    packageSize: e.target.value ? Number(e.target.value) : undefined,
                  })
                }
              />
            </label>
          </div>
          <p className="label mb-0">Per 100 g</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                ["calories", "kcal"],
                ["protein", "P"],
                ["carbs", "C"],
                ["fat", "F"],
              ] as const
            ).map(([key, label]) => (
              <label key={key}>
                <span className="label">{label}</span>
                <input
                  className="input num"
                  type="number"
                  min={0}
                  step="any"
                  value={n[key]}
                  onChange={(e) => setN({ [key]: Number(e.target.value) || 0 })}
                />
              </label>
            ))}
          </div>
          <label>
            <span className="label">Source URL</span>
            <input
              className="input"
              value={draft.sourceUrl ?? ""}
              onChange={(e) => setDraft({ ...draft, sourceUrl: e.target.value || undefined })}
            />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.needsVerification}
              onChange={(e) => setDraft({ ...draft, needsVerification: e.target.checked })}
            />
            Check macros
          </label>
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!draft.name.trim()} onClick={() => onSave(draft)}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}
