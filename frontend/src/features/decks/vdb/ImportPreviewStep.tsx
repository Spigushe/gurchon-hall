import { useId, useMemo, useState } from "react";
import { navigate } from "../../../app/routes";
import { LanguageChips } from "../../../components/LanguageChips";
import { LoadingState } from "../../../components/Loading";
import { RefusalMessage } from "../../../components/RefusalMessage";
import { cardLabel } from "../../../labels";
import { useGuardedAction } from "../../../components/useGuardedAction";
import { useVtesOffline, type DeckArchetype, type DeckKey } from "../../../offline/vtes";
import { ArchetypeChips } from "../ArchetypeChips";
import { DeckTables } from "../DeckTables";
import { buildDeckTables } from "../deckTablesModel";
import { useDeckCardFacts } from "../useDeckCardFacts";
import {
  importNotes,
  importedDeckName,
  matchDecklist,
  planDeckImport,
  type CardIndex,
  type DeckImportPlan,
} from "../import";
import { FORMAT_LABELS, localDay } from "../import/importLabels";
import { useCardLanguageChoice } from "../../stock/useCardLanguageChoice";
import { useLanguageOptions } from "../../stock/useLanguageOptions";
import { StockServeForm } from "../stockServe/StockServeForm";
import { importWithStockServe, needsFromImport } from "../stockServe/stockServeNeeds";
import { useStockServe } from "../stockServe/useStockServe";
import { ImportFooter } from "./ImportFooter";
import { ImportReportDetails } from "./ImportReportDetails";
import { importEffectText, previewLines, type ImportSelection } from "./importSheetModel";
import { t } from "../../../i18n/translate";

function PreviewTables({ lines: planned }: { lines: readonly DeckImportPlan["lines"][number][] }) {
  const lines = useMemo(() => previewLines({ lines: planned }), [planned]);
  const ids = useMemo(() => lines.map((line) => line.cardId), [lines]);
  const facts = useDeckCardFacts(ids);
  if (!facts) return <LoadingState groups={2} caption={t("decks.readingComposition")} />;
  return <DeckTables tables={buildDeckTables(lines, facts)} showProxies={false} />;
}

/**
 * Étape 2 de la feuille d'import (Lot 9, écran 3) : nom, archétype, langue des
 * proxies et notes, l'effet écrit, la composition en lecture seule et le
 * rapport replié. « Créer le deck » range le deck et ses lignes en une
 * transaction de la file (A4), puis ouvre le deckbuilder.
 *
 * Lot Import VDB : le formulaire de service propose, carte par carte, les
 * exemplaires libres de la collection avant de mettre le reste en proxy. Rien
 * n'est pris par défaut ; le plan se recalcule à « Créer le deck » sur la
 * collection à cet instant.
 */
export function ImportPreviewStep({
  selection,
  index,
  onBack,
  onCancel,
}: {
  selection: ImportSelection;
  index: CardIndex;
  onBack: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const { actions } = useVtesOffline();
  const action = useGuardedAction();
  const languages = useLanguageOptions();
  const { decklist, vdbDeckId, snapshot } = selection;
  const [importedOn] = useState(() => localDay(new Date()));
  const [name, setName] = useState(() => importedDeckName(decklist.header));
  const [archetype, setArchetype] = useState<DeckArchetype | null>(null);
  const [languageCode, setLanguageCode] = useCardLanguageChoice();
  const [notes, setNotes] = useState(() => importNotes(decklist.header, vdbDeckId !== null, importedOn) ?? "");
  const match = useMemo(() => matchDecklist(decklist.lines, index), [decklist, index]);

  const plan = useMemo(() => {
    const planned = planDeckImport(
      { header: decklist.header, unreadable: decklist.unreadable, match },
      { name, archetype, languageCode, vdbDeckId, importedOn },
    );
    return { ...planned, deck: { ...planned.deck, notes: notes.trim() || null } };
  }, [decklist, match, name, archetype, languageCode, vdbDeckId, importedOn, notes]);

  const needs = useMemo(
    () =>
      needsFromImport(plan.lines, (cardId) => {
        const card = index.byId.get(cardId);
        return card ? cardLabel(card) : undefined;
      }),
    [plan.lines, index],
  );
  const serve = useStockServe(needs, 0);
  const served = useMemo(() => (serve.plan ? importWithStockServe(serve.plan) : null), [serve.plan]);

  const create = async () => {
    const created: { key: DeckKey | null } = { key: null };
    const done = await action.run(async () => {
      const fresh = importWithStockServe(await serve.planNow());
      created.key = (await actions.importDeck({ deck: plan.deck, ...fresh })).key;
    });
    if (done && created.key) navigate({ name: "deck", key: created.key });
  };

  return (
    <div className="sheet-form deck-import" data-testid="deck-import-preview">
      <p className="hint" data-testid="deck-import-source">
        {FORMAT_LABELS[decklist.format]}
        {vdbDeckId && ` · ${t("decks.keptLinked", { id: vdbDeckId })}`}
        {snapshot && ` · ${t("decks.frozenSnapshot")}`}
        {" · "}
        <button type="button" className="btn-text" data-testid="deck-import-back" onClick={onBack}>
          {t("decks.changeList")}
        </button>
      </p>
      <div className="field">
        <label htmlFor={`${id}-name`}>{t("decks.deckName")}</label>
        <input
          id={`${id}-name`}
          className="underline-field"
          value={name}
          onChange={(event) => setName(event.target.value)}
          autoComplete="off"
          data-testid="deck-import-name"
        />
      </div>
      <ArchetypeChips legend={t("decks.archetypeOptional")} value={archetype} onChange={setArchetype} testIdPrefix="deck-import-archetype" />
      <LanguageChips legend={t("decks.proxyLanguage")} value={languageCode} onChange={setLanguageCode} options={languages} />
      <div className="field">
        <label htmlFor={`${id}-notes`}>{t("decks.notes")}</label>
        <textarea
          id={`${id}-notes`}
          className="underline-field"
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
          rows={4}
          data-testid="deck-import-notes"
        />
      </div>
      <p className="quote-block" data-testid="deck-import-effect">
        {importEffectText(plan, serve.plan?.summary)}
      </p>
      <StockServeForm needs={needs} state={serve} />
      <ImportReportDetails report={plan.report} format={decklist.format} />
      {plan.lines.length > 0 && <PreviewTables lines={served?.lines ?? plan.lines} />}
      {action.error && (
        <p className="error-text" role="alert" data-testid="deck-import-create-error">
          <RefusalMessage message={action.error} />
        </p>
      )}
      <ImportFooter
        label={t("decks.createDeck")}
        disabled={action.pending || plan.lines.length === 0}
        onClick={() => void create()}
        onCancel={onCancel}
        hint={t("decks.createdLocally")}
        testId="deck-import-create"
      />
    </div>
  );
}
