import { useId, type ReactNode } from "react";
import { CaretDownIcon, CaretRightIcon } from "@phosphor-icons/react";
import {
  positionAxis,
  type GameFact,
  type PositionAxis,
  type PositionGrouping,
} from "./bilanModel";
import type { PositionState } from "./bilanView";
import { t } from "../../i18n/translate";

const NEAR_LABELS: Record<PositionState["near"], string> = {
  prey: t("analysis.myPrey"),
  predator: t("analysis.myPredator"),
};
const FAR_LABELS: Record<PositionState["far"], string> = {
  grandPrey: t("analysis.grandPreyTitle"),
  grandPredator: t("analysis.grandPredatorTitle"),
};
const GROUPING_LABELS: Record<PositionGrouping, string> = {
  archetype: t("analysis.groupArchetype"),
  clan: t("analysis.groupClan"),
};

// --- Choix de l'axe ------------------------------------------------------------

/** Un axe à la fois, en capsules : elles passent à la ligne, sans défilement de côté. */
export function AxisChips<T extends string>({
  options,
  labels,
  value,
  onChange,
  testId,
}: {
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  testId: string;
}) {
  const name = useId();
  return (
    <fieldset className="bilan-axis-chips" aria-label={t("analysis.axisAria")} data-testid={testId}>
      {options.map((option) => (
        <label key={option} className="chip">
          <input
            type="radio"
            name={name}
            checked={value === option}
            onChange={() => onChange(option)}
            data-testid={`bilan-axis-tab-${option}`}
          />
          {labels[option]}
        </label>
      ))}
    </fieldset>
  );
}

// --- Axe Position (P7, P8) -----------------------------------------------------

function Segmented<T extends string>({
  legend,
  options,
  labels,
  value,
  onChange,
  testId,
}: {
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  testId: string;
}) {
  const name = useId();
  return (
    <fieldset className="seg" aria-label={legend} data-testid={testId}>
      {options.map((option) => (
        <label key={option} className="seg__option">
          <input
            type="radio"
            name={name}
            checked={value === option}
            onChange={() => onChange(option)}
            data-testid={`${testId}-${option}`}
          />
          {labels[option]}
        </label>
      ))}
    </fieldset>
  );
}

function UnderlineTabs<T extends string>({
  legend,
  options,
  labels,
  value,
  onChange,
  testId,
  className = "",
}: {
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T;
  onChange: (value: T) => void;
  testId: string;
  className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={`tabs tabs--fieldset ${className}`} aria-label={legend} data-testid={testId}>
      {options.map((option) => (
        <label key={option} className="tab-option">
          <input
            type="radio"
            name={name}
            checked={value === option}
            onChange={() => onChange(option)}
            data-testid={`${testId}-${option}`}
          />
          <span className="tab-option__label">{labels[option]}</span>
        </label>
      ))}
    </fieldset>
  );
}

const NEAR_OPTIONS = ["prey", "predator"] as const;
const FAR_OPTIONS = ["grandPrey", "grandPredator"] as const;
const GROUPING_OPTIONS = ["archetype", "clan"] as const;

/** Sélecteurs de l'axe Position : « Ma proie | Mon prédateur », puis « Regrouper par Archétype | Clan ». */
export function PositionControls({
  state,
  onChange,
}: {
  state: PositionState;
  onChange: (state: PositionState) => void;
}) {
  return (
    <div className="bilan-position__controls">
      <Segmented
        legend={t("analysis.position")}
        options={NEAR_OPTIONS}
        labels={NEAR_LABELS}
        value={state.near}
        onChange={(near) => onChange({ ...state, near })}
        testId="bilan-position"
      />
      <div className="bilan-position__grouping">
        <span className="bilan-position__grouping-label">{t("analysis.groupBy")}</span>
        <UnderlineTabs
          legend={t("analysis.groupBy")}
          options={GROUPING_OPTIONS}
          labels={GROUPING_LABELS}
          value={state.grouping}
          onChange={(grouping) => onChange({ ...state, grouping })}
          testId="bilan-grouping"
        />
      </div>
    </div>
  );
}

const unseatedNote = (count: number) => t("analysis.unseated", { count });

const withoutGrandNote = (count: number) => t("analysis.withoutGrand", { count });

/**
 * Corps de l'axe Position : groupes de la position proche, note des parties
 * sans siège, puis « Plus loin à la table », replié par défaut et atténué
 * (P8). `renderGroups` dessine les groupes en cartes.
 */
export function PositionBody({
  facts,
  state,
  onChange,
  renderGroups,
}: {
  facts: readonly GameFact[];
  state: PositionState;
  onChange: (state: PositionState) => void;
  renderGroups: (axis: PositionAxis, far: boolean) => ReactNode;
}) {
  const near = positionAxis(facts, state.near, state.grouping);
  const far = positionAxis(facts, state.far, state.grouping);
  const noSeat = near.unseated === facts.length;
  return (
    <div className="bilan-position" data-testid="bilan-axis-position">
      {noSeat ? (
        <p className="empty-state__body" data-testid="bilan-position-no-seat">
          {t("analysis.noSeat")}
        </p>
      ) : (
        renderGroups(near, false)
      )}
      {near.unseated > 0 && (
        <p className="bilan-note" data-testid="bilan-position-unseated">
          {unseatedNote(near.unseated)}
        </p>
      )}
      <div className="bilan-far">
        <button
          type="button"
          className="bilan-far__toggle"
          aria-expanded={state.farOpen}
          onClick={() => onChange({ ...state, farOpen: !state.farOpen })}
          data-testid="bilan-far-toggle"
        >
          {state.farOpen ? <CaretDownIcon size={16} /> : <CaretRightIcon size={16} />}
          <span>{t("analysis.furtherAway")}</span>
          <span className="bilan-far__hint">{t("analysis.furtherHint")}</span>
        </button>
        {state.farOpen && (
          <div className="bilan-far__body" data-testid="bilan-far">
            <UnderlineTabs
              legend={t("analysis.farPosition")}
              options={FAR_OPTIONS}
              labels={FAR_LABELS}
              value={state.far}
              onChange={(value) => onChange({ ...state, far: value })}
              testId="bilan-far-position"
              className="tabs--quiet"
            />
            {far.groups.length === 0 ? (
              <p className="bilan-note" data-testid="bilan-far-empty">
                {t("analysis.noFarGame")}
              </p>
            ) : (
              renderGroups(far, true)
            )}
            {far.withoutPosition > 0 && (
              <p className="bilan-note" data-testid="bilan-far-without">
                {withoutGrandNote(far.withoutPosition)}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
