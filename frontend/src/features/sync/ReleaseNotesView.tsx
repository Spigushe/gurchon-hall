import { Fragment } from "react";
import type { ReleaseEntry } from "../../offline/core/appUpdate";
import { releaseSubtitle, releaseTitle } from "./appUpdateCopy";
import { parseInline, parseNotesBlocks, type NotesBlock } from "./releaseNotesMarkdown";
import "./releaseNotes.css";

/** Les releases qu'apporte la version qui attend, une par bloc (popup). */
export function ReleaseNotesView({ releases }: { releases: ReleaseEntry[] }) {
  return (
    <div className="release-list" data-testid="app-update-notes">
      {releases.map((release) => (
        <ReleaseBlock key={release.tag} release={release} data-testid="app-update-release" />
      ))}
    </div>
  );
}

/**
 * Une release, commune à la popup et au journal des versions : son titre
 * (étiquette et date), puis son corps rendu en éléments React à partir du
 * Markdown (`releaseNotesMarkdown.ts`), sans HTML injecté. Les titres du corps
 * descendent sous celui du bloc (`h3`) : `#` et `##` en `h4`, le reste en `h5`.
 */
export function ReleaseBlock({
  release,
  badge,
  "data-testid": testId,
}: {
  release: ReleaseEntry;
  badge?: string;
  "data-testid"?: string;
}) {
  const subtitle = releaseSubtitle(release);
  return (
    <section className="release-block" data-testid={testId}>
      <div className="release-block__head">
        <h3 className="release-block__title">{releaseTitle(release)}</h3>
        {badge && <span className="legality-tag legality-tag--legal">{badge}</span>}
      </div>
      {subtitle && <p className="release-block__subtitle">{subtitle}</p>}
      <div className="release-notes">
        {parseNotesBlocks(release.body).map((block, index) => (
          <NotesBlockView key={index} block={block} />
        ))}
      </div>
    </section>
  );
}

function NotesBlockView({ block }: { block: NotesBlock }) {
  if (block.kind === "heading") {
    const Heading = block.level <= 2 ? "h4" : "h5";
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
