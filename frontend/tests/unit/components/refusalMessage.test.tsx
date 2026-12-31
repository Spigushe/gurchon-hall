import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { quantityOf, sentenceOf, type CodedRefusal } from "../support/refusalCases";
import { RefusalMessage } from "../../../src/components/RefusalMessage";

/** v2.5.1, D25 et C50 : un motif par ligne, les quantités de championnat en gras, sur les tables communes. */

interface MessageCase {
  name: string;
  expected: CodedRefusal;
}

const casesOf = (file: string): MessageCase[] =>
  (JSON.parse(readFileSync(resolve(__dirname, "../../../../backend/tests/fixtures", file), "utf-8")) as { messages: MessageCase[] }).messages;

const cases = [...casesOf("lent_deck_cases.json"), ...casesOf("proxy_deck_cases.json")];

const shown = (message: string) =>
  render(
    <p>
      <RefusalMessage message={message} />
    </p>,
  ).container;

describe("RefusalMessage", () => {
  it.each(cases)("$name : seule la quantité est en gras", ({ expected }) => {
    const sentence = sentenceOf(expected);
    const container = shown(sentence);
    expect([...container.querySelectorAll("strong")].map((node) => node.textContent)).toEqual([quantityOf(expected)]);
    expect(container.textContent).toBe(sentence);
  });

  it("deux motifs : une ligne chacun, séparés par un espace", () => {
    const [first, second] = [cases[0]!, cases[cases.length - 1]!].map(({ expected }) => sentenceOf(expected));
    const container = shown(`${first}\n${second}`);
    expect(container.querySelectorAll(".refusal__line")).toHaveLength(2);
    expect(container.textContent).toBe(`${first} ${second}`);
  });

  it("un message vide ne rend rien", () => {
    expect(shown("").textContent).toBe("");
  });
});
