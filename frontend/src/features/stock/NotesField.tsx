import { useId, useState } from "react";

/**
 * Notes d'une entrée de la Collection, repliées derrière un bouton (recette du
 * Lot 14, 2026-12-08) : un champ vide ne prend pas de place dans la feuille. Une
 * note déjà écrite s'affiche d'emblée, pour ne rien cacher de ce qui est saisi.
 * `owner` nomme le rangement de la note quand le bloc ne le dit pas (le total de
 * la ligne, en vue « Tout », porte la note de « Non rangé »).
 */
export function NotesField({
  value,
  onChange,
  owner,
}: {
  value: string;
  onChange: (next: string) => void;
  owner?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(value.trim() !== "");
  const of = owner ? ` de « ${owner} »` : "";
  const label = open ? "Masquer la note" : value.trim() !== "" ? `Afficher la note${of}` : owner ? `Ajouter une note à « ${owner} »` : "Ajouter une note";
  return (
    <div className="notes-field">
      <button
        type="button"
        className="btn-text notes-field__toggle"
        aria-expanded={open}
        aria-controls={id}
        data-testid="stock-notes-toggle"
        onClick={() => setOpen((current) => !current)}
      >
        {label}
      </button>
      {open && (
        <div className="field" id={id}>
          <label htmlFor={`${id}-notes`}>{`Notes${of}`}</label>
          <textarea
            id={`${id}-notes`}
            className="underline-field"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            autoComplete="off"
          />
        </div>
      )}
    </div>
  );
}
