import { API_BASE_URL } from "../../api-client/client";
import { t } from "../../i18n";
import { toBase64, type ApiClient, type StudyDraft } from "../../offline/vtes";
import { attempt, failureOf, type ApiOutcome } from "../auth/accountApi";
import { deviceInfo } from "../scan/deviceInfo";
import type { StudyBench, StudyLabel, StudyPhoto, StudySource } from "./studyModel";

/** The `/etude` routes of the study screen (Lot 22), online only. Each throws the message to show. */

const PAGE_SIZE = 20;

export interface PhotoPage {
  items: StudyPhoto[];
  total: number;
}

type Answer<T> = { data?: T; error?: unknown; response: Response };

async function ask<T>(request: () => Promise<Answer<T>>): Promise<T> {
  const outcome = await attempt<T>(async () => {
    const { data, error, response } = await request();
    return response.ok ? { kind: "ok", value: data as T } : failureOf(response, error);
  });
  if (outcome.kind === "ok") return outcome.value;
  throw new Error(messageOf(outcome));
}

function messageOf(outcome: Exclude<ApiOutcome<never>, { kind: "ok" }>): string {
  if (outcome.kind === "network") return t("auth.serverUnreachable");
  return outcome.kind === "unauthenticated" ? t("auth.sessionExpiredRetry") : outcome.message;
}

export const listPhotos = (client: ApiClient, source: StudySource | null, offset: number): Promise<PhotoPage> =>
  ask(() =>
    client.GET("/etude/photos", { params: { query: { limit: PAGE_SIZE, offset, ...(source ? { source } : {}) } } }),
  );

export const listBenches = (client: ApiClient): Promise<StudyBench[]> => ask(() => client.GET("/etude/bancs"));

/** Sends a labelled photo; `straightened` is the angle by which it was turned, if it was. */
export const sendDraft = (
  client: ApiClient,
  { id, photo, shot }: StudyDraft,
  label: StudyLabel,
  straightened?: number,
): Promise<StudyPhoto> =>
  ask(async () =>
    client.PUT("/etude/photos/{photo_id}", {
      params: { path: { photo_id: id } },
      body: { ...label, ...shot, ...(await deviceInfo()), straightened, photo: await toBase64(photo) },
    }),
  );

export const relabelPhoto = (client: ApiClient, id: string, label: StudyLabel): Promise<StudyPhoto> =>
  ask(() => client.PATCH("/etude/photos/{photo_id}", { params: { path: { photo_id: id } }, body: label }));

export const deletePhoto = (client: ApiClient, id: string): Promise<unknown> =>
  ask<unknown>(() => client.DELETE("/etude/photos/{photo_id}", { params: { path: { photo_id: id } } }));

/** Loaded by `<img>`: the session cookie goes with it, interface and API being of the same site. */
export const imageUrl = (id: string): string => `${API_BASE_URL}/etude/photos/${id}/image`;
