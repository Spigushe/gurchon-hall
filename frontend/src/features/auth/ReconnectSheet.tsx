import { useRef } from "react";
import { BackRow, Sheet, SheetHeader } from "../../components/Sheet";
import { useIsDesktop } from "../../components/useIsDesktop";
import { useAuthActions } from "./context";
import { LoginForm } from "./LoginForm";
import { t } from "../../i18n";

/**
 * Reconnexion depuis le bandeau (file non vide, § « D — écrans ») : un panneau
 * qu'on peut fermer sans se reconnecter, l'application restant utilisable hors
 * ligne pendant ce temps (P3 : pas un écran bloquant). Différent du mur plein
 * écran (`AuthScreen`, mode `"locked"`), réservé au cas où la file est vide.
 */
export function ReconnectSheet({ onClose }: { onClose: () => void }) {
  const { reconnect } = useAuthActions();
  const isDesktop = useIsDesktop();
  const titleId = "reconnect-sheet-title";
  const titleRef = useRef<HTMLHeadingElement>(null);

  return (
    <Sheet titleId={titleId} titleRef={titleRef} onClose={onClose} variant="pushed" data-testid="reconnect-sheet">
      {isDesktop ? (
        <SheetHeader title={t("auth.reconnectTitle")} titleId={titleId} titleRef={titleRef} onClose={onClose} />
      ) : (
        <BackRow label={t("auth.close")} onClick={onClose} />
      )}
      <p className="page-meta">
        {t("auth.reconnectExplain")}
      </p>
      <LoginForm
        submitLabel={t("auth.signInAgain")}
        onSuccess={async (user) => {
          await reconnect(user);
          onClose();
        }}
      />
    </Sheet>
  );
}
