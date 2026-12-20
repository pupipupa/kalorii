/** Meal photo thumbnail, file picker, and a large preview. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { compressForStorage } from "../data/photo";
import type { Entry, Nutrients } from "../data/model";
import { formatDay } from "../data/dates";
import { entryTotals } from "../data/stats";
import { Button, Icon, MacroLine } from "./kit";

export function BlobImg({
  blob,
  className,
  alt = "",
}: {
  blob: Blob;
  className?: string;
  alt?: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url ? <img src={url} alt={alt} className={className} /> : null;
}

export async function pickCompressedPhoto(file: File | undefined): Promise<Blob | null> {
  if (!file) return null;
  return compressForStorage(file);
}

export function PhotoPicker({
  onPick,
  label = "Add photo",
  className = "",
}: {
  onPick: (blob: Blob) => void;
  label?: string;
  className?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void pickCompressedPhoto(file).then((b) => b && onPick(b));
        }}
      />
      <button type="button" className={className} onClick={() => input.current?.click()}>
        {label}
      </button>
    </>
  );
}

export function PhotoDialog({
  photo,
  title,
  date,
  nutrients,
  onClose,
  onReplace,
  onRemove,
  extra,
}: {
  photo: Blob;
  title: string;
  date?: string;
  nutrients?: Nutrients;
  onClose: () => void;
  onReplace?: ((blob: Blob) => void) | undefined;
  onRemove?: (() => void) | undefined;
  extra?: ReactNode;
}) {
  const replace = useRef<HTMLInputElement>(null);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-stone-950/70 p-4" role="dialog">
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close" onClick={onClose} />
      <div className="relative z-10 max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-4 shadow-xl dark:border-stone-800 dark:bg-stone-900">
        <div className="mb-3 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {date ? (
              <p className="text-sm text-stone-500 dark:text-stone-400">{formatDay(date)}</p>
            ) : null}
            {nutrients ? (
              <p className="mt-1 text-sm">
                <span className="num font-semibold">{Math.round(nutrients.kcal)} kcal</span>{" "}
                <MacroLine n={nutrients} />
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className="rounded-lg p-2 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
            aria-label="Close"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>
        <BlobImg blob={photo} alt={title} className="max-h-[55dvh] w-full rounded-xl object-contain" />
        {extra}
        {onReplace || onRemove ? (
          <div className="mt-4 flex flex-wrap gap-2">
            {onReplace ? (
              <>
                <input
                  ref={replace}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (file) void pickCompressedPhoto(file).then((b) => b && onReplace(b));
                  }}
                />
                <Button variant="secondary" icon="camera" onClick={() => replace.current?.click()}>
                  Replace
                </Button>
              </>
            ) : null}
            {onRemove ? (
              <Button variant="danger" icon="trash" onClick={onRemove}>
                Remove photo
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function EntryPhotoDialog({
  entry,
  onClose,
  onReplace,
  onRemove,
}: {
  entry: Entry;
  onClose: () => void;
  onReplace?: (blob: Blob) => void;
  onRemove?: () => void;
}) {
  if (!entry.photo) return null;
  return (
    <PhotoDialog
      photo={entry.photo}
      title={entry.title}
      date={entry.date}
      nutrients={entryTotals(entry)}
      onClose={onClose}
      onReplace={onReplace}
      onRemove={onRemove}
    />
  );
}
