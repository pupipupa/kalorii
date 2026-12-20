/** Turn mixed text, shop URLs and label photos into pantry items. */
import { type ModelMessage, streamText } from "ai";
import { callOptions, languageName, loadModel, WEB_SEARCH_TOOL, webSearchTools } from "llm-connect";
import { newId, type PantryItem } from "../data/model";
import { extractUrls, fetchOffProduct, offBarcodeFromUrl } from "../data/off";
import { type CallContext, canSearch, preflight, structured } from "./call";
import type { ModelImage } from "./meal";
import { type PantryDraft, pantryListSchema } from "./schema";

const SEARCHES = 4;

export function pantryInstructions(language: string | undefined): string {
  return [
    "You extract grocery products for a home pantry in a calorie tracker.",
    "Return one item per distinct product. Ignore headings, prices and store chrome.",
    "Units must be one of: г, мл, шт, банка, уп. Prefer г or мл when a pack weight/volume is known.",
    "nutritionPer100g is kcal (calories), protein, fat, carbs (and fiber/salt if known) per 100 g.",
    "If a URL is given but you cannot read the page, still create a card from the URL slug/title, set needsVerification true, and keep sourceUrl.",
    "If nutrition is guessed or incomplete, set needsVerification true.",
    "quantity is how much the user just bought or currently has; if unknown, use one package (packageSize) or 1.",
    `Write names and brands in ${languageName(language)}.`,
  ].join("\n");
}

function draftToItem(draft: PantryDraft): PantryItem {
  return {
    id: newId(),
    name: draft.name.trim(),
    ...(draft.brand?.trim() ? { brand: draft.brand.trim() } : {}),
    quantity: draft.quantity,
    unit: draft.unit,
    ...(draft.packageSize && draft.packageSize > 0 ? { packageSize: draft.packageSize } : {}),
    nutritionPer100g: draft.nutritionPer100g,
    ...(draft.sourceUrl?.trim() ? { sourceUrl: draft.sourceUrl.trim() } : {}),
    needsVerification: draft.needsVerification,
    ...(draft.aliases?.length ? { aliases: draft.aliases } : {}),
    updatedAt: Date.now(),
  };
}

async function lookupPages(
  ctx: CallContext,
  urls: string[],
  extra: string,
  onSearch?: () => void,
): Promise<string | null> {
  const capabilities = preflight(ctx, [{ role: "user", content: extra }]);
  if (!canSearch(ctx.settings, capabilities) || (!urls.length && !extra.trim())) return null;
  let text = "";
  try {
    const result = streamText({
      model: ctx.model ?? (await loadModel(ctx.settings)),
      instructions:
        "Look up grocery products. For each URL or named product, return the name, brand, pack size and nutrition per 100 g (kcal, protein, fat, carbs), with the source URL. If a page cannot be read, say so.",
      messages: [
        {
          role: "user",
          content: [urls.length ? `Product URLs:\n${urls.join("\n")}` : "", extra].filter(Boolean).join("\n\n"),
        },
      ],
      tools: await webSearchTools(capabilities.webSearch, { maxUses: SEARCHES }),
      maxRetries: 1,
      ...(ctx.signal ? { abortSignal: ctx.signal } : {}),
      ...callOptions(ctx.settings, { capabilities }),
      onError: () => {},
    });
    for await (const part of result.fullStream) {
      if (part.type === "tool-call" && part.toolName === WEB_SEARCH_TOOL) onSearch?.();
      else if (part.type === "text-delta") text += part.text;
      else if (part.type === "error") return null;
    }
  } catch {
    if (ctx.signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    return null;
  }
  return text.trim() || null;
}

export async function parsePantryInput(
  ctx: CallContext,
  input: { text: string; images?: ModelImage[] },
  onSearch?: () => void,
): Promise<PantryItem[]> {
  const urls = extractUrls(input.text);
  const offUrls = urls.filter((u) => offBarcodeFromUrl(u));
  const otherUrls = urls.filter((u) => !offBarcodeFromUrl(u));
  const offItems = (
    await Promise.all(
      offUrls.map(async (url) => {
        const code = offBarcodeFromUrl(url);
        return code ? fetchOffProduct(code, url, newId()) : null;
      }),
    )
  ).filter((x): x is PantryItem => !!x);

  const rest = input.text
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l && !offUrls.includes(l) && !extractUrls(l).some((u) => offUrls.includes(u)))
    .join("\n");

  const needsModel = !!(rest.trim() || otherUrls.length || input.images?.length);
  if (!needsModel) return offItems;

  const found = await lookupPages(ctx, otherUrls, rest, onSearch);
  const content: Exclude<ModelMessage["content"], string> = [
    {
      type: "text",
      text: [
        rest.trim() ? `Shopping list / pasted text:\n${rest.trim()}` : "",
        otherUrls.length ? `Product URLs:\n${otherUrls.join("\n")}` : "",
        offItems.length
          ? `Already imported from Open Food Facts (do not duplicate):\n${offItems.map((p) => p.name).join(", ")}`
          : "",
        found ? `Facts found on the web:\n${found}` : "",
        input.images?.length ? "Label or receipt photos are attached." : "",
      ]
        .filter(Boolean)
        .join("\n\n"),
    },
  ];
  for (const image of input.images ?? []) {
    content.push({
      type: "file",
      mediaType: image.mediaType,
      data: { type: "data", data: image.data },
    });
  }
  const answer = await structured(
    ctx,
    pantryListSchema,
    "pantry",
    pantryInstructions(ctx.settings.language),
    [{ role: "user", content } as ModelMessage],
  );
  return [...offItems, ...answer.items.filter((i) => i.name.trim()).map(draftToItem)];
}
