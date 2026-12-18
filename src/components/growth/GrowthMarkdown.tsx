import ObjectReferences from "../ObjectReferences";
import { ObjectActions } from "../../lib/useObjectActions";
import { useContext, useMemo, useRef, type MouseEvent } from "react";
import { renderStandaloneMarkdown } from "../../lib/standaloneMarkdown";

interface Props {
  content: string;
}

export default function GrowthMarkdown({ content }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const actions = useContext(ObjectActions);
  const html = useMemo(() => ({ __html: renderStandaloneMarkdown(content) }), [content]);

  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement | null)?.closest("a");
    const href = anchor?.getAttribute("href") ?? "";
    if (!href) return;
    event.preventDefault();
    if (/^island:/i.test(href)) void actions?.openTarget(href);
    else if (/^(https?:|mailto:)/i.test(href)) void window.desktop.openUrl(href);
  };

  return (
    <>
      <div ref={root}
        className="markdown-preview mx-auto w-full max-w-[800px] [overflow-wrap:anywhere]"
        onClick={onClick}
        dangerouslySetInnerHTML={html}
      />
      {actions && <ObjectReferences root={root} />}
    </>
  );
}
