import { Fragment } from "react";
import { helpImageUrl } from "./helpImages";
import { parseHelpBlocks, parseHelpInline, type HelpBlock } from "./markdownParser";

/**
 * Corps d'un article d'aide rendu en éléments React à partir du Markdown
 * (`helpMarkdown.ts`), sans HTML injecté : le texte passe par React, qui
 * l'échappe. Le titre de l'article est le `h2` de la page, ses intertitres
 * descendent en `h3` (niveaux 1 et 2 du Markdown) et `h4`.
 */
export function HelpMarkdown({ body }: { body: string }) {
  return (
    <div className="help-body" data-testid="help-article-body">
      {parseHelpBlocks(body).map((block, index) => (
        <BlockView key={index} block={block} />
      ))}
    </div>
  );
}

function BlockView({ block }: { block: HelpBlock }) {
  if (block.kind === "heading") {
    const Heading = block.level === 2 ? "h3" : "h4";
    return (
      <Heading className="help-body__heading">
        <Inline text={block.text} />
      </Heading>
    );
  }
  if (block.kind === "list") {
    const List = block.ordered ? "ol" : "ul";
    return (
      <List className="help-body__list">
        {block.items.map((item, index) => (
          <li key={index}>
            <Inline text={item} />
          </li>
        ))}
      </List>
    );
  }
  if (block.kind === "quote") {
    return (
      <blockquote className="help-body__quote">
        <Inline text={block.text} />
      </blockquote>
    );
  }
  if (block.kind === "image") {
    const url = helpImageUrl(block.file);
    return url ? <img className="help-body__image" src={url} alt={block.text} /> : null;
  }
  return (
    <p className="help-body__paragraph">
      <Inline text={block.text} />
    </p>
  );
}

function Inline({ text }: { text: string }) {
  return (
    <>
      {parseHelpInline(text).map((part, index) => {
        if (part.kind === "strong") return <strong key={index}>{part.text}</strong>;
        if (part.kind === "em") return <em key={index}>{part.text}</em>;
        if (part.kind === "code") return <code key={index}>{part.text}</code>;
        if (part.kind === "link") {
          return part.external ? (
            <a key={index} href={part.href} target="_blank" rel="noopener noreferrer">
              {part.text}
            </a>
          ) : (
            <a key={index} href={part.href}>
              {part.text}
            </a>
          );
        }
        return <Fragment key={index}>{part.text}</Fragment>;
      })}
    </>
  );
}
