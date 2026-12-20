/** A small, safe markdown reader for the chat: paragraphs, headings, lists and code blocks. No images, no HTML. */

export type MdBlock =
  | { type: 'code'; lang: string; code: string }
  | { type: 'heading'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'paragraph'; text: string };

const FENCE = /^\s*```\s*([\w+-]*)\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*\S)\s*$/;
const BULLET = /^\s*[-*•]\s+(.*\S)\s*$/;
const NUMBER = /^\s*(\d+)[.)]\s+(.*\S)\s*$/;

export function parseMarkdown(text: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join('\n').trim() });
      paragraph = [];
    }
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = line.match(FENCE);
    if (fence) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) code.push(lines[i++]);
      blocks.push({ type: 'code', lang: fence[1] || '', code: code.join('\n').replace(/\n+$/, '') });
      if (i >= lines.length) i = lines.length - 1;
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = line.match(HEADING);
    if (heading) {
      flush();
      blocks.push({ type: 'heading', text: heading[1] });
      continue;
    }
    const bullet = line.match(BULLET);
    const number = line.match(NUMBER);
    if (bullet || number) {
      flush();
      const ordered = !!number;
      const items: string[] = [ordered ? number![2] : bullet![1]];
      while (i + 1 < lines.length) {
        const next = lines[i + 1];
        const b = next.match(BULLET);
        const n = next.match(NUMBER);
        if (ordered && n) items.push(n[2]);
        else if (!ordered && b) items.push(b[1]);
        else break;
        i++;
      }
      blocks.push({ type: 'list', ordered, items });
      continue;
    }
    paragraph.push(line);
  }
  flush();
  return blocks;
}

/** Text without code fences or markers, for copying or reading aloud. */
export function markdownToPlain(text: string): string {
  return parseMarkdown(text)
    .map((b) =>
      b.type === 'code' ? b.code : b.type === 'heading' ? b.text : b.type === 'list' ? b.items.map((x, i) => (b.ordered ? `${i + 1}. ${x}` : `• ${x}`)).join('\n') : b.text,
    )
    .join('\n\n');
}
