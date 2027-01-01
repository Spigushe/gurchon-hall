import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Locating a card is real image computation: up to 10 s per test on a loaded computer, over the
    // default 5 s. The limit only has to catch a test that never ends.
    testTimeout: 30_000,
  },
});
