import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";
import type { CardSetRow, DeckKey, LocalDeck } from "../../../../src/offline/vtes";
import { FilterEditor } from "../../../../src/features/search/FilterEditor";
import { initialState, type FilterKey, type SearchState } from "../../../../src/features/search/searchModel";
import type { SearchOptions } from "../../../../src/features/search/searchOptions";

/**
 * Chaque éditeur de filtre de Chercher (D1c), monté seul sur un état réel : on
 * agit sur ses contrôles et on lit l'état qu'il rend. Le même éditeur sert la
 * feuille mobile et la colonne du bureau ; les parcours de bout en bout ne
 * couvrent que quelques filtres.
 */

afterEach(cleanup);

const disc = (code: string, name: string) => ({ code, name });
const OPTIONS: SearchOptions = {
  cryptDisciplines: [disc("aus", "Auspex"), disc("cel", "Celerity"), disc("pre", "Presence")],
  virtues: [disc("def", "Defense"), disc("jud", "Judgment")],
  libraryDisciplines: [disc("aus", "Auspex"), disc("dom", "Dominate")],
  cryptClans: ["Toreador", "Ventrue"],
  libraryClans: ["Toreador", "Ventrue"],
  sects: ["Camarilla", "Sabbat"],
  groups: ["G1", "G2"],
  cryptTitles: ["Primogen", "Prince"],
  libraryTitles: ["Primogen", "Prince"],
  types: ["Master", "Action"],
  disciplineName: (code) => code,
};

const SETS: CardSetRow[] = [
  { id: 1, abbrev: "KMW", fullName: "Keepers of Mystery", releaseDate: null, company: null, isPlaceholder: false },
  { id: 2, abbrev: "SW", fullName: null, releaseDate: null, company: null, isPlaceholder: false },
];

const DECKS = [
  { key: "id:1" as DeckKey, name: "Guns", discriminator: null, archivedAt: null },
  { key: "id:2" as DeckKey, name: "Banu", discriminator: "0002", archivedAt: "2026-01-01T00:00:00Z" },
] as unknown as LocalDeck[];

function Host({ filterKey, start, virtues = new Set(["def", "jud"]) }: { filterKey: FilterKey; start?: Partial<SearchState>; virtues?: ReadonlySet<string> }) {
  const [state, setState] = useState<SearchState>({ ...initialState(), ...start });
  return (
    <div>
      <FilterEditor
        filterKey={filterKey}
        state={state}
        onChange={setState}
        options={OPTIONS}
        cardSets={SETS}
        decks={DECKS}
        virtues={virtues}
      />
      <output data-testid="state">{JSON.stringify(state)}</output>
    </div>
  );
}

const stateOf = () => JSON.parse(screen.getByTestId("state").textContent ?? "{}") as SearchState;
const mount = (filterKey: FilterKey, start?: Partial<SearchState>) => render(<Host filterKey={filterKey} start={start} />);

