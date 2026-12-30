import type en from "./messages/en";

/** Plural forms, picked by `Intl.PluralRules` from the `count` parameter. */
export type PluralMessage = { one?: string; two?: string; few?: string; many?: string; other: string };
export type Message = string | PluralMessage;
export type Catalog = Readonly<Record<string, Message>>;

/** A translated namespace: exactly the keys of the English one (`tsc` fails otherwise). */
export type Translation<Reference extends Catalog> = Readonly<Record<keyof Reference, Message>>;

export type MessageSet = Readonly<Record<string, Catalog>>;

type Reference = typeof en;
type Namespace = keyof Reference & string;

/** `namespace.key`, checked against the English catalogue. */
export type MessageKey = { [N in Namespace]: `${N}.${keyof Reference[N] & string}` }[Namespace];
