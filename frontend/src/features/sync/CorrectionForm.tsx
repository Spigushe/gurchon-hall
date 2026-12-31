import { useId, useRef, useState, type FormEvent } from "react";
import { Kbd } from "../../components/Kbd";
import { Sheet, SheetHeader } from "../../components/Sheet";
import { Stepper } from "../../components/Stepper";
import { Switch } from "../../components/Switch";
import { useGuardedAction } from "../../components/useGuardedAction";
import { useIsDesktop } from "../../components/useIsDesktop";
import { REJECTION_LABELS } from "../../labels";
import type { OutboxEntry } from "../../offline/core";
import { useLocalInventories, useVtesOffline, type VtesOperation } from "../../offline/vtes";
import { InlineEditorHold } from "../games/InlineEditorHold";
import { collectionCorrection, type CorrectionResult } from "./collectionCorrection";
import { InventoryCorrectionFields } from "./InventoryCorrectionFields";
import { inventoryFields, isInventoryTargeted, KEEP, type InventoryPick } from "./inventoryCorrection";
import { applyDraft, initialDraft, isPlayCorrectable, type PlayDraft } from "./playCorrection";
import { PlayCorrectionFields } from "./PlayCorrectionFields";
import { useOperationDescriber } from "./useOperationLabels";
import { t } from "../../i18n";
import { translateRejection } from "../../i18n/refusal";

type Entry = OutboxEntry<VtesOperation>;

