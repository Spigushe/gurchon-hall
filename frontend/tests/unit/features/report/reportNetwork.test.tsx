import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import createClient from "openapi-fetch";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { paths } from "../../../../src/api-client/schema.d.ts";
import { ApiClientContext } from "../../../../src/app/apiClientContext";
import { AccountReports } from "../../../../src/features/report/AccountReports";
import { ShareGroup } from "../../../../src/features/report/ReportShare";
import {
  listMyReports,
  reportLink,
  revokeReportLink,
  shareReport,
  updateReportSettings,
  usePublicReport,
} from "../../../../src/features/report/reportApi";
import type { TournamentReportRow } from "../../../../src/offline/vtes";
import { VtesOfflineProvider } from "../../../../src/offline/vtes/VtesOfflineProvider";
import { createVtesOffline, type VtesOfflineRuntime } from "../../../../src/offline/vtes/runtime";
import { createFakeServer } from "../../offline/fakeServer";
import { freshDbName, manualTimers } from "../../offline/helpers";

/**
 * Accès réseau du compte-rendu (lot Compte-rendu, P7 à P9) : le lien, le réglage
 * des versions antérieures, la lecture publique et la liste de l'écran Compte.
 * Toutes ces routes sont en ligne seulement, hors file : un faux serveur HTTP
 * rejoue les réponses du contrat.
 */

interface Call {
  method: string;
  path: string;
  body: unknown;
  credentials: RequestCredentials;
}

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | "network";

function makeClient(replies: (call: Call) => Reply) {
  const calls: Call[] = [];
  const client = createClient<paths>({
    baseUrl: "http://report.test",
    fetch: async (request: Request) => {
      const text = await request.clone().text();
      const call: Call = {
        method: request.method,
        path: new URL(request.url).pathname,
        body: text ? JSON.parse(text) : null,
        credentials: request.credentials,
      };
      calls.push(call);
      const reply = replies(call);
      if (reply === "network") throw new TypeError("Failed to fetch");
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), {
        status: reply.status,
        headers: { "content-type": "application/json", ...reply.headers },
      });
    },
  });
  return { client, calls };
}

const readOf = (over: Record<string, unknown> = {}) => ({
  tournament_id: 7,
  include_opponent_notes: true,
  include_my_notes: false,
  show_previous_versions: false,
  token: null,
  created_at: "2026-11-20T10:00:00Z",
  versions: [{ number: 1, created_at: "2026-11-20T10:00:00Z" }],
  ...over,
});

const runtimes: VtesOfflineRuntime[] = [];
afterEach(async () => {
  cleanup();
  for (const runtime of runtimes.splice(0)) {
    runtime.stop();
    await runtime.engine.whenIdle();
    runtime.dispose();
  }
});

function withApp(client: ReturnType<typeof makeClient>["client"], online: boolean) {
  const runtime = createVtesOffline({
    client: createFakeServer().client,
    dbName: freshDbName("report-net"),
    autoRefresh: false,
    engine: { isOnline: () => online, lockName: null, timers: manualTimers().timers },
  });
  runtimes.push(runtime);
  return ({ children }: { children: ReactNode }) => (
    <VtesOfflineProvider runtime={runtime}>
      <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>
    </VtesOfflineProvider>
  );
}

