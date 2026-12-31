/** Help articles of one language, loaded on demand by `../../articles.ts`. */
export default import.meta.glob("./*.md", { query: "?raw", import: "default", eager: true }) as Record<string, string>;
