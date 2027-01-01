import type { components } from "../../api-client/schema.d.ts";
import { formatNumber, t } from "../../i18n";

type Schemas = components["schemas"];

export type StudyPhoto = Schemas["StudyPhotoRead"];
export type StudyBench = Schemas["StudyBenchRead"];
export type StudySource = Schemas["StudyPhotoSource"];
type StudyCondition = Schemas["StudyCondition"];
/** The label of a photo, as sent to the server. */
export type StudyLabel = Required<Omit<Schemas["StudyPhotoUpdate"], "card_id">> & { card_id: number };

export const CONDITIONS: ReadonlyArray<{ code: StudyCondition; label: string }> = [
  { code: "angle", label: t("study.angle") },
  { code: "glare", label: t("study.glare") },
  { code: "sleeve", label: t("study.sleeve") },
  { code: "low-light", label: t("study.lowLight") },
  { code: "blur", label: t("study.blur") },
  { code: "set-not-listed", label: t("study.setNotListed") },
];

/** Names of the benches; the server only knows their code. An unknown one shows its code. */
const BENCHES: Record<string, { name: string; hint?: string }> = {
  all: { name: t("study.benchAll") },
  users: { name: t("study.benchUsers") },
  "all-en": { name: t("study.benchEnglish") },
  "all-fr": { name: t("study.benchFrench") },
  "all-es": { name: t("study.benchSpanish") },
  mixed: { name: t("study.benchMixed"), hint: t("study.benchMixedHint") },
  "set-extract": { name: t("study.benchSets"), hint: t("study.benchSetsHint") },
  "old-prints": { name: t("study.benchOld"), hint: t("study.benchOldHint") },
  hard: { name: t("study.benchHard"), hint: t("study.benchHardHint") },
};

export const benchText = (code: string): { name: string; hint?: string } => BENCHES[code] ?? { name: code };

export const NOTE_MAX = 200;

/** The study set opens to testers and administrators; the server checks it. */
export const canStudy = (role: Schemas["UserRole"] | undefined): boolean => role === "tester" || role === "admin";

const CAPTURES: Record<Schemas["CaptureMode"], string> = {
  auto: t("study.auto"),
  shutter: t("study.shutter"),
  camera: t("study.camera"),
  gallery: t("study.gallery"),
};

const decimal = (value: number) => formatNumber(value, { maximumFractionDigits: 1 });

/** How the photo was taken, on one line: capture, lens, straightening, device, reading time. */
export function shotLine(photo: StudyPhoto): string {
  return [
    photo.capture && CAPTURES[photo.capture],
    photo.zoom && t("study.zoom", { value: decimal(photo.zoom) }),
    photo.straightened && t("study.straightened", { angle: decimal(photo.straightened) }),
    photo.device,
    photo.browser,
    photo.read_ms !== null && t("study.readIn", { seconds: decimal(photo.read_ms / 1000) }),
  ]
    .filter(Boolean)
    .join(" · ");
}
