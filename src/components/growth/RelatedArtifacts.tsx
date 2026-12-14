import { useSplitMenu } from "../../lib/workspace/useSplitMenu";
import { makeGrowthTab } from "../../lib/workspace/types";
import type { GrowthArtifact } from "../../shared/models";
import { useT } from "../../i18n";
import { growthCoverUrl } from "../../lib/growth";
import { localDateFromStamp } from "../../lib/dates";
import { Plus } from "lucide-react";
import Button from "../Button";
import ItemRow from "../ItemRow";
import GrowthSectionHeading from "./GrowthSectionHeading";
import { ARTIFACT_KIND_KEYS } from "./labels";

export default function RelatedArtifacts({ title, items, onOpen, onCreate }: {
  title: string;
  items: GrowthArtifact[];
  onOpen: (item: GrowthArtifact) => void;
  onCreate: () => void;
}) {
  const { t } = useT();
  const splitMenu = useSplitMenu();
  return (
    <section>
      <GrowthSectionHeading title={title} count={items.length}>
        <Button variant="ghost" size="xs" onClick={onCreate}>
          <Plus size={14} />{t["growth.newArtifact"]}
        </Button>
      </GrowthSectionHeading>
      {items.map((item) => (
        <ItemRow
          key={item.id}
          menuItems={splitMenu(makeGrowthTab("artifact", item.id, item.createdAt, item.title))}
          onPrimaryClick={() => onOpen(item)}
          tooltip={item.title}
          leading={item.cover && (
            <img src={growthCoverUrl(item.cover)} alt="" className="h-9 w-12 rounded-chip object-cover" />
          )}
          title={(
            <>
              <span className="block truncate font-medium">{item.title}</span>
              <span className="block truncate text-caption tabular-nums text-tertiary">
                {t[ARTIFACT_KIND_KEYS[item.kind]]} · {item.createdOn ?? localDateFromStamp(item.createdAt)}
              </span>
            </>
          )}
        />
      ))}
    </section>
  );
}
