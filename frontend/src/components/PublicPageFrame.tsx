import type { ReactNode } from "react";
import { DarkPackNotice } from "./DarkPackNotice";
import { LocaleSelect } from "./LocaleSelect";

/**
 * Les deux pages publiques. Leurs `data-testid` restent des littéraux, que le
 * recensement (`scripts/testid-census.mjs`) compte en « static » comme avant le
 * squelette.
 */
const FRAMES = {
  list: { main: { className: "public-list", "data-testid": "public-list" }, footer: { "data-testid": "public-list-footer" } },
  report: { main: { className: "public-list public-report", "data-testid": "public-report" }, footer: {} },
} as const;

/**
 * Squelette des pages publiques, hors `AuthGate` (liste partagée, Lot 13 ;
 * compte-rendu partagé, v1.2.1) : la marque en tête, le contenu, puis le pied
 * « partagé depuis Gurchon Hall » suivi de la mention du Dark Pack.
 *
 * `.public-list` est une colonne d'au moins 100vh et le pied porte
 * `margin-top: auto` : le pied et la mention se tiennent en bas de l'écran sur
 * une page courte, après le contenu sur une page longue (2026-12-13). Ils sont
 * des enfants directs de la colonne, et non du contenu, pour que cela tienne
 * aussi quand le contenu vit dans un bloc à part (`.cr-screen` du compte-rendu).
 */
export function PublicPageFrame({
  kind,
  footer,
  children,
}: {
  kind: keyof typeof FRAMES;
  /** Le texte du pied, lien « Ouvrir l'application » compris. */
  footer: ReactNode;
  children: ReactNode;
}) {
  const frame = FRAMES[kind];
  return (
    <main {...frame.main}>
      {/* i18n-ignore: application name */}
      <p className="kicker public-list__brand">Gurchon Hall</p>
      {children}
      {/* A visitor's choice: the device only. */}
      <LocaleSelect />
      <footer className="public-list__footer page-meta" {...frame.footer}>
        {footer}
      </footer>
      <DarkPackNotice />
    </main>
  );
}
