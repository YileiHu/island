import Badge from "./Badge";
import { collectionColor } from "../lib/colors";

export default function CollectionLabel({ collection }: { collection: { name: string; color?: string } }) {
  return (
    <Badge className="max-w-full" palette={collectionColor(collection.color)} title={collection.name}>
      <span className="truncate">{collection.name}</span>
    </Badge>
  );
}
