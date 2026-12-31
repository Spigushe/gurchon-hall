import { useId, useMemo, type Dispatch, type SetStateAction } from "react";
import { Stepper } from "../../components/Stepper";
import { quote } from "./describeOperation";
import {
  useLocalDecks,
  useLocalGames,
  useLocalTournaments,
  type DeckPolicy,
  type EventTier,
  type FinalDeckRule,
  type VtesOperation,
} from "../../offline/vtes";
import { fieldsOf, missesFinalRuleReset, type PlayDraft } from "./playCorrection";
import { t } from "../../i18n";

const POLICY_LABELS: Record<DeckPolicy, string> = { mono: t("sync.policyMono"), multi: t("sync.policyMulti") };
const TIER_LABELS: Record<EventTier, string> = {
  standard: t("sync.tierStandard"),
  national_championship: t("sync.tierNational"),
  grand_prix: t("sync.tierGrandPrix"),
  continental_championship: t("sync.tierContinental"),
};
const RULE_LABELS: Record<FinalDeckRule, string> = {
  best_performing: t("sync.ruleBest"),
  free_choice: t("sync.ruleFree"),
};

type TournamentRef = { tournament_id?: number | null; client_ref?: string | null };

/** Désignation du tournoi d'une partie : celle de l'opération, sinon (correction) celle de la partie visée. */
function tournamentRefOf(operation: VtesOperation): TournamentRef | null {
  if (operation.type === "game.create") return operation.data.tournament ?? null;
  if (operation.type === "game.update") return operation.data?.tournament ?? null;
  return null;
}

/**
 * Champs de correction d'une opération de la pratique de jeu (Lot 7) : un
 * formulaire par type, limité à ce que l'opération porte (`fieldsOf`). Le
 * brouillon est tenu par `CorrectionForm`, qui le transforme au moment de renvoyer.
 */