describe("filtres communs", () => {
  it("texte : ajoute une ligne, change son champ, son mode, son texte, puis la retire", () => {
    mount("text");
    fireEvent.click(screen.getByTestId("search-text-add"));
    expect(stateOf().common.textLines).toEqual([{ value: "", field: "all", mode: "and" }]);
    fireEvent.change(screen.getByTestId("search-text-line-input"), { target: { value: "bleed" } });
    fireEvent.click(screen.getByRole("radio", { name: "Nom" }));
    fireEvent.click(screen.getByTestId("search-text-line-mode"));
    expect(stateOf().common.textLines).toEqual([{ value: "bleed", field: "name", mode: "not" }]);
    fireEvent.click(screen.getByRole("button", { name: "Retirer la ligne 1" }));
    expect(stateOf().common.textLines).toEqual([]);
  });

  it("extensions : coche et décoche, libellé complet ou abréviation seule", () => {
    mount("cardSets");
    const chips = within(screen.getByTestId("search-filter-card-sets"));
    expect(chips.getByLabelText("KMW — Keepers of Mystery")).toBeInTheDocument();
    fireEvent.click(chips.getByLabelText("SW"));
    fireEvent.click(chips.getByLabelText("KMW — Keepers of Mystery"));
    expect(stateOf().common.cardSetIds).toEqual([2, 1]);
    fireEvent.click(chips.getByLabelText("SW"));
    expect(stateOf().common.cardSetIds).toEqual([1]);
  });

  it("légalité et possédée : choix unique, « indifférent » remet à zéro", () => {
    const legality = mount("legality");
    const group = within(screen.getByTestId("search-filter-legality"));
    fireEvent.click(group.getAllByRole("radio")[1]);
    expect(stateOf().common.legality).not.toBeNull();
    fireEvent.click(group.getByLabelText("indifférent"));
    expect(stateOf().common.legality).toBeNull();
    legality.unmount();

    mount("owned");
    const owned = within(screen.getByTestId("search-filter-owned"));
    fireEvent.click(owned.getByLabelText("non possédée"));
    expect(stateOf().common.owned).toBe("not_owned");
    fireEvent.click(owned.getByLabelText("possédée"));
    expect(stateOf().common.owned).toBe("owned");
  });

  it("deck : choisir un deck pose « pas dans ce deck », « Aucun deck » efface tout", () => {
    mount("deck");
    expect(screen.queryByTestId("search-filter-deck-state")).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Banu#0002 (archivé)" })).toBeInTheDocument();
    fireEvent.change(screen.getByTestId("search-filter-deck"), { target: { value: "id:1" } });
    expect(stateOf().deckKey).toBe("id:1");
    expect(stateOf().common.inDeck).toBe("not_in");
    fireEvent.click(within(screen.getByTestId("search-filter-deck-state")).getByLabelText("dans ce deck"));
    expect(stateOf().common.inDeck).toBe("in");
    fireEvent.change(screen.getByTestId("search-filter-deck"), { target: { value: "" } });
    expect(stateOf().deckKey).toBeNull();
    expect(stateOf().common.inDeck).toBeNull();
  });
});

