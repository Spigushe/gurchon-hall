import { expect, test, type Page } from "@playwright/test";

/**
 * Contrôle de débordement horizontal (recette v2.5.1, T21) : un nom long ne doit ni faire défiler
 * la page de côté, ni pousser un bouton hors de l'écran, ni passer par-dessus la colonne voisine.
 */

const TOLERANCE_PX = 1;

/**
 * Ce qui dépasse, mesuré dans la page. Chaque boîte et chaque ligne de texte visible de `scope` est
 * comparée au bord droit du viewport, resserré par les ancêtres qui coupent ou défilent. Sont
 * ignorés : ce qui défile de côté **par une règle CSS** (`overflow-x` ou `overflow`, et non le `auto`
 * que le navigateur déduit d'un défilement vertical), le texte tronqué exprès (`text-overflow:
 * ellipsis`), ce qui est masqué visuellement et le contenu des champs de saisie.
 */
function measureOverflow({ scope, tolerance }: { scope: string; tolerance: number }): string[] {
  const found: string[] = [];
  const root = document.documentElement;
  if (root.scrollWidth > root.clientWidth + tolerance) {
    found.push(`la page défile de côté : ${root.scrollWidth} px de contenu pour ${root.clientWidth} px`);
  }

  const scrollSelectors: string[] = [];
  const collect = (rules: CSSRuleList) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSMediaRule && !window.matchMedia(rule.conditionText).matches) continue;
      if (rule instanceof CSSStyleRule && /auto|scroll/.test(rule.style.overflowX)) scrollSelectors.push(rule.selectorText);
      const nested = (rule as CSSGroupingRule).cssRules;
      if (nested) collect(nested);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) collect(sheet.cssRules);
  const scrollsSideways = (element: Element) => scrollSelectors.some((selector) => element.matches(selector));

  const ellipsis = (style: CSSStyleDeclaration) => style.textOverflow === "ellipsis" && style.overflowX !== "visible";
  const hiddenOnPurpose = (element: Element, style: CSSStyleDeclaration) =>
    style.clipPath !== "none" ||
    style.clip !== "auto" ||
    // `display: contents` n'a pas de boîte : sa largeur nulle ne masque rien.
    (style.display !== "contents" && element.getBoundingClientRect().width <= 1);

  /** Bord droit permis à l'élément (ou à son contenu), `null` s'il n'est pas à contrôler. */
  const rightLimit = (element: Element): number | null => {
    let limit = root.clientWidth;
    for (let node: Element | null = element; node && node !== document.body && node !== root; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (hiddenOnPurpose(node, style) || ellipsis(style)) return null;
      if (node === element) continue;
      if (scrollsSideways(node)) return null;
      if (style.overflowX !== "visible") {
        limit = Math.min(limit, node.getBoundingClientRect().left + node.clientLeft + node.clientWidth);
      }
    }
    return limit;
  };

  const describe = (element: Element, width: number, excess: number) => {
    const testId = element.closest("[data-testid]")?.getAttribute("data-testid") ?? "aucun";
    const classes = element.getAttribute("class");
    const selector = `${element.tagName.toLowerCase()}${classes ? `.${classes.trim().split(/\s+/).join(".")}` : ""}`;
    const text = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    return `${selector} [data-testid=${testId}] « ${text} » : ${Math.round(width)} px de large, dépasse de ${Math.round(excess)} px`;
  };

  const reported: Element[] = [];
  const check = (element: Element, rect: DOMRect, limit: number) => {
    const excess = rect.right - limit;
    // Entièrement à gauche de l'écran : rangé hors champ (lien d'évitement, tiroir fermé).
    if (rect.width <= 1 || rect.right <= 0 || excess <= tolerance) return;
    if (reported.some((outer) => outer.contains(element))) return;
    reported.push(element);
    found.push(describe(element, rect.width, excess));
  };

  const container = document.querySelector(scope);
  if (!container) return [`zone introuvable : ${scope}`];
  // Ordre du document : l'ancêtre fautif est signalé, ses descendants ne le sont plus.
  for (const element of [container, ...Array.from(container.querySelectorAll("*"))]) {
    if (element.closest("svg") && element.tagName.toLowerCase() !== "svg") continue;
    if (!element.checkVisibility({ visibilityProperty: true })) continue;
    const limit = rightLimit(element);
    if (limit === null) continue;
    check(element, element.getBoundingClientRect(), limit);
    // Le texte peut sortir d'une boîte qui, elle, tient dans l'écran (`white-space: nowrap`).
    if (element.tagName === "OPTION" || element.tagName === "TEXTAREA") continue;
    const style = getComputedStyle(element);
    if (ellipsis(style)) continue;
    const textLimit =
      style.overflowX === "visible"
        ? limit
        : scrollsSideways(element)
          ? null
          : Math.min(limit, element.getBoundingClientRect().left + element.clientLeft + element.clientWidth);
    if (textLimit === null) continue;
    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) check(element, rect, textLimit);
    }
  }
  return found.slice(0, 10);
}

/**
 * Le texte qui entre dans la cellule voisine sans sortir de l'écran. Une « ligne » est tout élément
 * visible de `scope` disposé en grille, en rangée flex ou en rangée de tableau ; ses cellules sont
 * ses enfants (ceux d'un enfant `display: contents` compris), poubelle posée en absolu comprise.
 * Le contenu d'une cellule (lignes de texte, icônes, images, boutons), coupé par ce qui le rogne à
 * l'intérieur de la cellule, ne doit pas entrer dans la boîte d'une autre cellule ; et une cellule
 * qui a du texte ne doit pas être écrasée à une largeur nulle.
 */
