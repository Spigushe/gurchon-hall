/**
 * Le compteur d'une rangée, sans champ de saisie : « − », le nombre, « + ». C'est le
 * format des compteurs de « Remplacer des proxies » (D32).
 */
export function CountStepper({
  value,
  min = 0,
  max,
  onChange,
  label,
  decrementLabel,
  incrementLabel,
  disabled = false,
  testIds,
}: {
  value: number;
  min?: number;
  max: number;
  onChange: (next: number) => void;
  /** Nom accessible du groupe. */
  label: string;
  decrementLabel: string;
  incrementLabel: string;
  disabled?: boolean;
  testIds: { minus: string; plus: string; count: string };
}) {
  return (
    <div className="stepper stepper--row" role="group" aria-label={label}>
      <button
        type="button"
        className="stepper__btn"
        aria-label={decrementLabel}
        data-testid={testIds.minus}
        disabled={disabled || value <= min}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <span className="stepper__value" data-testid={testIds.count}>
        {value}
      </span>
      <button
        type="button"
        className="stepper__btn stepper__btn--accent"
        aria-label={incrementLabel}
        data-testid={testIds.plus}
        disabled={disabled || value >= max}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  );
}
