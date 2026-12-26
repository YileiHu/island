import DragPreview from "../DragPreview";
import CollectionMarker from "../CollectionMarker";

export default function CollectionDragPreview({
  name,
  icon,
  color,
  count,
}: {
  name: string;
  icon?: string;
  color?: string;
  count: number;
}) {
  return (
    <DragPreview className="flex items-center gap-1.5 px-3 py-1.5">
      <span className="flex-shrink-0 text-muted">
        <CollectionMarker icon={icon} color={color} />
      </span>
      <span className="flex-1 text-body text-primary">{name}</span>
      <span className="text-caption tabular-nums text-tertiary">{count}</span>
    </DragPreview>
  );
}
