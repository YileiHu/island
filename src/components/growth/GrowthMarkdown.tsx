import ObjectReferences from "../ObjectReferences";
import { ObjectActions } from "../../lib/useObjectActions";
import { useContext, useMemo, useRef, type MouseEvent } from "react";
import { renderStandaloneMarkdown } from "../../lib/standaloneMarkdown";
import { canEditMarkdownAt, markdownPointAt, type MarkdownPoint } from "../../lib/markdownCaret";
import { growthText } from "../../shared/growthText";

interface Props {
  content: string;
  onEdit: (point: MarkdownPoint) => void;
}

export default function GrowthMarkdown({ content, onEdit }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const actions = useContext(ObjectActions);
  const html = useMemo(() => ({ __html: renderStandaloneMarkdown(content) }), [content]);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const anchor = target.closest("a");
    const href = anchor?.getAttribute("href") ?? "";
    if (!href) {
      if (!canEditMarkdownAt(event.currentTarget, event.nativeEvent)) return;
      onEdit(markdownPointAt(event.currentTarget, growthText(content), event.nativeEvent));
      return;
    }
    event.preventDefault();
    if (/^island:/i.test(href)) void actions?.openTarget(href);
    else if (/^(https?:|mailto:)/i.test(href)) void window.desktop.openUrl(href);
  };

  return (
    <>
      <div ref={root}
        className="markdown-preview mx-auto w-full max-w-[800px] cursor-text [overflow-wrap:anywhere]"
        onClick={onClick}
        dangerouslySetInnerHTML={html}
      />
      {actions && <ObjectReferences root={root} />}
    </>
  );
}
