import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  FileText,
  Frame,
  Image as ImageIcon,
  Link2,
  Plus,
  type LucideIcon,
} from "lucide-react";
import { useT } from "../../i18n";
import { useToast } from "../../lib/toast";
import { normalizeTargetUrl } from "../../lib/canvas/targets";
import Button from "../Button";
import DashedCard from "../DashedCard";
import Input from "../Input";
import ItemRow from "../ItemRow";
import Modal from "../Modal";
import SearchInput from "../SearchInput";
import SegmentedToggle from "../SegmentedToggle";
import Spinner from "../Spinner";
import { serializeEmbedSpec } from "../embeds/model";
import { imagePathFor } from "./imagePath";

type InsertKind = "image" | "canvas" | "note" | "pdf" | "link";

/** Image picker and list empty/loading surfaces share the same footprint. */
const EMPTY_HEIGHT = "min-h-32";
const EMPTY_BODY = `flex ${EMPTY_HEIGHT} w-full flex-col items-center justify-center gap-2 px-4 py-6 text-center text-caption`;

interface Props {
  vaultPath: string;
  notePath: string;
  /** Diary stores have no note index or canvas folder; hide those targets. */
  isDiary?: boolean;
  onInsert: (syntax: string) => void;
  onClose: () => void;
}

interface Item {
  key: string;
  target: string;
  title: string;
  hint: string;
}

function vaultRelative(filePath: string, vaultPath: string): string {
  const norm = (p: string) => p.replace(/\\/g, "/").replace(/\/+$/, "");
  const file = norm(filePath);
  const vault = norm(vaultPath);
  if (file.toLowerCase().startsWith(vault.toLowerCase() + "/")) {
    return file.slice(vault.length + 1);
  }
  return file;
}

