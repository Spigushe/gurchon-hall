import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useApiClient } from "../../app/apiClientContext";
import { useGuardedAction } from "../../components/useGuardedAction";
import { logIn, type UserRead } from "./authApi";
import { PasswordInput } from "./PasswordInput";
import { useBrowserOnline } from "./useBrowserOnline";
import { t } from "../../i18n";

/**
 * Formulaire de connexion (`POST /connexion`), nécessairement en ligne : on ne
 * vérifie pas un mot de passe hors ligne (Lot 6, § « D — écrans »). Un seul
 * message pour un identifiant inconnu et un mauvais mot de passe (401) : le
 * serveur ne distingue pas les deux cas, ce formulaire ne réinvente pas la
 * distinction (P1).
 *
 * Un seul champ pour l'adresse ou le nom d'utilisateur, envoyé tel quel dans
 * `identifier` : c'est le serveur qui reconnaît la forme (« @ » ou non).
 */
export function LoginForm({
  onSuccess,
  prefillIdentifier,
  submitLabel = t("auth.signIn"),
  beforeSubmit,
}: {
  onSuccess: (user: UserRead) => void | Promise<void>;
  prefillIdentifier?: string;
  submitLabel?: string;
  /** Extra field, after the password and above the button. */
  beforeSubmit?: ReactNode;
}) {
  const client = useApiClient();
  const online = useBrowserOnline();
  const action = useGuardedAction();
  const formId = useId();
  const [identifier, setIdentifier] = useState(prefillIdentifier ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!online) {
      setError(t("auth.loginOffline"));
      return;
    }
    await action.run(async () => {
      const result = await logIn(client, { identifier: identifier.trim(), password });
      if (result.kind === "ok") {
        await onSuccess(result.user);
        return;
      }
      if (result.kind === "network") {
        setError(t("auth.serverUnreachable"));
        return;
      }
      const retry =
        result.retryAfterMs !== undefined
          ? ` ${t("auth.retryAfter", { seconds: Math.ceil(result.retryAfterMs / 1000) })}`
          : "";
      setError(`${result.message}${retry}`);
    });
  };

  const onFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit();
  };

  return (
    <form
      onSubmit={onFormSubmit}
      noValidate
      className="sheet-form"
      data-testid="login-form"
      aria-label={t("auth.loginForm")}
    >
      <div className="field">
        <label htmlFor={`${formId}-identifier`}>{t("auth.identifier")}</label>
        <input
          id={`${formId}-identifier`}
          className="underline-field"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          data-testid="login-email"
        />
      </div>
      <div className="field">
        <label htmlFor={`${formId}-password`}>{t("auth.password")}</label>
        <PasswordInput
          id={`${formId}-password`}
          autoComplete="current-password"
          value={password}
          onChange={setPassword}
          data-testid="login-password"
        />
      </div>

      {beforeSubmit}

      {!online && (
        <p className="hint" data-testid="login-offline-hint">
          {t("auth.loginOfflineHint")}
        </p>
      )}
      {error && (
        <p className="error-text" role="alert" data-testid="login-error">
          {error}
        </p>
      )}

      <button
        type="submit"
        className="btn btn-primary"
        disabled={action.pending || !online || identifier.trim() === "" || password === ""}
        data-testid="login-submit"
      >
        {action.pending ? t("auth.loggingIn") : submitLabel}
      </button>
    </form>
  );
}
