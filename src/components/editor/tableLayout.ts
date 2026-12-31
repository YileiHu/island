export const MIN_TABLE_COLUMN_WIDTH = 40;
export const MAX_TABLE_COLUMN_WIDTH = 2000;
export const DEFAULT_TABLE_COLUMN_WIDTH = 120;

export function tableLayoutWidth(widths: readonly number[]): number {
  return widths.reduce((total, width) => total + width, 0);
}
