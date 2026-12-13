import { useMemo, type MouseEvent } from "react";
import { renderStandaloneMarkdown } from "../../lib/standaloneMarkdown";

interface Props {
  content: string;
}

export default function GrowthMarkdown({ content }: Props) {
  const html = useMemo(() => renderStandaloneMarkdown(content), [content]);

  // All links leave the app; relative targets have no meaning in this content.
  const onClick = (event: MouseEvent<HTMLDivElement>) => {
    const anchor = (event.target as HTMLElement | null)?.closest("a");
    const href = anchor?.getAttribute("href") ?? "";
    if (!href) return;
    event.preventDefault();
    if (/^(https?:|mailto:)/i.test(href)) void window.desktop.openUrl(href);
  };

  return (
    <div
      className="markdown-preview mx-auto w-full max-w-[800px] [overflow-wrap:anywhere]"
      onClick={onClick}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
