import { buildCardIndex, symbolTemplates } from "gurchon-card-scan";
import type { SymbolCutout } from "gurchon-card-scan";
import type { ReadResult } from "../../offline/vtes";
import { createOcrEngine } from "./ocrEngine";
import { recognize, type Reader } from "./recognize";
import { withTranslatedTexts, type AppScanCard, type TranslatedTexts } from "./scanCatalog";

export type ScanRequest =
  | { id: number; type: "init"; cards: AppScanCard[]; base: string }
  | { id: number; type: "read"; photo: Blob };

export type ScanResponse = { id: number; ok: true; value: ReadResult | null } | { id: number; ok: false };

async function load<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  return (await response.json()) as T;
}

/** What the worker does of each message: prepare the engine and the index, then read. */
export function createScanHandler(): (request: ScanRequest) => Promise<ScanResponse> {
  let reader: Reader | null = null;
  const handle = async (request: ScanRequest): Promise<ReadResult | null> => {
    if (request.type === "init") {
      const { base, cards } = request;
      const [engine, texts, symbols] = await Promise.all([
        createOcrEngine(base),
        load<TranslatedTexts>(`${base}/translated-texts.json`),
        load<SymbolCutout[]>(`${base}/symbols.json`),
      ]);
      reader = { engine, index: buildCardIndex(withTranslatedTexts(cards, texts)), templates: symbolTemplates(symbols) };
      return null;
    }
    if (!reader) throw new Error("Reading asked before the engine was ready.");
    return recognize(request.photo, reader);
  };
  return async (request) => {
    try {
      return { id: request.id, ok: true, value: await handle(request) };
    } catch {
      return { id: request.id, ok: false };
    }
  };
}