describe("filtres de crypte", () => {
  it("disciplines : rien, inférieure, supérieure, rien ; une paire se compose, se modifie et se retire", () => {
    mount("cryptDisciplines");
    const grid = within(screen.getByTestId("search-filter-crypt-disciplines"));
    const cell = () => grid.getByRole("button", { name: /^Auspex/ });
    fireEvent.click(cell());
    expect(stateOf().crypt.disciplines).toEqual([{ code: "aus", level: "inferior" }]);
    fireEvent.click(cell());
    expect(stateOf().crypt.disciplines).toEqual([{ code: "aus", level: "superior" }]);
    fireEvent.click(cell());
    expect(stateOf().crypt.disciplines).toEqual([]);

    fireEvent.click(screen.getByTestId("search-pair-add"));
    expect(stateOf().crypt.disciplinePairs).toEqual([
      [{ code: "aus", level: "inferior" }, { code: "cel", level: "inferior" }],
    ]);
    fireEvent.change(screen.getByLabelText("Paire 1, première : discipline"), { target: { value: "pre" } });
    fireEvent.change(screen.getByLabelText("Paire 1, première : niveau"), { target: { value: "superior" } });
    fireEvent.change(screen.getByLabelText("Paire 1, seconde : discipline"), { target: { value: "aus" } });
    fireEvent.change(screen.getByLabelText("Paire 1, seconde : niveau"), { target: { value: "superior" } });
    expect(stateOf().crypt.disciplinePairs).toEqual([
      [{ code: "pre", level: "superior" }, { code: "aus", level: "superior" }],
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Retirer la paire 1" }));
    expect(stateOf().crypt.disciplinePairs).toEqual([]);
  });

  it("n'offre pas de paires quand la grille n'a pas deux disciplines", () => {
    const one: SearchOptions = { ...OPTIONS, cryptDisciplines: [disc("aus", "Auspex")] };
    render(
      <FilterEditor filterKey="cryptDisciplines" state={initialState()} onChange={() => {}} options={one} cardSets={SETS} decks={DECKS} virtues={new Set()} />,
    );
    expect(screen.queryByTestId("search-filter-pairs")).not.toBeInTheDocument();
  });

  it("vertus : un toucher coche, un second décoche", () => {
    mount("virtues");
    const grid = within(screen.getByTestId("search-filter-virtues"));
    fireEvent.click(grid.getByRole("button", { name: /^Defense/ }));
    expect(stateOf().crypt.disciplines).toEqual([{ code: "def", level: "inferior" }]);
    expect(grid.getByRole("button", { name: "Defense : cochée" })).toBeInTheDocument();
    fireEvent.click(grid.getByRole("button", { name: /^Defense/ }));
    expect(stateOf().crypt.disciplines).toEqual([]);
  });

  it("clans : le mode cycle OU, ET, NON et les valeurs gardent le mode choisi", () => {
    mount("cryptClans");
    const mode = screen.getByTestId("search-filter-crypt-clans-mode");
    expect(mode).toHaveAttribute("data-mode", "or");
    fireEvent.click(mode);
    expect(mode).toHaveAttribute("data-mode", "and");
    expect(stateOf().crypt.clans).toEqual({ values: [], mode: "and" });
    fireEvent.click(within(screen.getByTestId("search-filter-crypt-clans")).getByRole("checkbox", { name: /Toreador/ }));
    expect(stateOf().crypt.clans).toEqual({ values: ["Toreador"], mode: "and" });
  });

  it("sectes, groupes et titres : cases à cocher", () => {
    const sects = mount("cryptSects");
    fireEvent.click(within(screen.getByTestId("search-filter-crypt-sects")).getByLabelText("Sabbat"));
    expect(stateOf().crypt.sects).toEqual({ values: ["Sabbat"], mode: "or" });
    sects.unmount();

    const groups = mount("groups");
    fireEvent.click(within(screen.getByTestId("search-filter-groups")).getByLabelText("2"));
    expect(stateOf().crypt.groups).toEqual(["G2"]);
    groups.unmount();

    mount("cryptTitles");
    fireEvent.click(within(screen.getByTestId("search-filter-crypt-titles")).getByLabelText("Prince"));
    expect(stateOf().crypt.titles).toEqual(["Prince"]);
  });

  it("capacité : lignes ajoutées, bornées à 1 et 11, mode OU / NON, retrait", () => {
    mount("capacity");
    expect(screen.getByText(/Au moins une des lignes/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("search-filter-capacity-add"));
    expect(stateOf().crypt.capacity).toEqual({ lines: [{ op: "ge", value: 8 }], mode: "or" });
    const plus = screen.getByRole("button", { name: "Augmenter : Capacité, ligne 1" });
    for (let i = 0; i < 5; i++) fireEvent.click(plus);
    expect(stateOf().crypt.capacity?.lines[0].value).toBe(11);
    expect(plus).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Diminuer : Capacité, ligne 1" }));
    fireEvent.click(screen.getByLabelText("au plus"));
    expect(stateOf().crypt.capacity?.lines[0]).toEqual({ op: "le", value: 10 });
    fireEvent.click(screen.getByTestId("search-filter-capacity-mode"));
    expect(stateOf().crypt.capacity?.mode).toBe("not");
    expect(screen.getByText(/Aucune des lignes/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Retirer la ligne/ }));
    expect(stateOf().crypt.capacity?.lines).toEqual([]);
  });

  it("votes : un niveau, « aucun », puis « indifférent » retire le critère", () => {
    mount("votes");
    const group = within(screen.getByTestId("search-filter-votes"));
    fireEvent.click(group.getByLabelText("2 et plus"));
    expect(stateOf().crypt.votes).toBe(2);
    fireEvent.click(group.getByLabelText("aucune"));
    expect(stateOf().crypt.votes).toBe("none");
    fireEvent.click(group.getByLabelText("indifférent"));
    expect(stateOf().crypt.votes).toBeUndefined();
  });
});

describe("filtres de bibliothèque", () => {
  it("types : le mode ET précise son aide, les valeurs se cochent", () => {
    mount("types");
    fireEvent.click(screen.getByTestId("search-filter-types-mode"));
    expect(screen.getByText("Tous les types cochés, sur la même carte.")).toBeInTheDocument();
    fireEvent.click(within(screen.getByTestId("search-filter-types")).getByLabelText("Master"));
    expect(stateOf().library.types).toEqual({ values: ["Master"], mode: "and" });
  });

  it("disciplines : modes OU, ET, NON, SEULEMENT, puis « non requise » remplace et se défait", () => {
    mount("libraryDisciplines");
    const mode = screen.getByTestId("search-filter-library-disciplines-mode");
    fireEvent.click(within(screen.getByTestId("search-filter-library-disciplines")).getByRole("button", { name: /^Dominate/ }));
    expect(stateOf().library.disciplines).toEqual({ values: ["dom"], mode: "or" });
    fireEvent.click(mode);
    fireEvent.click(mode);
    fireEvent.click(mode);
    expect(mode).toHaveAttribute("data-mode", "only");
    expect(stateOf().library.disciplines).toEqual({ values: ["dom"], mode: "only" });

    const none = screen.getByTestId("search-filter-library-disciplines-none");
    fireEvent.click(none);
    expect(stateOf().library.disciplines).toEqual({ mode: "not_required" });
    expect(none).toBeChecked();
    expect(mode).toHaveAttribute("data-mode", "or");
    fireEvent.click(none);
    expect(stateOf().library.disciplines).toBeUndefined();
  });

  it("clans, sectes et titres requis : cases à cocher en OU / NON", () => {
    const clans = mount("libraryClans");
    fireEvent.click(within(screen.getByTestId("search-filter-library-clans")).getByRole("checkbox", { name: /Ventrue/ }));
    expect(stateOf().library.clans).toEqual({ values: ["Ventrue"], mode: "or" });
    clans.unmount();

    const sects = mount("librarySects");
    fireEvent.click(within(screen.getByTestId("search-filter-library-sects")).getByLabelText("Camarilla"));
    expect(stateOf().library.sects).toEqual({ values: ["Camarilla"], mode: "or" });
    sects.unmount();

    mount("libraryTitles");
    fireEvent.click(screen.getByTestId("search-filter-library-titles-mode"));
    fireEvent.click(within(screen.getByTestId("search-filter-library-titles")).getByLabelText("Primogen"));
    expect(stateOf().library.titles).toEqual({ values: ["Primogen"], mode: "not" });
  });

  it.each([
    ["bloodCost", "Coût en sang", 4],
    ["poolCost", "Coût en réserve", 6],
  ] as const)("%s : une condition ajoutée, bornée à 0 et %i, puis retirée", (key, label, max) => {
    mount(key);
    fireEvent.click(screen.getByTestId(`search-filter-${key}-add`));
    expect(stateOf().library[key]).toEqual({ op: "le", value: 2 });
    const plus = screen.getByRole("button", { name: `Augmenter : ${label}` });
    for (let i = 0; i < max; i++) fireEvent.click(plus);
    expect(stateOf().library[key]?.value).toBe(max);
    expect(plus).toBeDisabled();
    const minus = screen.getByRole("button", { name: `Diminuer : ${label}` });
    for (let i = 0; i < max; i++) fireEvent.click(minus);
    expect(stateOf().library[key]?.value).toBe(0);
    expect(minus).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Retirer la ligne/ }));
    expect(stateOf().library[key]).toBeUndefined();
    expect(screen.getByTestId(`search-filter-${key}-add`)).toBeInTheDocument();
  });
});