describe("reportApi", () => {
  it("le lien public vit dans le hash, jamais dans une requête", () => {
    expect(reportLink("abc", "https://gurchon.test")).toBe("https://gurchon.test/#/compte-rendu/abc");
    expect(reportLink("abc")).toBe(`${window.location.origin}/#/compte-rendu/abc`);
  });

  it("tire le lien, le purge, règle les versions antérieures et liste les comptes-rendus", async () => {
    const { client, calls } = makeClient((call) => {
      if (call.path === "/moi/comptes-rendus") return { status: 200, body: [] };
      return { status: 200, body: readOf({ token: call.method === "DELETE" ? null : "tok12345" }) };
    });
    expect(await shareReport(client, 7)).toMatchObject({ kind: "ok", value: { token: "tok12345" } });
    expect(await revokeReportLink(client, 7)).toMatchObject({ kind: "ok", value: { token: null } });
    expect(await updateReportSettings(client, 7, true)).toMatchObject({ kind: "ok" });
    expect(await listMyReports(client)).toEqual({ kind: "ok", value: [] });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "POST /tournois/7/compte-rendu/lien",
      "DELETE /tournois/7/compte-rendu/lien",
      "PATCH /tournois/7/compte-rendu",
      "GET /moi/comptes-rendus",
    ]);
    expect(calls[2].body).toEqual({ show_previous_versions: true });
  });

  it("distingue session expirée, refus et coupure réseau", async () => {
    const answer = (reply: Reply) => makeClient(() => reply).client;
    expect(await shareReport(answer({ status: 401, body: { detail: "x" } }), 7)).toEqual({ kind: "unauthenticated" });
    expect(await revokeReportLink(answer({ status: 404, body: { detail: "Tournoi introuvable." } }), 7)).toMatchObject({
      kind: "error",
      status: 404,
      message: "Tournoi introuvable.",
    });
    expect(await updateReportSettings(answer("network"), 7, true)).toEqual({ kind: "network" });
    expect(await listMyReports(answer("network"))).toEqual({ kind: "network" });
  });
});

describe("usePublicReport", () => {
  const report = { author: "Léa", number: 2, latest_number: 2, versions: [], cards: [], created_at: "2026-11-20T10:00:00Z" };
  const hookFor = (client: ReturnType<typeof makeClient>["client"], token: string, number: number | null) =>
    renderHook(() => usePublicReport(token, number), {
      wrapper: ({ children }) => <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>,
    });

  it("lit la dernière version, ou une version précise, sans cookie", async () => {
    const { client, calls } = makeClient(() => ({ status: 200, body: report }));
    const latest = hookFor(client, "tok", null);
    expect(latest.result.current).toEqual({ kind: "loading" });
    await waitFor(() => expect(latest.result.current.kind).toBe("ready"));
    const numbered = hookFor(client, "tok", 1);
    await waitFor(() => expect(numbered.result.current.kind).toBe("ready"));
    expect(calls.map((call) => call.path)).toEqual(["/comptes-rendus/tok", "/comptes-rendus/tok/versions/1"]);
    expect(calls.every((call) => call.credentials === "omit")).toBe(true);
  });

  it.each([
    [404, undefined, { kind: "not-found" }],
    [429, { "Retry-After": "30" }, { kind: "rate-limited", retryAfter: 30 }],
    [500, undefined, { kind: "error" }],
  ])("répond %i par l'état %j", async (status, headers, expected) => {
    const { client } = makeClient(() => ({ status, body: { detail: "non" }, headers }));
    const hook = hookFor(client, "tok", null);
    await waitFor(() => expect(hook.result.current.kind).not.toBe("loading"));
    expect(hook.result.current).toEqual(expected);
  });

  it("rend « hors ligne » quand le réseau manque, et oublie l'ancien résultat au changement de version", async () => {
    let offline = true;
    const { client } = makeClient(() => (offline ? "network" : { status: 200, body: report }));
    const hook = renderHook(({ number }: { number: number | null }) => usePublicReport("tok", number), {
      initialProps: { number: null as number | null },
      wrapper: ({ children }) => <ApiClientContext.Provider value={client}>{children}</ApiClientContext.Provider>,
    });
    await waitFor(() => expect(hook.result.current).toEqual({ kind: "offline" }));
    offline = false;
    hook.rerender({ number: 2 });
    expect(hook.result.current).toEqual({ kind: "loading" });
    await waitFor(() => expect(hook.result.current.kind).toBe("ready"));
  });
});