export function PlayCorrectionFields({
  operation,
  draft,
  setDraft,
  rejectionCode,
}: {
  operation: VtesOperation;
  draft: PlayDraft;
  setDraft: Dispatch<SetStateAction<PlayDraft>>;
  rejectionCode: string | undefined;
}) {
  const id = useId();
  const fields = fieldsOf(operation);
  const decks = useLocalDecks({ state: "all" });
  const tournaments = useLocalTournaments();
  const games = useLocalGames();
  const set = <K extends keyof PlayDraft>(key: K, value: PlayDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  // Decks admis en finale, pour guider le choix après un refus de deck.
  const admitted = useMemo(() => {
    if (rejectionCode !== "conflict" || !fields.meLine) return null;
    const ref = tournamentRefOf(operation);
    const game =
      operation.type === "game.update"
        ? games?.find((item) =>
            operation.game.game_id != null
              ? item.id === operation.game.game_id
              : item.clientRef === operation.game.client_ref,
          )
        : undefined;
    const tournament = tournaments?.find((item) =>
      ref
        ? ref.tournament_id != null
          ? item.id === ref.tournament_id
          : item.clientRef === ref.client_ref || item.aliases.includes(`ref:${ref.client_ref}`)
        : game
          ? item.key === game.tournamentKey
          : false,
    );
    if (!tournament?.admissibleFinalDecks) return null;
    return tournament.admissibleFinalDecks.map(
      (key) => decks?.find((deck) => deck.key === key)?.name ?? key,
    );
  }, [rejectionCode, fields.meLine, operation, games, tournaments, decks]);

  const numberField = (
    key: keyof PlayDraft & ("roundNumber" | "seat" | "victoryPoints" | "roundCount" | "tournamentPlayerCount" | "ranking"),
    label: string,
    step?: string,
  ) => (
    <div className="field">
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <input
        id={`${id}-${key}`}
        className="underline-field"
        type="number"
        inputMode="decimal"
        step={step}
        value={draft[key]}
        onChange={(event) => set(key, event.target.value)}
      />
    </div>
  );

  return (
    <>
      {fields.name && (
        <div className="field">
          <label htmlFor={`${id}-name`}>{t("sync.name")}</label>
          <input
            id={`${id}-name`}
            className="underline-field"
            value={draft.name}
            onChange={(event) => set("name", event.target.value)}
          />
        </div>
      )}
      {fields.city && (
        <div className="field">
          <label htmlFor={`${id}-city`}>{t("sync.city")}</label>
          <input
            id={`${id}-city`}
            className="underline-field"
            value={draft.city}
            onChange={(event) => set("city", event.target.value)}
          />
        </div>
      )}

      {fields.policy && (
        <div className="field">
          <label htmlFor={`${id}-policy`}>{t("sync.deckPolicy")}</label>
          <select
            id={`${id}-policy`}
            className="underline-field"
            value={draft.policy}
            onChange={(event) => set("policy", event.target.value as DeckPolicy)}
          >
            <option value="mono">{POLICY_LABELS.mono}</option>
            <option value="multi">{POLICY_LABELS.multi}</option>
          </select>
        </div>
      )}
      {fields.finalRule && !(fields.policy && draft.policy === "mono") && (
        <div className="field">
          <label htmlFor={`${id}-final-rule`}>{t("sync.finalDeck")}</label>
          <select
            id={`${id}-final-rule`}
            className="underline-field"
            value={draft.finalRule}
            onChange={(event) => set("finalRule", event.target.value as "" | FinalDeckRule)}
          >
            <option value="">{t("sync.ruleUnannounced")}</option>
            <option value="best_performing">{RULE_LABELS.best_performing}</option>
            <option value="free_choice">{RULE_LABELS.free_choice}</option>
          </select>
        </div>
      )}
      {fields.policy && draft.policy === "mono" && (
        <p className="hint" data-testid="correction-final-rule-reset">
          {missesFinalRuleReset(operation)
            ? t("sync.finalRuleResetAuto")
            : t("sync.finalRuleReset")}
        </p>
      )}
      {fields.tier && (
        <div className="field">
          <label htmlFor={`${id}-tier`}>{t("sync.tier")}</label>
          <select
            id={`${id}-tier`}
            className="underline-field"
            value={draft.tier}
            onChange={(event) => set("tier", event.target.value as EventTier)}
          >
            {(Object.keys(TIER_LABELS) as EventTier[]).map((tier) => (
              <option key={tier} value={tier}>
                {TIER_LABELS[tier]}
              </option>
            ))}
          </select>
        </div>
      )}
      {fields.roundCount && numberField("roundCount", t("sync.fieldRoundCount"))}
      {fields.tournamentPlayerCount && numberField("tournamentPlayerCount", t("sync.fieldPlayerCount"))}
      {fields.ranking && numberField("ranking", t("sync.fieldFinalRanking"))}

      {fields.roundNumber && numberField("roundNumber", t("sync.fieldRoundNumber"))}
      {fields.playerCount && (
        <Stepper
          label={t("sync.tablePlayers")}
          value={draft.playerCount}
          onChange={(next) => set("playerCount", next)}
          min={2}
          max={6}
        />
      )}
      {fields.meLine && (
        <>
          {numberField("seat", t("sync.mySeat"))}
          {numberField("victoryPoints", t("sync.myVictoryPoints"), "0.5")}
          <div className="field">
            <label htmlFor={`${id}-gw`}>{/* i18n-ignore: game term */}Game Win</label>
            <select
              id={`${id}-gw`}
              className="underline-field"
              value={draft.gameWin}
              onChange={(event) => set("gameWin", event.target.value as PlayDraft["gameWin"])}
            >
              <option value="">{t("sync.gameWinUnspecified")}</option>
              <option value="yes">{t("sync.yes")}</option>
              <option value="no">{t("sync.no")}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor={`${id}-deck`}>{t("sync.myDeck")}</label>
            <select
              id={`${id}-deck`}
              className="underline-field"
              value={draft.deckKey}
              onChange={(event) => set("deckKey", event.target.value)}
            >
              <option value="">{t("sync.none")}</option>
              {draft.deckKey === "keep" && <option value="keep">{t("sync.entryDeck")}</option>}
              {(decks ?? []).map((deck) => (
                <option key={deck.key} value={deck.key}>
                  {deck.name}
                  {deck.discriminator ? `#${deck.discriminator}` : ""}
                </option>
              ))}
            </select>
          </div>
          {admitted && (
            <p className="hint" data-testid="correction-admitted-decks">
              {admitted.length > 0
                ? t("sync.admittedDecks", { decks: admitted.map(quote).join(", ") })
                : t("sync.noAdmittedDeck")}
            </p>
          )}
        </>
      )}
    </>
  );
}
