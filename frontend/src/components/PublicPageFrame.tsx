import type { ReactNode } from "react";
import { DarkPackNotice } from "./DarkPackNotice";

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
  className,
  testId,
  footer,
  footerTestId,
  children,
}: {
  /** Classe ajoutée à `.public-list`, par exemple `public-report`. */
  className?: string;
  testId: string;
  /** Le texte du pied, lien « Ouvrir l'application » compris. */
  footer: ReactNode;
  footerTestId?: string;
  children: ReactNode;
}) {
  return (
    <main className={className ? `public-list ${className}` : "public-list"} data-testid={testId}>
      <p className="kicker public-list__brand">Gurchon Hall</p>
      {children}
      <footer className="public-list__footer page-meta" data-testid={footerTestId}>
        {footer}
      </footer>
      <DarkPackNotice />
    </main>
  );
}
