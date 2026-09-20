export type SheetSnap = 'collapsed' | 'partial' | 'expanded';
export const sheetRatio: Record<SheetSnap, number> = {collapsed: 0, partial: .4, expanded: .8};
export function translationLayout(width: number, height: number): 'sheet' | 'side' {
  return width >= 900 || (width >= 760 && height < 520) ? 'side' : 'sheet';
}
export function snapSheet(height: number, available: number, velocity = 0): SheetSnap {
  // Project a short flick in its direction, then settle at the nearest detent.
  const projected = Math.max(0, Math.min(available * .8, height + velocity * 160));
  if (projected < available * .2) return 'collapsed';
  return projected < available * .6 ? 'partial' : 'expanded';
}
export function captionTail(text: string, max = 110): string {
  const compact = text.replace(/\s+/g, ' ').trim();
  if (compact.length <= max) return compact;
  const tail = compact.slice(-max);
  const boundary = tail.indexOf(' ');
  return '…' + (boundary >= 0 && boundary < 24 ? tail.slice(boundary + 1) : tail);
}
