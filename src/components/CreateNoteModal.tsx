import { libraryId } from "../lib/api";
import { useState } from "react";
import { FilePlus } from "lucide-react";
import { useT } from "../i18n";
import type { CollectionData } from "./collectionTypes";
import PromptModal from "./PromptModal";
import CollectionField from "./CollectionField";

interface Props {
  vaultPath: string;
  collections: CollectionData[];
  /** Preselects a collection so a note created while browsing a collection lands there. */
  defaultCollectionId?: string;
  defaultGroupId?: string;
  onCreated: (note: { id: number; path: string; title: string }, collectionId?: string, groupId?: string) => void;
  onClose: () => void;
}

export default function CreateNoteModal({
  vaultPath,
  collections,
  defaultCollectionId,
  defaultGroupId,
  onCreated,
  onClose,
}: Props) {
  const { t } = useT();
  const [collectionId, setCollectionId] = useState(() =>
    defaultCollectionId && collections.some((c) => c.id === defaultCollectionId) ? defaultCollectionId : "",
  );
  const [creating, setCreating] = useState(false);

  const selectedCollection = collections.find((c) => c.id === collectionId);
  const groups = selectedCollection?.groups ?? [];
  const [groupId, setGroupId] = useState(() => groups.find(group => group.id === defaultGroupId)?.id ?? "");

  const handleCollectionChange = (id: string) => {
    setCollectionId(id);
    setGroupId("");
  };

  const handleSave = async (title: string) => {
    if (creating) return;
    setCreating(true);
    try {
      const note = await window.desktop.createNote(libraryId(vaultPath), title);
      onCreated(
        { id: note.id, path: note.path, title: note.title },
        collectionId || undefined,
        groupId || undefined,
      );
    } catch {
      onClose();
    } finally {
      setCreating(false);
    }
  };

  return (
    <PromptModal
      open
      title={t["vault.newNote"]}
      icon={FilePlus}
      placeholder={t["vault.newNoteTitle"]}
      submitting={creating}
      onSubmit={handleSave}
      onClose={onClose}
    >
      <div className="mt-2">
        <CollectionField label={t["vault.newNoteCollection"]} emptyLabel={t["vault.newNoteNoCollection"]}
          value={collectionId} options={collections} onChange={handleCollectionChange} />
        {collectionId && groups.length > 0 && (
          <CollectionField label={t["vault.newNoteGroup"]} emptyLabel={t["vault.newNoteNoGroup"]}
            value={groupId} options={groups} onChange={setGroupId} noteGroup />
        )}
      </div>
    </PromptModal>
  );
}
