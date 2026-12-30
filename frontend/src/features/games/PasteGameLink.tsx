import { useState, type FormEvent } from "react";
import { ClipboardTextIcon } from "@phosphor-icons/react";
import { gameLinkQueryOf } from "./gameLink";
import { receiveGameLink } from "./gameLinkStore";

const NOT_A_LINK = "Ce texte n'est pas un lien de partie.";

/**
 * « Coller un lien » (Lot 20, P1) : la voie de secours quand la plateforme
 * n'ouvre pas l'application, avec un champ si le presse-papiers est refusé.
 */
export function PasteGameLink() {
  const [fieldOpen, setFieldOpen] = useState(false);
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const accept = (value: string): boolean => {
    const query = gameLinkQueryOf(value);
    if (query === null) return false;
    setFieldOpen(false);
    setText("");
    setMessage(null);
    receiveGameLink(query);
    return true;
  };

  const paste = async () => {
    try {
      const value = await navigator.clipboard.readText();
      if (accept(value)) return;
      setMessage(NOT_A_LINK);
    } catch {
      setMessage(null);
    }
    setFieldOpen(true);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!accept(text)) setMessage(NOT_A_LINK);
  };

  return (
    <div className="games-paste">
      <button type="button" className="btn-text" data-testid="games-paste-link" onClick={() => void paste()}>
        <ClipboardTextIcon size={16} />
        Coller un lien
      </button>
      {fieldOpen && (
        <form className="games-paste__form" onSubmit={submit}>
          <input
            type="text"
            className="underline-field"
            aria-label="Lien de la partie"
            placeholder="Collez ici le lien du jeu"
            value={text}
            onChange={(event) => setText(event.target.value)}
            autoFocus
            data-testid="games-paste-input"
          />
          <button type="submit" className="btn btn-secondary" data-testid="games-paste-open">
            Ouvrir
          </button>
        </form>
      )}
      {message && (
        <p className="error-text" role="alert" data-testid="games-paste-error">
          {message}
        </p>
      )}
    </div>
  );
}