/** Nom d'un deck (`deck.create`, `deck.update` qui le renomme) ou d'un rangement (`inventory.create`, Lot 14). */
function NameField({
  operation,
  id,
  value,
  onChange,
}: {
  operation: VtesOperation;
  id: string;
  value: string;
  onChange: (name: string) => void;
}) {
  const inventory = operation.type === "inventory.create";
  const deck = operation.type === "deck.create" || (operation.type === "deck.update" && operation.data.name !== undefined);
  if (!inventory && !deck) return null;
  return (
    <div className="field">
      <label htmlFor={id}>{inventory ? t("sync.storageName") : t("sync.deckName")}</label>
      <input id={id} className="underline-field" value={value} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

/** Reason of the rejection, followed by the server's message when it gives one. */
function rejectionText({ rejection }: Entry): string {
  const reason = rejection ? REJECTION_LABELS[rejection.code] : t("sync.rejectedOperation");
  const message = rejection ? translateRejection(rejection) : "";
  return message ? t("sync.reasonWithMessage", { reason, message }) : reason;
}

function playCorrection(operation: VtesOperation, draft: PlayDraft): CorrectionResult {
  const result = applyDraft(operation, draft);
  return "error" in result ? result : { transform: () => result.operation };
}

/**
 * Corrige une opération refusée puis la renvoie : la couche offline en crée une
 * **nouvelle**, sous une nouvelle clé d'idempotence, à la même place dans la
 * file (`outbox.reissue`). L'ancienne opération n'est jamais modifiée.
 *
 * Deux présentations d'une même logique de champ et de soumission, choisies
 * par `useIsDesktop()` (Lot 5bis, étape 12, `docs/lots/05bis-design-bureau/handoff/DESKTOP.md`
 * « d06 »), sur le même principe que `AddDeckCardForm` (étape 11) :
 * - mobile (< 1024px, inchangé depuis le Lot 5) : feuille plein écran
 *   (`Sheet`), pied « Renvoyer la correction » + « Annuler » (referme la
 *   correction inline sans rien envoyer) ;
 * - bureau (≥ 1024px) : rendu nu dans la carte de droite de l'écran
 *   Synchronisation (`SyncPage`), sans `Sheet` ni bouton « Annuler » — changer
 *   de ligne sélectionnée dans la liste Refusées tient lieu d'annulation, et
 *   `⌘↵`/`Ctrl↵` (raccourci local à `SyncPage`) soumet ce formulaire en le
 *   retrouvant par son `data-testid`, plutôt que par un `onPrimaryAction` de
 *   `Sheet` qui n'existe pas ici.
 *
 * Le `<form data-testid="correction-form">` garde le même testid dans les deux
 * cas. Le bloc d'en-tête (description + motif du refus) n'a volontairement
 * aucun `data-testid` : c'est déjà celui de la ligne qui l'a ouvert (mobile,
 * `RejectedItem`) ou du résumé manuel du panneau (bureau,
 * `RejectedDetailPanel`) qui les porte, pour ne pas dupliquer un même testid
 * sur deux éléments visibles à la fois côté bureau.
 */
export function CorrectionForm({ entry, onDone }: { entry: Entry; onDone: () => void }) {
  const { outbox } = useVtesOffline();
  const action = useGuardedAction();
  const operation = entry.operation;
  const isDesktop = useIsDesktop();
  const formId = useId();
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const describe = useOperationDescriber([entry]);

  const [quantity, setQuantity] = useState(() => {
    if (operation.type === "stock.upsert") return operation.data.quantity_owned ?? 0;
    if (operation.type === "deck_card.upsert") return operation.data.quantity;
    if (operation.type === "bundle.deposit") return operation.data.count ?? 1;
    if (operation.type === "stock.transfer") return operation.data.quantity;
    return 0;
  });
  const [proxyQuantity, setProxyQuantity] = useState(() =>
    operation.type === "deck_card.upsert" ? (operation.data.proxy_quantity ?? 0) : 0,
  );
  const [proxyAllowed, setProxyAllowed] = useState(() => {
    if (operation.type === "deck.create") return operation.data.proxy_allowed ?? false;
    if (operation.type === "deck.update") return operation.data.proxy_allowed ?? false;
    return false;
  });
  const inventories = useLocalInventories();
  // Rangement visé (Lot 14) : garder celui de la saisie, ou en choisir un qui existe ; un transfert en a deux.
  const [origin, setOrigin] = useState<InventoryPick>(KEEP);
  const [destination, setDestination] = useState<InventoryPick>(KEEP);
  const [name, setName] = useState(() => {
    if (operation.type === "deck.create" || operation.type === "inventory.create") return operation.data.name;
    if (operation.type === "deck.update") return operation.data.name ?? "";
    return "";
  });
  const [invalid, setInvalid] = useState<string | null>(null);
  // Le panneau bureau est toujours affiché : il ne compte comme saisie qu'une fois touché.
  const [touched, setTouched] = useState(false);
  const touch = () => setTouched(true);
  // Pratique de jeu (Lot 7) : un brouillon par opération, champs limités à ce qu'elle porte.
  const playCorrectable = isPlayCorrectable(operation);
  const [playDraft, setPlayDraft] = useState<PlayDraft>(() => initialDraft(operation));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const result = collectionCorrection(operation, {
      quantity,
      proxyQuantity,
      proxyAllowed,
      name,
      ...inventoryFields(operation, origin, destination),
    }) ??
      (playCorrectable ? playCorrection(operation, playDraft) : null);
    if (result === null) return;
    if ("error" in result) return setInvalid(result.error);
    setInvalid(null);
    const done = await action.run(() => outbox.reissue(entry.operationId, result.transform));
    if (done) onDone();
  };

  const header = (
    <div className="accent-block">
      <p className="accent-block__detail">{describe(operation)}</p>
      <p className="accent-block__detail">
        {rejectionText(entry)}
      </p>
    </div>
  );

  const form = (
    <form onSubmit={submit} onChange={touch} onClick={touch} noValidate data-testid="correction-form" aria-label={t("sync.correctionForm")}>
      {(operation.type === "stock.upsert" ||
          operation.type === "deck_card.upsert" ||
          operation.type === "bundle.deposit") && (
          <Stepper
            label={
              operation.type === "stock.upsert"
                ? t("sync.ownedCopies")
                : operation.type === "bundle.deposit"
                  ? t("sync.productCount")
                  : t("sync.quantity")
            }
            value={quantity}
            onChange={setQuantity}
            min={operation.type === "stock.upsert" ? 0 : 1}
          />
        )}
        {operation.type === "deck_card.upsert" && (
          <Stepper label={t("sync.ofWhichProxies")} value={proxyQuantity} onChange={setProxyQuantity} min={0} max={quantity} />
        )}
        {(operation.type === "deck.create" ||
          (operation.type === "deck.update" && operation.data.proxy_allowed !== undefined)) && (
          <Switch
            id={`${formId}-proxy-allowed`}
            checked={proxyAllowed}
            onChange={setProxyAllowed}
            label={t("sync.proxiesAllowed")}
          />
        )}
        <NameField operation={operation} id={`${formId}-name`} value={name} onChange={setName} />
        {isInventoryTargeted(operation) && inventories && (
          <InventoryCorrectionFields
            operation={operation}
            inventories={inventories}
            origin={origin}
            destination={destination}
            onOrigin={setOrigin}
            onDestination={setDestination}
          />
        )}

        {playCorrectable && (
          <PlayCorrectionFields
            operation={operation}
            draft={playDraft}
            setDraft={setPlayDraft}
            rejectionCode={entry.rejection?.code}
          />
        )}

        {invalid && (
          <p className="error-text" role="alert">
            {invalid}
          </p>
        )}
        {action.error && (
          <p className="error-text" role="alert">
            {action.error}
          </p>
        )}

        {isDesktop ? (
          <button
            type="submit"
            className="btn btn-primary"
            disabled={action.pending}
            data-testid="correction-submit"
            aria-keyshortcuts="Meta+Enter Control+Enter"
          >
            {t("sync.resend")}
            <span className="sheet__primary-kbd">
              <Kbd>⌘↵</Kbd>
            </span>
          </button>
        ) : (
          <>
            <button type="submit" className="pill pill--floating" disabled={action.pending} data-testid="correction-submit">
              {t("sync.resend")}
            </button>
            <button type="button" className="btn-text" onClick={onDone} disabled={action.pending}>
              {t("sync.cancel")}
            </button>
          </>
        )}
    </form>
  );

  if (isDesktop) {
    return (
      <div className="sync-correction" data-testid="sync-correction">
        {touched && <InlineEditorHold />}
        {header}
        {form}
      </div>
    );
  }

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onDone} data-testid="correction-form-sheet">
      <SheetHeader
        kicker={t("sync.rejectedKicker")}
        title={t("sync.correct")}
        titleId={titleId}
        titleRef={titleRef}
        onClose={onDone}
      />
      {header}
      {form}
    </Sheet>
  );
}
