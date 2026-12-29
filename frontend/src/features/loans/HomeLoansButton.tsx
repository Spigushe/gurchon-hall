import { useState } from "react";
import { ArrowsLeftRightIcon, HandArrowUpIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { useLocalLoans } from "../../offline/vtes";
import { LoanForm } from "./LoanForm";

/**
 * Le bouton des prêts de l'accueil (Lot 14b, D18, précisé par l'utilisateur le 2026-12-23) :
 * sans prêt en cours, « Prêter une carte » ouvre la saisie d'un prêt ; avec au moins un prêt
 * en cours (un exemplaire pas encore rendu, dans un sens ou dans l'autre), « Suivre mes prêts »
 * mène à « Mes prêts ». Lu dans la projection hors ligne, sans réseau ; l'identifiant reste
 * le même dans les deux états (`data-mode` dit lequel). Au téléphone (`short`), le libellé est
 * abrégé : le bouton est une action secondaire à côté de « Nouvelle partie ».
 */
export function HomeLoansButton({ className, short = false }: { className: string; short?: boolean }) {
  const running = useLocalLoans({ state: "running" });
  const [lending, setLending] = useState(false);
  if (running === undefined) return null;
  if (running.length > 0) {
    return (
      <Link to={{ name: "stock", inventory: "loans" }} className={className} data-testid="home-loans-follow" data-mode="follow">
        <ArrowsLeftRightIcon size={18} aria-hidden="true" />
        {short ? "Prêts" : "Suivre mes prêts"}
      </Link>
    );
  }
  return (
    <>
      <button type="button" className={className} data-testid="home-loans-follow" data-mode="lend" onClick={() => setLending(true)}>
        <HandArrowUpIcon size={18} aria-hidden="true" />
        {short ? "Prêter" : "Prêter une carte"}
      </button>
      {lending && <LoanForm direction="out" backLabel="Accueil" onClose={() => setLending(false)} />}
    </>
  );
}
