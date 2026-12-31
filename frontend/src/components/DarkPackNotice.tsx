import darkPackLogo from "../assets/images/dark-pack.png";

/**
 * Mention du Dark Pack, en pied de l'Accueil et du Compte. Texte imposé par
 * l'accord, laissé en anglais et tel quel dans toutes les langues, comme le nom de l'application.
 * Le logo est servi par l'application (copie de `static.krcg.org/dark-pack.png`) :
 * le precache le garde hors ligne, sans requête vers un autre domaine.
 */
export function DarkPackNotice() {
  return (
    <footer className="dark-pack" data-testid="dark-pack-notice" lang="en">
      <img className="dark-pack__logo" src={darkPackLogo} alt="Dark Pack" width={91} height={59} />
      <p className="dark-pack__text" /* i18n-ignore: legal wording, English in every language */>
        Portions of the materials are the copyrights and trademarks of Paradox Interactive AB, and are used with
        permission. All rights reserved. You can use this content under the Dark Pack agreement. For more information
        please visit{" "}
        <a href="https://www.worldofdarkness.com" target="_blank" rel="noopener noreferrer" /* i18n-ignore: address */>
          www.worldofdarkness.com
        </a>
        .
      </p>
    </footer>
  );
}
