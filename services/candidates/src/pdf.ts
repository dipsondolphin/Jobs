/** Minimal, dependency-free PDF writer for A4 CV exports (Helvetica core fonts). */
export interface CvLine { text: string; size?: number; bold?: boolean; gap?: number; rule?: boolean; color?: [number, number, number] }
export interface CvOptions { font?: "helvetica" | "times"; margin?: number; accent?: string }

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const DEFAULT_MARGIN = 50;

function esc(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrap(text: string, size: number, maxWidth: number): string[] {
  const maxChars = Math.max(20, Math.floor(maxWidth / (size * 0.5)));
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (candidate.length <= maxChars) current = candidate;
    else { if (current) lines.push(current); current = word; }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

export function buildCvPdf(input: CvLine[], options: CvOptions = {}): Buffer {
  const MARGIN = options.margin ?? DEFAULT_MARGIN;
  const fontPair = options.font === "times" ? { regular: "/F3", bold: "/F4" } : { regular: "/F1", bold: "/F2" };
  const pages: string[] = [];
  let ops: string[] = [];
  let y = PAGE_H - MARGIN;

  const flush = () => { pages.push(ops.join("\n")); ops = []; y = PAGE_H - MARGIN; };

  for (const line of input) {
    const size = line.size ?? 10;
    const font = line.bold ? fontPair.bold : fontPair.regular;
    for (const part of wrap(line.text, size, PAGE_W - MARGIN * 2)) {
      if (y < MARGIN + 24) flush();
      const colour = line.color ? line.color.map((c) => c.toFixed(3)).join(" ") + " rg" : "0 0 0 rg";
      ops.push("BT " + colour + " " + font + " " + size + " Tf " + MARGIN + " " + y.toFixed(2) + " Td (" + esc(part) + ") Tj ET");
      y -= size * 1.35;
    }
    if (line.rule) {
      if (y < MARGIN + 24) flush();
      ops.push("0.6 w 0.7 0.7 0.7 RG " + MARGIN + " " + (y + 3).toFixed(2) + " m " + (PAGE_W - MARGIN) + " " + (y + 3).toFixed(2) + " l S");
    }
    y -= line.gap ?? 4;
  }
  if (ops.length || pages.length === 0) flush();

  // Objects: 1 catalog, 2 pages, 3/4 fonts, then (content, page) pairs starting at 5.
  const objects: string[] = [];
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[2] = "";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
  objects[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>";
  objects[6] = "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Bold /Encoding /WinAnsiEncoding >>";

  const pageIds: number[] = [];
  pages.forEach((stream, index) => {
    const contentId = 7 + index * 2;
    const pageId = contentId + 1;
    objects[contentId] = "<< /Length " + Buffer.byteLength(stream, "utf8") + " >>\nstream\n" + stream + "\nendstream";
    objects[pageId] = "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + PAGE_W + " " + PAGE_H +
      "] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R /F4 6 0 R >> >> /Contents " + contentId + " 0 R >>";
    pageIds.push(pageId);
  });
  objects[2] = "<< /Type /Pages /Kids [" + pageIds.map((id) => id + " 0 R").join(" ") + "] /Count " + pageIds.length + " >>";

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let i = 1; i < objects.length; i++) {
    offsets[i] = Buffer.byteLength(pdf, "utf8");
    pdf += i + " 0 obj\n" + objects[i] + "\nendobj\n";
  }
  const xref = Buffer.byteLength(pdf, "utf8");
  pdf += "xref\n0 " + objects.length + "\n0000000000 65535 f \n";
  for (let i = 1; i < objects.length; i++) pdf += String(offsets[i]).padStart(10, "0") + " 00000 n \n";
  pdf += "trailer\n<< /Size " + objects.length + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n";
  return Buffer.from(pdf, "utf8");
}
