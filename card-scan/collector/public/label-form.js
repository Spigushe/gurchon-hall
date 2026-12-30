// Le formulaire d'étiquette, partagé entre l'ajout et la correction.
import { call } from "./api.js";
import { announce, button, el } from "./dom.js";

const UNKNOWN = "I don't know";
const DEBOUNCE_MS = 250;

function cardTitle(card) {
  const group = card.group ? `, ${card.group}` : "";
  const advanced = card.advanced ? " (ADV)" : "";
  return `${card.name}${advanced}${group}`;
}

function printingTitle(printing) {
  const years = [...new Set(printing.dates.map((date) => date.slice(0, 4)))];
  // Le code d'une promo ajoutée (`BC…`) n'apprend rien : son nom suffit.
  const code = /^BC[0-9a-f]{8}$/.test(printing.setCode) ? "" : printing.setCode;
  return `${printing.setName} (${[code, years.join(", ")].filter(Boolean).join(", ")})`;
}

function select(id, choices) {
  const node = el("select", { id }, el("option", { value: "" }, UNKNOWN));
  for (const [value, text] of choices) node.append(el("option", { value }, text));
  return node;
}

/** Champ de recherche : attend la fin de la frappe et ignore les réponses dépassées. */
function cardSearch(prefix, onChoose) {
  const input = el("input", { id: `${prefix}-search`, type: "search", autocomplete: "off", placeholder: "English or translated name" });
  const results = el("ul", { class: "results", "aria-label": "Cards found" });
  let timer;
  let latest = 0;
  const clear = () => {
    latest += 1;
    clearTimeout(timer);
    results.replaceChildren();
  };
  const show = (cards) => {
    const items = cards.map((card) => el("li", {}, button(cardTitle(card), () => onChoose(card))));
    results.replaceChildren(...(items.length ? items : [el("li", {}, "No card found.")]));
  };
  input.addEventListener("input", () => {
    clear();
    const query = input.value.trim();
    if (!query) return;
    const turn = latest;
    timer = setTimeout(async () => {
      try {
        const cards = await call(`/api/cards?q=${encodeURIComponent(query)}`);
        if (turn === latest) show(cards);
      } catch (error) {
        if (turn === latest) announce(error.message);
      }
    }, DEBOUNCE_MS);
  });
  // Entrée ne doit pas envoyer le formulaire depuis la recherche.
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
  const label = el("label", { for: `${prefix}-search` }, "Card");
  const box = el("div", { class: "field" }, label, input, results);
  return {
    box,
    focus: () => input.focus(),
    reset() {
      clear();
      input.value = "";
    },
  };
}

export function createLabelForm(root, options, prefix) {
  let card = null;
  const chosenName = el("p");
  const chosen = el("div", { class: "field" }, el("strong", {}, "Selected card"), chosenName);
  const search = cardSearch(prefix, (found) => setCard(found));
  chosen.append(button("Change card", () => { setCard(null); search.focus(); }));

  const extension = select(`${prefix}-set`, []);
  const language = select(`${prefix}-language`, options.languages.map((l) => [l.code, l.label]));
  const conditions = options.conditions.map((condition) => {
    const box = el("input", { type: "checkbox", value: condition.code });
    return { box, label: el("label", { class: "check" }, box, condition.label) };
  });
  const note = el("input", { id: `${prefix}-note`, type: "text", maxlength: String(options.noteMax), autocomplete: "off" });

  const field = (text, control, hint) =>
    el("div", { class: "field" }, el("label", { for: control.id }, text), control, hint ? el("p", { class: "hint" }, hint) : null);

  root.classList.add("label-form");
  root.replaceChildren(
    search.box,
    chosen,
    field("Set", extension, "If in doubt, leave “I don't know”: one wrong label skews every test."),
    field("Language", language),
    el("fieldset", {}, el("legend", {}, "Conditions (none ticked: normal)"), el("div", { class: "checks" }, ...conditions.map((c) => c.label))),
    field("Note (optional)", note),
  );

  function setCard(next, setCode = null) {
    card = next;
    search.reset();
    search.box.hidden = card !== null;
    chosen.hidden = card === null;
    chosenName.textContent = card ? cardTitle(card) : "";
    const printings = card?.printings ?? [];
    extension.replaceChildren(
      el("option", { value: "" }, UNKNOWN),
      ...printings.map((p) => el("option", { value: p.setCode }, printingTitle(p))),
    );
    extension.value = setCode ?? (printings.length === 1 ? printings[0].setCode : "");
    extension.disabled = card === null;
  }
  setCard(null);

  return {
    /** L'étiquette saisie, ou nulle tant qu'aucune carte n'est choisie. */
    value() {
      if (!card) return null;
      return {
        cardId: card.id,
        setCode: extension.value || null,
        language: language.value || null,
        conditions: conditions.filter((c) => c.box.checked).map((c) => c.box.value),
        note: note.value.trim(),
      };
    },
    fill(label, labelCard) {
      setCard(labelCard, label.setCode);
      if (labelCard && !label.setCode) extension.value = "";
      language.value = label.language ?? "";
      for (const { box } of conditions) box.checked = label.conditions.includes(box.value);
      note.value = label.note;
    },
    /** Après un envoi : la langue et les conditions restent. */
    next(keepCard) {
      note.value = "";
      if (!keepCard) setCard(null);
    },
  };
}
