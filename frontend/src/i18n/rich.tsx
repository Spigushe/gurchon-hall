import { Fragment, type ReactNode } from "react";
import { rawMessage } from "./translate";
import type { MessageKey } from "./types";

export type RichParams = Readonly<Record<string, ReactNode | ((children: string) => ReactNode)>>;

const TOKEN = /\{(\w+)\}|<(\w+)>(.*?)<\/\2>/gs;

/**
 * A message holding elements, kept as one sentence so each language orders it freely:
 * `rich("loans.lentTo", { name: <b>{name}</b>, link: (text) => <a href="…">{text}</a> })`
 * for `"Lent to {name}. <link>See loans</link>"`. Tags do not nest; a tag's text may
 * hold string or number placeholders.
 */
export function rich(key: MessageKey, params: RichParams): ReactNode {
  const text = rawMessage(key, params.count);
  const parts: ReactNode[] = [];
  let end = 0;
  for (const match of text.matchAll(TOKEN)) {
    parts.push(text.slice(end, match.index));
    const [whole, placeholder, tag, children] = match;
    const value = params[placeholder ?? tag];
    if (typeof value === "function") parts.push(value(fill(children ?? "", params)));
    else parts.push(placeholder === undefined || value === undefined ? whole : value);
    end = match.index + whole.length;
  }
  parts.push(text.slice(end));
  return parts.map((part, index) => <Fragment key={index}>{part}</Fragment>);
}

function fill(text: string, params: RichParams): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return typeof value === "string" || typeof value === "number" ? String(value) : match;
  });
}