export default function InsertModal({
  vaultPath,
  notePath,
  isDiary = false,
  onInsert,
  onClose,
}: Props) {
  const { t } = useT();
  const showToast = useToast();
  const [kind, setKind] = useState<InsertKind>("image");
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Item[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picking, setPicking] = useState(false);
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");

  const kindOptions = useMemo(() => {
    const options: { value: InsertKind; label: string; icon: LucideIcon }[] = [
      { value: "image", label: t["insert.image"], icon: ImageIcon },
      { value: "canvas", label: t["insert.canvas"], icon: Frame },
      { value: "note", label: t["insert.note"], icon: FileText },
      { value: "pdf", label: t["insert.pdf"], icon: BookOpen },
      { value: "link", label: t["insert.link"], icon: Link2 },
    ];
    return isDiary
      ? options.filter((option) => option.value !== "canvas" && option.value !== "note")
      : options;
  }, [isDiary, t]);

  // A diary store cannot provide notes or canvases; fall back if the kind was
  // carried over from a non-diary editor.
  useEffect(() => {
    if (isDiary && (kind === "canvas" || kind === "note")) setKind("image");
  }, [isDiary, kind]);

  useEffect(() => {
    setQuery("");
  }, [kind]);

  useEffect(() => {
    if (kind !== "canvas" && kind !== "note" && kind !== "pdf") return;
    let cancelled = false;
    setItems(null);
    setFailed(false);
    const load = async (): Promise<Item[]> => {
      if (kind === "pdf") {
        // PDFs live in their own repo; the embed target is the repo-relative path.
        const rows = await window.desktop.listPdfs();
        return rows.map((doc) => ({
          key: `${doc.repoPath}|${doc.relPath}`,
          target: doc.relPath,
          title: doc.title,
          hint: doc.relPath,
        }));
      }
      const rows = kind === "canvas"
        ? await window.desktop.listCanvases(vaultPath)
        : await window.desktop.getNoteList(vaultPath);
      return rows.map((item) => {
        const rel = vaultRelative(item.path, vaultPath);
        return { key: item.path, target: rel, title: item.title, hint: rel };
      });
    };
    void load()
      .then((next) => {
        if (!cancelled) setItems(next);
      })
      .catch(() => {
        if (!cancelled) {
          setItems([]);
          setFailed(true);
        }
      });
    return () => { cancelled = true; };
  }, [kind, vaultPath]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!items) return null;
    if (!q) return items;
    return items.filter((item) =>
      item.title.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q));
  }, [items, query]);

  const insert = (syntax: string) => {
    onInsert(syntax);
    onClose();
  };

  const pickImage = async () => {
    if (picking) return;
    setPicking(true);
    try {
      const ref = await window.desktop.pickAttachment(vaultPath);
      if (!ref) return;
      const target = await imagePathFor(ref, vaultPath, notePath);
      insert(`![[${serializeEmbedSpec({ kind: "image", target, size: null })}]]`);
    } catch {
      showToast(t["insert.pickImageFailed"], "error");
    } finally {
      setPicking(false);
    }
  };

  const normalizedUrl = normalizeTargetUrl(url);

  const insertLink = () => {
    if (!normalizedUrl) return;
    insert(`![[${serializeEmbedSpec({ kind: "link", target: normalizedUrl, label: label.trim() || undefined, size: null })}]]`);
  };

  const body = (() => {
    if (kind === "image") {
      return (
        <DashedCard
          onClick={() => {
            if (!picking) void pickImage();
          }}
          label={t["insert.pickImage"]}
          className={`${EMPTY_BODY} text-faint transition-colors hover:text-secondary ${
            picking ? "opacity-60" : ""
          }`}
        >
          {picking ? <Spinner size={20} /> : <ImageIcon size={22} />}
          <span className="text-caption">{t["insert.pickImage"]}</span>
        </DashedCard>
      );
    }

    if (kind === "link") {
      return (
        <div className="flex flex-col gap-3">
          <Input
            autoFocus
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={t["insert.urlPlaceholder"]}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                insertLink();
              }
            }}
          />
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder={t["insert.labelPlaceholder"]}
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                insertLink();
              }
            }}
          />
          {url.trim() && !normalizedUrl && (
            <p className="text-caption text-muted">{t["insert.invalidUrl"]}</p>
          )}
        </div>
      );
    }

    return (
      <div className="flex flex-col gap-3">
        <SearchInput value={query} onChange={setQuery} placeholder={t["insert.search"]} />
        {!filtered ? (
          <div className={`flex ${EMPTY_HEIGHT} items-center justify-center rounded-control border border-line/50 bg-elevated/40 py-8 text-muted`}>
            <Spinner size={16} />
          </div>
        ) : filtered.length === 0 ? (
          <DashedCard className={`${EMPTY_BODY} text-faint`}>
            {failed ? t["insert.loadFailed"] : t["insert.empty"]}
          </DashedCard>
        ) : (
          <div className="max-h-72 overflow-y-auto rounded-control border border-line/50 bg-elevated/40 p-1">
            {filtered.map((item) => (
              <ItemRow
                key={item.key}
                tooltip={item.hint}
                onPrimaryClick={() => {
                  insert(`![[${serializeEmbedSpec({ kind, target: item.target, size: null })}]]`);
                }}
                title={item.title}
                meta={
                  <span className="min-w-0 max-w-[45%] truncate text-caption text-faint">
                    {item.hint}
                  </span>
                }
              />
            ))}
          </div>
        )}
      </div>
    );
  })();

  return (
    <Modal
      open
      onClose={onClose}
      title={t["insert.title"]}
      icon={Plus}
      size="md"
      footer={(
        <>
          {kind === "link" && (
            <Button variant="primary" size="sm" onClick={insertLink} disabled={!normalizedUrl}>
              {t["insert.confirm"]}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onClose}>
            {t["insert.cancel"]}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <SegmentedToggle
          value={kind}
          onChange={setKind}
          stretch
          options={kindOptions}
        />
        {body}
      </div>
    </Modal>
  );
}
