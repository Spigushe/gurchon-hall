import { getOpenEditors } from "../../components/openEditors";
import { switchLocale } from "../../i18n/load";
import { isLocale } from "../../i18n/locales";
import { storeLocale } from "../../i18n/storage";
import { currentLocale } from "../../i18n/translate";
import type { Outbox } from "../../offline/core/outbox";
import type { components } from "../../api-client/schema.d.ts";
import type { ApiClient, VtesOperation } from "../../offline/vtes";

/**
 * Account to device: the language stored on the account wins over the device's,
 * unless a choice made here has not reached the server yet.
 */

type UserRead = components["schemas"]["UserRead"];
type Queue = Pick<Outbox<VtesOperation>, "list" | "settleEpoch">;

/** An `account.set_locale` still to be sent, or being sent. */
export async function hasPendingLocaleChoice(outbox: Queue): Promise<boolean> {
  const entries = await outbox.list();
  return entries.some((entry) => entry.type === "account.set_locale" && entry.state !== "rejected");
}

/**
 * Applies a language received from the server. `canReload` is false when a form
 * or a dirty entry could be lost: the language is then kept for the next start.
 * `true` when the page is reloading.
 */
export async function applyAccountLocale(
  outbox: Queue,
  locale: unknown,
  { canReload, reload }: { canReload: boolean; reload: () => void },
): Promise<boolean> {
  // A null locale (never chosen) changes nothing.
  if (!isLocale(locale) || (await hasPendingLocaleChoice(outbox))) return false;
  if (!canReload) {
    storeLocale(locale);
    return false;
  }
  // No loop: after the reload the displayed language is this one. A device that
  // refuses storage does not reload at all.
  const differs = locale !== currentLocale();
  return switchLocale(locale, reload) && differs;
}

const INPUT_EVENTS = ["pointerdown", "keydown", "input", "paste"] as const;

/**
 * At start-up, reads `GET /moi` in the background, keeps the account copy (default
 * card language included) up to date through `keep`, and applies its language. It
 * reloads only if the user has not touched anything yet and no entry is open.
 * Returns the cleanup.
 */
export function applyAccountLocaleAtStartup(client: ApiClient, outbox: Queue, reload: () => void, keep: (account: UserRead) => Promise<void>): () => void {
  let cancelled = false;
  let touched = false;
  const touch = () => {
    touched = true;
  };
  for (const event of INPUT_EVENTS) window.addEventListener(event, touch, true);
  const cleanup = () => {
    cancelled = true;
    for (const event of INPUT_EVENTS) window.removeEventListener(event, touch, true);
  };

  const run = async () => {
    // A choice still queued wins: do not even ask.
    if (await hasPendingLocaleChoice(outbox)) return;
    const epoch = outbox.settleEpoch;
    const { data } = await client.GET("/moi");
    // Verdicts fell during the read: the answer may predate the choice they carry.
    if (cancelled || !data || outbox.settleEpoch !== epoch) return;
    await keep(data);
    await applyAccountLocale(outbox, data.locale, { canReload: !touched && getOpenEditors() === 0, reload });
  };
  // Offline, or the local base cannot be read: the device keeps its language.
  run().catch((error) => console.debug("[i18n] cannot read the account language", error));
  return cleanup;
}
