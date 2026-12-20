/** Grid of logged meals that have a photo — images stay on the diary entries. */
import { useMemo, useState } from "react";
import { type MealType, MEAL_LABELS, MEAL_TYPES } from "../data/model";
import { PageTitle } from "./kit";
import { BlobImg, EntryPhotoDialog } from "./Photo";
import { useApp } from "./state";

export function Gallery() {
  const { entries, saveEntry } = useApp();
  const [meal, setMeal] = useState<MealType | "all">("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const photos = useMemo(() => {
    return entries
      .filter((e) => e.photo)
      .filter((e) => meal === "all" || e.mealType === meal)
      .filter((e) => !from || e.date >= from)
      .filter((e) => !to || e.date <= to)
      .sort((a, b) => b.time - a.time);
  }, [entries, meal, from, to]);

  const open = photos.find((e) => e.id === openId);

  return (
    <>
      <PageTitle title="Gallery" subtitle="Photos already attached to meals in the log." />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        {(["all", ...MEAL_TYPES] as const).map((t) => (
          <button
            key={t}
            type="button"
            className="chip"
            aria-pressed={meal === t}
            onClick={() => setMeal(t)}
          >
            {t === "all" ? "All" : MEAL_LABELS[t]}
          </button>
        ))}
        <label className="ml-auto text-xs text-stone-500">
          From
          <input
            className="input mt-1"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </label>
        <label className="text-xs text-stone-500">
          To
          <input className="input mt-1" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {photos.length === 0 ? (
        <div className="card text-center text-sm text-stone-500 dark:text-stone-400">
          No meal photos yet. Add one from Today’s log.
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((e) => (
            <li key={e.id}>
              <button
                type="button"
                className="group w-full overflow-hidden rounded-2xl border border-stone-200 bg-white text-left shadow-sm dark:border-stone-800 dark:bg-stone-900"
                onClick={() => setOpenId(e.id)}
              >
                {e.photo ? (
                  <BlobImg blob={e.photo} alt={e.title} className="aspect-square w-full object-cover" />
                ) : null}
                <div className="p-2">
                  <div className="truncate text-sm font-medium">{e.title}</div>
                  <div className="text-xs text-stone-500">
                    {e.date} · {MEAL_LABELS[e.mealType]}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open?.photo ? (
        <EntryPhotoDialog
          entry={open}
          onClose={() => setOpenId(null)}
          onReplace={(photo) => void saveEntry({ ...open, photo })}
          onRemove={() => {
            const { photo: _p, ...rest } = open;
            void saveEntry(rest);
            setOpenId(null);
          }}
        />
      ) : null}
    </>
  );
}
