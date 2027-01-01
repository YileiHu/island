import { librarySourceIcon, type LibrarySourceKind } from "../../lib/librarySources";
import { useLibraryData } from "./LibraryDataProvider";
import { normalizePath } from "../../lib/paths";
import type { ReactNode } from "react";
import Breadcrumbs, { type Breadcrumb } from "../Breadcrumbs";

interface Props {
  kind: LibrarySourceKind;
  title: string;
  count?: ReactNode;
  parent?: Breadcrumb;
}

export default function libraryHeading(props: Props) {
  return { title: <LibraryTitle {...props} />, parent: props.parent };
}

function LibraryTitle({ kind, title, count, parent }: Props) {
  const { vaults, note } = useLibraryData();
  const vault = kind === "note" ? vaults.find(item => normalizePath(item.path) === normalizePath(note.vaultPath)) : undefined;
  return (
    <>
      <Breadcrumbs icon={librarySourceIcon(kind, vault?.icon)} current={title} parents={parent ? [parent] : []} />
      {count !== undefined && <span className="shrink-0 text-caption tabular-nums text-tertiary">{count}</span>}
    </>
  );
}
