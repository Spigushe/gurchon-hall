import { useId, useState, type FormEvent, type ReactNode } from "react";
import { useApiClient } from "../../app/apiClientContext";
import { useGuardedAction } from "../../components/useGuardedAction";
import { signUp, type UserRead } from "./authApi";
import { PasswordInput } from "./PasswordInput";
import { PasswordRulesList } from "./PasswordRulesList";
import { passwordAcceptable } from "./passwordRules";
import { useBrowserOnline } from "./useBrowserOnline";
import { t } from "../../i18n";
import { readChosenLocale } from "../../i18n/storage";

/**
 * Formulaire d'inscription (`POST /inscription`) : adresse, nom d'utilisateur,
 * mot de passe. Inscription ouverte, sans invitation (P2) ; le serveur pose le
 * rôle `user` et ouvre la session dans la même réponse.
 *
 * Les règles du mot de passe se cochent au fil de la saisie et retiennent
 * « Créer un compte » tant qu'une manque, comme au changement de mot de passe
 * (`passwordRules.ts`, dont un test relit le motif du contrat pour que les deux
 * ne divergent pas). Le serveur reste juge : un 422 s'affiche tel quel.
 */
export function SignUpForm({
  onSuccess,
  beforeSubmit,
}: {
  onSuccess: (user: UserRead) => void | Promise<void>;
  /** Extra field, after the password and above the button. */
  beforeSubmit?: ReactNode;
}) {
  const client = useApiClient();
  const online = useBrowserOnline();
  const action = useGuardedAction();
  const formId = useId();
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setError(null);
    if (!online) {
      setError(t("auth.signUpOffline"));
      return;
    }
    await action.run(async () => {
      // The device language goes along only if one was stored; else the account has none.
      const locale = readChosenLocale();
      const result = await signUp(client, {
        email: email.trim(),
        username: username.trim(),
        password,
        ...(locale ? { locale } : {}),
      });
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
      data-testid="signup-form"
      aria-label={t("auth.signUpForm")}
    >
      <div className="field">
        <label htmlFor={`${formId}-email`}>{t("auth.email")}</label>
        <input
          id={`${formId}-email`}
          className="underline-field"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          data-testid="signup-email"
        />
      </div>
      <div className="field">
        <label htmlFor={`${formId}-username`}>{t("auth.username")}</label>
        <input
          id={`${formId}-username`}
          className="underline-field"
          type="text"
          autoComplete="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          data-testid="signup-username"
        />
        <p className="hint">{t("auth.usernameRules")}</p>
      </div>
      <div className="field">
        <label htmlFor={`${formId}-password`}>{t("auth.password")}</label>
        <PasswordInput
          id={`${formId}-password`}
          autoComplete="new-password"
          value={password}
          describedBy={`${formId}-password-rules`}
          onChange={setPassword}
          data-testid="signup-password"
        />
        <PasswordRulesList id={`${formId}-password-rules`} value={password} data-testid="signup-password-rules" />
      </div>

      {beforeSubmit}

      {!online && (
        <p className="hint" data-testid="signup-offline-hint">
          {t("auth.signUpOfflineHint")}
        </p>
      )}
      {error && (
        <p className="error-text" role="alert" data-testid="signup-error">
          {error}
        </p>
      )}

      <button
        type="submit"
        className="btn btn-primary"
        disabled={
          action.pending || !online || email.trim() === "" || username.trim() === "" || !passwordAcceptable(password)
        }
        data-testid="signup-submit"
      >
        {action.pending ? t("auth.creatingAccount") : t("auth.createAccount")}
      </button>
    </form>
  );
}
