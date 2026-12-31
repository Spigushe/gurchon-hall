import { loadStoredLocale } from "./i18n/load";

// The language is loaded before the application modules are evaluated, since some
// compute their labels at import time. Both chunks are precached: no network needed.
await loadStoredLocale();
await import("./bootstrap");
