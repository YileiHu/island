import type { GrowthState, GrowthTask, RelationOccurrence } from "./models";

type RecordItem = GrowthState["capabilities" | "challenges" | "artifacts" | "seasons"][number] | GrowthTask;
type ReferenceField = Exclude<RelationOccurrence["field"], "note" | "node">;
type FieldName = ReferenceField | "intro" | "definition" | "dates" | "insight" | "notes";

export function recordFields(item: RecordItem) {
  function field<T extends FieldName>(name: T, text: string, markdown: T extends ReferenceField ? boolean | undefined : false, summary = false, childId?: string) {
    return { uid: item.uid, field: name, text, childId, summary, searchable: true,
      format: markdown ? "markdown" : "plain", references: markdown ? name as ReferenceField : undefined };
  }
  if ("insights" in item) return [
    field("definition", item.evidenceDefinition, false, true),
    ...item.insights.map(row => field("insight", row.body, false, false, row.id)),
  ];
  if ("reflection" in item) return [
    field("description", item.description, true, true), field("body", item.body, true),
    field("reflection", item.reflection, true),
  ];
  if ("notes" in item) return [field("notes", item.notes, false, true)];
  if ("body" in item) return [field("intro", item.note, false, true), field("body", item.body, true)];
  return [field("dates", item.startDate + " – " + item.endDate, false, true)];
}
