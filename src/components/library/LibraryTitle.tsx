import type { ReactNode } from "react";
import Breadcrumbs, { type Breadcrumb } from "../Breadcrumbs";

interface Props {
  title: string;
  count?: ReactNode;
  parent?: Breadcrumb;
}

export default function LibraryTitle({ title, count, parent }: Props) {
  return (
    <>
      <Breadcrumbs current={title} parents={parent ? [parent] : []} />
      {count !== undefined && <span className="shrink-0 text-caption text-tertiary tabular-nums">{count}</span>}
    </>
  );
}
