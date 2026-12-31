import { useEffect, useMemo, useState } from "react";
import { PrinterIcon } from "@phosphor-icons/react";
import { PublicPageFrame } from "../../components/PublicPageFrame";
import { LoadingState } from "../../components/Loading";
import { cardDetailRowOf, cardRowOf } from "../../offline/vtes/refresh";
import type { DeckCardFacts } from "../decks/deckTablesModel";
import { parsePublicReportHash } from "./publicReportRoute";
import { usePublicReport, type PublicTournamentReport } from "./reportApi";
import { versionDate } from "./reportModel";
import { ReportPrint } from "./ReportPrint";
import { ReportView } from "./ReportView";
import { t } from "../../i18n/translate";

/**
 * Page publique d'un compte-rendu (lot Compte-rendu, P8, P9), montée par `Root`
 * sans `AuthGate`, comme une liste partagée du Lot 13 : ni session, ni base
 * IndexedDB, ni moteur de sync. Tout vient de `GET /comptes-rendus/{token}`.
 *
 * Une version antérieure se choisit dans la page, quand l'auteur les montre ;
 * elle ne passe **jamais** dans l'adresse (P9), qui reste
 * `#/compte-rendu/<jeton>` et rouvre toujours la dernière version.
 */

function useNoIndex(title: string | null) {
  useEffect(() => {
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex";
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  useEffect(() => {
    if (title === null) return;
    const previous = document.title;
    document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);
}

/** Le cadre de la page : l'écran (`.cr-screen`), et la page imprimée à côté quand elle existe. */
function Frame({ title, children, print }: { title: string | null; children: React.ReactNode; print?: React.ReactNode }) {
  useNoIndex(title);
  return (
    <PublicPageFrame
      kind="report"
      footer={
        <>
          {t("report.publicFooter")} <a href="/">{t("report.openApp")}</a>
        </>
      }
    >
      <div className="cr-screen">{children}</div>
      {print}
    </PublicPageFrame>
  );
}

function printStateOf(report: PublicTournamentReport) {
  if (report.number === report.latest_number) {
    return { kind: "version" as const, number: report.number, createdAt: report.created_at };
  }
  const latest = report.versions.find((version) => version.number === report.latest_number);
  return {
    kind: "older" as const,
    number: report.number,
    createdAt: report.created_at,
    latestNumber: report.latest_number,
    latestCreatedAt: latest?.created_at ?? report.created_at,
  };
}

function PrintedReport({ report }: { report: PublicTournamentReport }) {
  const facts = useMemo(() => factsOf(report), [report]);
  return <ReportPrint snapshot={report.snapshot} facts={facts} author={report.author} state={printStateOf(report)} />;
}

function Message({ title, text, testId }: { title: string; text: string; testId: string }) {
  return (
    <section className="public-list__message">
      <h1 className="page-title" data-testid={testId}>
        {title}
      </h1>
      <p className="page-meta">{text}</p>
    </section>
  );
}

function factsOf(report: PublicTournamentReport): Map<number, DeckCardFacts> {
  return new Map(report.cards.map((card) => [card.id, { card: cardRowOf(card), details: cardDetailRowOf(card) }] as const));
}

function ReadyReport({
  report,
  onSelect,
}: {
  report: PublicTournamentReport;
  onSelect: (number: number | null) => void;
}) {
  const facts = useMemo(() => factsOf(report), [report]);
  const label =
    report.number === report.latest_number
      ? t("report.publicVersion", { version: report.number, date: versionDate(report.created_at) })
      : t("report.publicOlderVersion", { version: report.number, latest: report.latest_number, date: versionDate(report.created_at) });
  return (
    <>
      <div className="public-report__actions report-panel__actions">
        <button type="button" className="btn btn-secondary" onClick={() => window.print()} data-testid="public-report-print">
          <PrinterIcon size={16} /> {t("report.print")}
        </button>
      </div>
      {report.versions.length > 1 && (
        <div className="chip-row report__versions" role="group" aria-label={t("report.versionShownLabel")} data-testid="public-report-versions">
          {report.versions.map((version) => (
            <button
              key={version.number}
              type="button"
              className="chip"
              aria-pressed={version.number === report.number}
              onClick={() => onSelect(version.number === report.latest_number ? null : version.number)}
              data-testid="public-report-version"
            >
              {/* i18n-ignore: version prefix, same in every language */}
              v{version.number} · {versionDate(version.created_at)}
            </button>
          ))}
        </div>
      )}
      {report.number !== report.latest_number && (
        <p className="report-panel__pending" role="status" data-testid="public-report-older">
          {t("report.olderNotice", { version: report.latest_number })}
        </p>
      )}
      <ReportView snapshot={report.snapshot} facts={facts} author={report.author} versionLabel={label} />
    </>
  );
}

function LoadedReport({ token }: { token: string }) {
  const [number, setNumber] = useState<number | null>(null);
  const state = usePublicReport(token, number);
  switch (state.kind) {
    case "loading":
      return (
        <Frame title={null}>
          <LoadingState groups={2} caption={t("report.loading")} />
        </Frame>
      );
    case "ready":
      return (
        <Frame
          title={t("report.documentTitle", { name: state.report.snapshot.tournament.name })}
          print={<PrintedReport report={state.report} />}
        >
          <ReadyReport report={state.report} onSelect={setNumber} />
        </Frame>
      );
    case "not-found":
      return (
        <Frame title={t("report.notFoundTitle")}>
          <Message title={t("report.notFound")} text={t("report.notFoundBody")} testId="public-report-not-found" />
        </Frame>
      );
    case "offline":
      return (
        <Frame title={null}>
          <Message title={t("report.publicOffline")} text={t("report.publicOfflineBody")} testId="public-report-offline" />
        </Frame>
      );
    case "rate-limited":
      return (
        <Frame title={null}>
          <Message
            title={state.retryAfter === null ? t("report.tooMany") : t("report.tooManySeconds", { seconds: state.retryAfter })}
            text={t("report.rateLimitBody")}
            testId="public-report-rate-limited"
          />
        </Frame>
      );
    case "error":
      return (
        <Frame title={null}>
          <Message title={t("report.publicError")} text={t("report.publicErrorBody")} testId="public-report-error" />
        </Frame>
      );
  }
}

export function PublicReportPage({ hash }: { hash: string }) {
  const route = parsePublicReportHash(hash);
  if (route.kind !== "report") {
    return (
      <Frame title={null}>
        <Message title={t("report.invalidLink")} text={t("report.invalidLinkBody")} testId="public-report-invalid" />
      </Frame>
    );
  }
  return <LoadedReport key={route.token} token={route.token} />;
}
