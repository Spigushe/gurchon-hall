import { useId } from "react";
import { t } from "../i18n";

/**
 * Bouton − / champ numérique étiqueté / bouton + (handoff Nocturne).
 *
 * `label` est l'intitulé accessible du champ (« Exemplaires possédés »,
 * « Quantité dans le deck »…) : c'est lui qui porte l'étiquette, les boutons
 * ont leurs propres `aria-label` explicites (« Retirer un exemplaire de … »).
 * `labelDetail` complète l'intitulé pour les lecteurs d'écran seulement, quand
 * l'objet compté est déjà affiché juste au-dessus (une ligne de prêt, Lot 14b).
 */
export function Stepper({
  value,
  onChange,
  label,
  labelDetail,
  decrementLabel,
  incrementLabel,
  min,
  max,
  step = 1,
  disabled = false,
  variant = "form",
}: {
  value: number;
  onChange: (next: number) => void;
  label: string;
  labelDetail?: string;
  decrementLabel?: string;
  incrementLabel?: string;
  min?: number;
  max?: number;
  /** Pas des boutons − / + (1 par défaut ; 0,5 pour des VP). */
  step?: number;
  disabled?: boolean;
  variant?: "form" | "row";
}) {
  const inputId = useId();
  const spoken = labelDetail ? t("stock.stepperSpoken", { label, detail: labelDetail }) : label;
  const atMin = min !== undefined && value <= min;
  const atMax = max !== undefined && value >= max;

  const commit = (raw: string) => {
    if (raw.trim() === "") return;
    const next = Number(raw);
    if (Number.isNaN(next)) return;
    onChange(next);
  };

  return (
    <div className={`stepper-field`}>
      {/* En rangée, la carte est déjà nommée à côté : l'intitulé ne se lit qu'au lecteur d'écran (D36). */}
      <span className={variant === "row" ? "stepper-field__label sr-only" : "stepper-field__label"} id={`${inputId}-label`}>
        {label}
      </span>
      <div className={`stepper stepper--${variant}`}>
        <button
          type="button"
          className="stepper__btn"
          aria-label={decrementLabel ?? t("stock.stepperRemove", { label: spoken })}
          disabled={disabled || atMin}
          onClick={() => onChange(value - step)}
        >
          −
        </button>
        <input
          id={inputId}
          type="number"
          className="stepper__value"
          aria-labelledby={labelDetail ? undefined : `${inputId}-label`}
          aria-label={labelDetail ? spoken : undefined}
          value={value}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          onChange={(event) => commit(event.target.value)}
        />
        <button
          type="button"
          className="stepper__btn stepper__btn--accent"
          aria-label={incrementLabel ?? t("stock.stepperAdd", { label: spoken })}
          disabled={disabled || atMax}
          onClick={() => onChange(value + step)}
        >
          +
        </button>
      </div>
    </div>
  );
}