describe("<ShareGroup />", () => {
  const row = (over: Partial<TournamentReportRow> = {}): TournamentReportRow => ({
    includeOpponentNotes: true,
    showPreviousVersions: false,
    token: null,
    createdAt: "2026-11-20T10:00:00Z",
    versions: [{ number: 1, createdAt: "2026-11-20T10:00:00Z" }],
    ...over,
  });

  it("crée le lien et remonte la ligne mise à jour", async () => {
    const { client, calls } = makeClient(() => ({ status: 200, body: readOf({ token: "tok12345", show_previous_versions: true }) }));
    const onChange = vi.fn();
    const Wrapper = withApp(client, true);
    render(<ShareGroup tournamentId={7} report={row()} onChange={onChange} />, { wrapper: Wrapper });
    fireEvent.click(await screen.findByTestId("report-link-create"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(calls[0]).toMatchObject({ method: "POST", path: "/tournois/7/compte-rendu/lien" });
    expect(onChange.mock.calls[0][0]).toMatchObject({
      token: "tok12345",
      showPreviousVersions: true,
      includeMyNotes: false,
      versions: [{ number: 1, createdAt: "2026-11-20T10:00:00Z" }],
    });
  });

  it("dit pourquoi le partage est impossible : hors ligne, ou sans version synchronisée", async () => {
    const { client } = makeClient(() => ({ status: 200, body: readOf() }));
    const offline = render(<ShareGroup tournamentId={7} report={row()} onChange={() => {}} />, { wrapper: withApp(client, false) });
    expect(await screen.findAllByText("Le partage demande une connexion.")).not.toHaveLength(0);
    expect(screen.getByTestId("report-link-create")).toBeDisabled();
    offline.unmount();

    render(<ShareGroup tournamentId={null} report={row({ versions: [] })} onChange={() => {}} />, { wrapper: withApp(client, true) });
    expect(await screen.findByText(/Mettez le compte-rendu à jour, puis synchronisez/)).toBeInTheDocument();
    expect(screen.getByTestId("report-link-create")).toBeDisabled();
  });

  it("montre le lien, le copie, règle les versions antérieures et purge le lien", async () => {
    const { client, calls } = makeClient((call) =>
      call.method === "DELETE" ? { status: 200, body: readOf() } : { status: 200, body: readOf({ token: "tok12345", show_previous_versions: true }) },
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("isSecureContext", true);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });
    const onChange = vi.fn();
    render(<ShareGroup tournamentId={7} report={row({ token: "tok12345" })} onChange={onChange} />, { wrapper: withApp(client, true) });

    expect(await screen.findByTestId("report-link")).toHaveTextContent("/#/compte-rendu/tok12345");
    expect(screen.queryByTestId("report-link-create")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("report-link-copy"));
    expect(await screen.findByText("Lien copié.")).toBeInTheDocument();
    expect(writeText).toHaveBeenCalledWith(expect.stringContaining("/#/compte-rendu/tok12345"));

    fireEvent.click(screen.getByRole("switch", { name: "Montrer les versions antérieures" }));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(1));
    expect(calls[0]).toMatchObject({ method: "PATCH", body: { show_previous_versions: true } });

    fireEvent.click(screen.getByTestId("report-link-purge"));
    await waitFor(() => expect(onChange).toHaveBeenCalledTimes(2));
    expect(onChange.mock.calls[1][0].token).toBeNull();
    vi.unstubAllGlobals();
  });

  it("signale un échec du serveur sans rien remonter", async () => {
    const { client } = makeClient(() => ({ status: 500, body: { detail: "boum" } }));
    const onChange = vi.fn();
    render(<ShareGroup tournamentId={7} report={row()} onChange={onChange} />, { wrapper: withApp(client, true) });
    fireEvent.click(await screen.findByTestId("report-link-create"));
    expect(await screen.findByText("L'opération n'a pas abouti. Réessayez.")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("sans lien de secours : sélectionner le lien quand le presse-papiers refuse", async () => {
    const { client } = makeClient(() => ({ status: 200, body: readOf() }));
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: null });
    render(<ShareGroup tournamentId={7} report={row({ token: "tok12345" })} onChange={() => {}} />, { wrapper: withApp(client, true) });
    fireEvent.click(await screen.findByTestId("report-link-copy"));
    expect(await screen.findByText("Sélectionnez le lien pour le copier.")).toBeInTheDocument();
  });
});

describe("<AccountReports />", () => {
  const mine = [
    { tournament_id: 7, tournament_name: "Coupe de Lutèce", start_date: "2026-11-14", token: "tok12345", latest_number: 2 },
    { tournament_id: 8, tournament_name: "Open", start_date: "2026-11-15", token: "tok99999", latest_number: null },
    { tournament_id: 9, tournament_name: "Privé", start_date: "2026-11-16", token: null, latest_number: 1 },
  ];

  beforeEach(() => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
  });

  const mountList = (replies: (call: Call) => Reply) => {
    const server = makeClient(replies);
    render(
      <ApiClientContext.Provider value={server.client}>
        <AccountReports online />
      </ApiClientContext.Provider>,
    );
    return server;
  };

  it("liste les comptes-rendus qui ont un lien, pas les autres", async () => {
    mountList(() => ({ status: 200, body: mine }));
    const rows = await screen.findAllByTestId("account-report");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent("Coupe de Lutèce");
    expect(rows[0]).toHaveTextContent("version 2");
    expect(rows[1]).toHaveTextContent("sans version");
    expect(screen.queryByText("Privé")).not.toBeInTheDocument();
  });

  it("copie un lien, puis le purge après confirmation et relit la liste", async () => {
    let list = mine;
    const server = mountList((call) => {
      if (call.method === "DELETE") {
        list = list.filter((item) => item.tournament_id !== 7);
        return { status: 200, body: readOf({ token: null }) };
      }
      return { status: 200, body: list };
    });
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("isSecureContext", true);
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: { writeText } });

    const [first] = await screen.findAllByTestId("account-report");
    fireEvent.click(first.querySelector('[data-testid="account-report-copy"]') as HTMLElement);
    expect(await screen.findByTestId("account-reports-feedback")).toHaveTextContent("Lien copié.");

    fireEvent.click(first.querySelector('[data-testid="account-report-purge"]') as HTMLElement);
    await waitFor(() => expect(screen.getByTestId("account-reports-feedback")).toHaveTextContent("Lien purgé."));
    expect(window.confirm).toHaveBeenCalledWith("Purger le lien du compte-rendu de Coupe de Lutèce ?");
    await waitFor(() => expect(screen.getAllByTestId("account-report")).toHaveLength(1));
    expect(server.calls.filter((call) => call.method === "GET")).toHaveLength(2);
    vi.unstubAllGlobals();
  });

  it("n'efface rien quand la confirmation est refusée, et affiche le lien si la copie échoue", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const server = mountList(() => ({ status: 200, body: mine }));
    Object.defineProperty(window.navigator, "clipboard", { configurable: true, value: null });
    const [first] = await screen.findAllByTestId("account-report");
    fireEvent.click(first.querySelector('[data-testid="account-report-purge"]') as HTMLElement);
    fireEvent.click(first.querySelector('[data-testid="account-report-copy"]') as HTMLElement);
    expect(await screen.findByTestId("account-reports-feedback")).toHaveTextContent("/#/compte-rendu/tok12345");
    expect(server.calls.some((call) => call.method === "DELETE")).toBe(false);
  });

  it("dit « aucun » pour une liste sans lien, l'échec de lecture, et l'absence de réseau", async () => {
    const empty = makeClient(() => ({ status: 200, body: [mine[2]] }));
    const first = render(
      <ApiClientContext.Provider value={empty.client}>
        <AccountReports online />
      </ApiClientContext.Provider>,
    );
    expect(await screen.findByTestId("account-reports-empty")).toBeInTheDocument();
    first.unmount();

    const broken = makeClient(() => ({ status: 500, body: { detail: "x" } }));
    const second = render(
      <ApiClientContext.Provider value={broken.client}>
        <AccountReports online />
      </ApiClientContext.Provider>,
    );
    expect(await screen.findByText("La liste n'a pas pu être lue.")).toBeInTheDocument();
    second.unmount();

    await act(async () => {
      render(
        <ApiClientContext.Provider value={broken.client}>
          <AccountReports online={false} />
        </ApiClientContext.Provider>,
      );
    });
    expect(screen.getByText("La liste des liens demande une connexion.")).toBeInTheDocument();
  });
});
