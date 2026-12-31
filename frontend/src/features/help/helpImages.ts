/**
 * Les images des articles d'aide : des PNG de `images/`, embarqués à la
 * construction et précachés par le service worker, donc lisibles hors ligne.
 */
const FILES = import.meta.glob("./images/*.png", { query: "?url", import: "default", eager: true }) as Record<
  string,
  string
>;

/** L'adresse d'une image par son nom de fichier, `undefined` si elle n'existe pas. */
export const helpImageUrl = (file: string): string | undefined => FILES[`./images/${file}`];