function measureOverlap({ scope, tolerance }: { scope: string; tolerance: number }): string[] {
  const isRow = (style: CSSStyleDeclaration) =>
    style.display === "table-row" ||
    style.display.endsWith("grid") ||
    (style.display.endsWith("flex") && style.flexDirection.startsWith("row"));

  const found: string[] = [];
  const testIdOf = (element: Element) => element.closest("[data-testid]")?.getAttribute("data-testid") ?? "aucun";
  const name = (element: Element) => {
    const classes = element.getAttribute("class");
    return `${element.tagName.toLowerCase()}${classes ? `.${classes.trim().split(/\s+/).join(".")}` : ""}`;
  };
  const cellsOf = (row: Element): Element[] =>
    Array.from(row.children).flatMap((child) => {
      const style = getComputedStyle(child);
      if (style.display === "contents") return cellsOf(child);
      const masked = style.position === "fixed" || style.clip !== "auto" || style.clipPath !== "none";
      if (masked || !child.checkVisibility({ visibilityProperty: true })) return [];
      const box = child.getBoundingClientRect();
      if (box.width > 1 && box.height > 1) return [child];
      const text = child.textContent?.trim();
      if (text && box.width <= 1 && style.position !== "absolute") {
        found.push(`${name(child)} [data-testid=${testIdOf(child)}] « ${text.slice(0, 80)} » : cellule écrasée à une largeur nulle`);
      }
      return [];
    });

  /** La part visible d'un rectangle de texte : rogné par `overflow` de ses ancêtres jusqu'à la cellule. */
  const clipped = (rect: DOMRect, from: Element, cell: Element) => {
    let { left, right, top, bottom } = rect;
    for (let node: Element | null = from; node; node = node === cell ? null : node.parentElement) {
      const style = getComputedStyle(node);
      const box = node.getBoundingClientRect();
      if (style.overflowX !== "visible") [left, right] = [Math.max(left, box.left), Math.min(right, box.right)];
      if (style.overflowY !== "visible") [top, bottom] = [Math.max(top, box.top), Math.min(bottom, box.bottom)];
    }
    return { left, right, top, bottom };
  };

  const shown = (element: Element) =>
    element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().width > 1;

  const contentRects = (cell: Element) => {
    const rects: ReturnType<typeof clipped>[] = [];
    const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement!;
      if (!node.textContent?.trim() || parent.closest("option, textarea") || !shown(parent)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const rect of Array.from(range.getClientRects())) rects.push(clipped(rect, parent, cell));
    }
    const boxes = "svg, img, button, input, select";
    for (const element of [cell, ...Array.from(cell.querySelectorAll(boxes))]) {
      if (element.matches(boxes) && shown(element)) rects.push(clipped(element.getBoundingClientRect(), element, cell));
    }
    return rects;
  };

  const container = document.querySelector(scope);
  if (!container) return [`zone introuvable : ${scope}`];
  for (const row of [container, ...Array.from(container.querySelectorAll("*"))]) {
    if (!isRow(getComputedStyle(row)) || !row.checkVisibility({ visibilityProperty: true })) continue;
    const cells = cellsOf(row);
    for (const cell of cells) {
      const rects = contentRects(cell);
      for (const other of cells) {
        if (other === cell) continue;
        const box = other.getBoundingClientRect();
        const depth = Math.max(
          0,
          ...rects.map((rect) =>
            Math.min(rect.bottom, box.bottom) - Math.max(rect.top, box.top) > tolerance
              ? Math.min(rect.right, box.right) - Math.max(rect.left, box.left)
              : 0,
          ),
        );
        if (depth <= tolerance) continue;
        const text = (cell.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
        found.push(
          `${name(cell)} [data-testid=${testIdOf(cell)}] « ${text} » : le contenu entre de ${Math.round(depth)} px dans ${name(other)}`,
        );
      }
    }
  }
  return found.slice(0, 10);
}

/**
 * Échoue (assertion « soft » : les écrans suivants sont contrôlés aussi) si la page défile de côté
 * si un élément visible de `scope` dépasse à droite ou si le texte d'une cellule entre dans sa
 * voisine. Une capture est jointe au rapport.
 */
export async function expectNoHorizontalOverflow(page: Page, label: string, scope = "body"): Promise<void> {
  // Une feuille encore en train de glisser serait mesurée à mi-course.
  await page.evaluate(async () => {
    const finite = document.getAnimations().filter((animation) => animation.effect?.getTiming().iterations !== Infinity);
    await Promise.allSettled(finite.map((animation) => animation.finished));
  });
  const measure = { scope, tolerance: TOLERANCE_PX };
  const found = await page.evaluate(measureOverflow, measure);
  const overlapping = await page.evaluate(measureOverlap, measure);
  const width = page.viewportSize()?.width ?? 0;
  if (found.length + overlapping.length > 0) {
    const file = `${label.replace(/[^\p{L}\p{N}]+/gu, "-")}-${width}.png`;
    await page.screenshot({ path: test.info().outputPath(file), fullPage: true });
  }
  expect.soft(found, `débordement horizontal : ${label}, ${width} px`).toEqual([]);
  expect.soft(overlapping, `chevauchement de colonnes : ${label}, ${width} px`).toEqual([]);
}
