// One document coordinate system for SVG notes and exported canvas snapshots.
export const annotationWidth = 1000;
export const noteStyle = {fontSize: 28, lineHeight: 39.2, paddingX: 12, paddingY: 9, minWidth: 56, maxWidth: 380, radius: 8, fontFamily: 'Arial, sans-serif'};
export const noteFont = `${noteStyle.fontSize}px ${noteStyle.fontFamily}`;
export function layoutNote(text: string, measure: (text: string) => number) {
  const limit = noteStyle.maxWidth - 2 * noteStyle.paddingX;
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= limit) {line = next; continue;}
      if (line) {lines.push(line); line = '';}
      // Break long words at grapheme boundaries, retaining accents and emoji.
      for (const {segment} of new Intl.Segmenter(undefined, {granularity: 'grapheme'}).segment(word)) {
        if (line && measure(line + segment) > limit) {lines.push(line); line = '';}
        line += segment;
      }
    }
    lines.push(line);
  }
  return {lines, width: Math.max(noteStyle.minWidth, ...lines.map(measure).map(w => w + 2 * noteStyle.paddingX)), height: lines.length * noteStyle.lineHeight + 2 * noteStyle.paddingY};
}
let measuringContext: CanvasRenderingContext2D | null;
export function measureNote(text: string) {
  measuringContext ||= document.createElement('canvas').getContext('2d')!;
  measuringContext.font = noteFont;
  return layoutNote(text, value => measuringContext!.measureText(value).width);
}
