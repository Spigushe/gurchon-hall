import { QuestionIcon } from "@phosphor-icons/react";
import { Link } from "../../app/Link";
import { t } from "../../i18n";
import { HELP_TOPICS, type HelpTopic } from "./helpTopics";

/**
 * Lien contextuel « Aide » (Lot 19, I1) : discret, vers l'article qui concerne
 * l'écran. Il n'importe que `helpTopics.ts`, pas les articles eux-mêmes.
 */
export function HelpLink({ topic, testId }: { topic: HelpTopic; testId: string }) {
  const { article, title } = HELP_TOPICS[topic];
  return (
    <Link to={{ name: "help", article }} className="help-context" aria-label={t("help.linkLabel", { title })} data-testid={testId}>
      <QuestionIcon size={14} aria-hidden="true" />
      {t("help.title")}
    </Link>
  );
}
