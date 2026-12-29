/**
 * Contrôle du CSS (v2.5.1) : `npm run lint:css`.
 *
 * Stylelint cherche les défauts (propriété, valeur ou unité inconnue,
 * sélecteur en double, déclaration écrasée, police sans repli). La mise en
 * page est à Prettier (`npm run format:css`), sur le CSS seul. Chaque écart à
 * `stylelint-config-standard` porte sa raison ci-dessous.
 */
export default {
  extends: ["stylelint-config-standard"],
  rules: {
    // Ajoutée : la configuration standard laisse passer `display: flexx`.
    "declaration-property-value-no-unknown": true,

    // Les classes suivent `bloc__element--modifieur` (BEM), que le motif
    // kebab-case par défaut refuse.
    "selector-class-pattern": [
      "^[a-z][a-z0-9]*(-[a-z0-9]+)*(__[a-z0-9]+(-[a-z0-9]+)*)?(--[a-z0-9]+(-[a-z0-9]+)*)?$",
      { message: (selector) => `Classe "${selector}" hors du motif bloc__element--modifieur` },
    ],

    // Les polices d'icônes n'ont pas de repli utile : une police générique
    // afficherait des lettres à la place des glyphes.
    "font-family-no-missing-generic-family-keyword": [
      true,
      { ignoreFontFamilies: ["Ankha VTES", "VTES Clans"] },
    ],

    // Encore nécessaires pour retirer l'habillage natif des champs et des cases.
    "property-no-vendor-prefix": [
      true,
      { ignoreProperties: ["-webkit-appearance", "-moz-appearance"] },
    ],

    // `A4` (format de page) et `currentColor` sont écrits comme dans les specs.
    "value-keyword-case": ["lower", { ignoreKeywords: ["A4", "currentColor"] }],

    // Les feuilles sont rangées par écran et par composant : une règle plus
    // précise d'un bloc précède souvent une règle générale d'un autre, sans
    // effet sur le rendu (la spécificité l'emporte sur l'ordre).
    "no-descending-specificity": null,

    // La syntaxe `(width <= 439px)` n'est pas comprise par les navigateurs de
    // téléphone anciens (Safari avant 16.4) : on garde `max-width`.
    "media-feature-range-notation": null,

    // Notation des couleurs (`#111111`, `rgba(0, 0, 0, 0.55)`) : préférence
    // d'écriture, sans défaut possible derrière.
    "color-hex-length": null,
    "color-function-notation": null,
    "color-function-alias-notation": null,
    "alpha-value-notation": null,

    // Autres préférences d'écriture : raccourcis et guillemets.
    "declaration-block-no-redundant-longhand-properties": null,
    "shorthand-property-no-redundant-values": null,
    "font-family-name-quotes": null,

    // Lignes vides : le code colle un commentaire ou une règle à ce qu'il
    // explique, et groupe les jetons de `:root` par des lignes vides.
    "comment-empty-line-before": null,
    "rule-empty-line-before": null,
    "at-rule-empty-line-before": null,
    "declaration-empty-line-before": null,
    "custom-property-empty-line-before": null,
  },
};
