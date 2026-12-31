import { WEB_PORT } from "./env";

/** The stored state of a device whose interface is in `locale` (the suites run in French by default). */
export const inLocale = (locale: string) => ({
  cookies: [],
  origins: [{ origin: `http://localhost:${WEB_PORT}`, localStorage: [{ name: "gurchon:locale", value: locale }] }],
});

/** The other languages of the interface, for the checks that only depend on the length of the texts. */
export const OTHER_LOCALES = ["en", "es", "de", "pt-BR"];
