import { Fragment } from "react";
import { refusalLines, type RefusalSegment } from "../offline/vtes";
import "./refusalMessage.css";

/**
 * Le message d'un refus, du client ou du serveur (v2.5.1, D25, C50) : un motif par
 * ligne, les quantités de championnat en gras. Rendu en `<span>` pour tenir dans le
 * paragraphe ou l'élément de liste qui porte déjà le `data-testid` et le rôle ; un
 * message d'un seul motif se lit comme un texte simple. Le découpage est celui de
 * `refusalLines`, jamais refait ici.
 */

const segment = ({ text, strong }: RefusalSegment, index: number) =>
  strong ? <strong key={index}>{text}</strong> : <Fragment key={index}>{text}</Fragment>;

export function RefusalMessage({ message }: { message: string }) {
  return refusalLines(message).map((line, index) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span className="refusal__line" data-testid="refusal-line">
        {line.map(segment)}
      </span>
    </Fragment>
  ));
}
