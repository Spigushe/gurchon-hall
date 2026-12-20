import { vi } from "vitest";

/**
 * jsdom ne met rien en page : `getClientRects()` est toujours vide, si bien que le
 * repérage d'une cible (`isRendered`) la dirait masquée. Ce banc d'essai donne une
 * boîte à tout élément, sauf à ceux que `hidden` désigne (une cible « masquée par
 * CSS » dans la vraie application). `restoreMocks` (vitest.config.ts) remet l'original.
 */
export function stubLayout(isHidden: (element: Element) => boolean = () => false) {
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return (isHidden(this) ? [] : [{ x: 0, y: 0, width: 10, height: 10 } as DOMRect]) as unknown as DOMRectList;
  });
}

/** Place un élément à l'écran (la carte se range en haut ou en bas, à gauche ou à droite, selon sa position). */
export function placeElement(element: Element, rect: { top: number; left: number; width?: number; height?: number }) {
  const { top, left, width = 40, height = 20 } = rect;
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
    x: left,
    y: top,
    toJSON: () => ({}),
  });
}
