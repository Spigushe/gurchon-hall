import { browserVersion } from "../auth/deviceLabel";
import type { DeviceInfo } from "../../offline/vtes";

interface UserAgentData {
  getHighEntropyValues(hints: string[]): Promise<{ model?: string }>;
}

/** Reduced Android: Chrome replaces the model with “K” in the header. */
const ANDROID_MODEL = /\bAndroid [\d.]+; ([^;)]+?)(?: Build\/[^;)]*)?\)/;

/**
 * The phone model, when it can be read. Chromium gives it on request; Safari only says
 * “iPhone” or “iPad”.
 */
async function deviceModel(nav: Navigator & { userAgentData?: UserAgentData }): Promise<string | null> {
  const hints = await nav.userAgentData?.getHighEntropyValues(["model"]).catch(() => null);
  if (hints?.model) return hints.model;
  const apple = /\b(iPhone|iPad)\b/.exec(nav.userAgent)?.[1];
  const android = ANDROID_MODEL.exec(nav.userAgent)?.[1];
  return apple ?? (android && android !== "K" ? android : null);
}

/** What the study needs to know of the device: the model and the browser, nothing else. */
export async function deviceInfo(nav: Navigator = navigator): Promise<DeviceInfo> {
  return {
    device: (await deviceModel(nav))?.slice(0, 80) ?? null,
    browser: browserVersion(nav.userAgent),
  };
}
