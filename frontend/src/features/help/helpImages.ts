/**
 * The images of the help articles: PNG files in `images/`, shared by every language,
 * bundled at build time and precached by the service worker, hence readable offline.
 */
const FILES = import.meta.glob("./images/*.png", { query: "?url", import: "default", eager: true }) as Record<
  string,
  string
>;

/** The address of an image by its file name, `undefined` if it does not exist. */
export const helpImageUrl = (file: string): string | undefined => FILES[`./images/${file}`];
