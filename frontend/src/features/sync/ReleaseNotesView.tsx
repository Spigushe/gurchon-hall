import { Fragment } from "react";
import { parseInline, parseNotesBlocks, type NotesBlock } from "./releaseNotesMarkdown";

/**
 * Corps d'une release GitHub, rendu en éléments React à partir du Markdown
 * (`releaseNotesMarkdown.ts`), sans HTML injecté. Les titres de la release
 * descendent sous le titre de la popup (`h2`) : `#` et `##` en `h3`, le reste
 * en `h4`.
 */
export function ReleaseNotesView({ body }: { body: string }) {
  return (
    <div className="release-notes" data-testid="app-update-notes">
      {parseNotesBlocks(body).map((block, index) => (
        <NotesBlockView key={index} block={block} />
      ))}
    </div>
  );
}

function NotesBlockView({ block }: { block: NotesBlock }) {
  if (block.kind === "heading") {
    const Heading = block.level <= 2 ? "h3" : "h4";
    return (
      <Heading className="release-notes__heading">
        <Inline text={block.text} />
      </Heading>
    );
  }
  if (block.kind === "list") {
    const List = block.ordered ? "ol" : "ul";
    return (
      <List className="release-notes__list">
        {block.items.map((item, index) => (
          <li key={index}>
            <Inline text={item} />
          </li>
        ))}
      </List>
    );
  }
  return (
    <p className="release-notes__paragraph">
      <Inline text={block.text} />
    </p>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, index) => {
        if (part.kind === "strong") return <strong key={index}>{part.text}</strong>;
        if (part.kind === "code") return <code key={index}>{part.text}</code>;
        if (part.kind === "link") {
          return (
            <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
              {part.text}
            </a>
          );
        }
        return <Fragment key={index}>{part.text}</Fragment>;
      })}
    </>
  );
}
