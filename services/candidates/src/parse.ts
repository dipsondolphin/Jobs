import { inflateRawSync, inflateSync } from "node:zlib";

function decodeXml(text: string): string {
  return text.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
}

function decodePdfString(text: string): string {
  return text.replace(/\\([nrtbf()\\])/g, (_, ch) => ({ n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", "(": "(", ")": ")", "\\": "\\" } as Record<string, string>)[ch] ?? ch)
    .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
}

export function extractTxtText(buffer: Buffer): string {
  return buffer.toString("utf8");
}

/** Extract visible text from a DOCX by reading word/document.xml out of the ZIP. */
export function extractDocxText(buffer: Buffer): string {
  let eocd = -1;
  for (let cursor = buffer.length - 22; cursor >= 0; cursor--) {
    if (buffer.readUInt32LE(cursor) === 0x06054b50) {
      const centralStart = buffer.readUInt32LE(cursor + 16);
      const centralSize = buffer.readUInt32LE(cursor + 12);
      if (centralStart >= 0 && centralStart + centralSize <= buffer.length) { eocd = cursor; break; }
    }
  }
  if (eocd < 0) throw new Error("Not a DOCX file");
  const centralOffset = buffer.readUInt32LE(eocd + 16);
  const entries = buffer.readUInt16LE(eocd + 10);
  let offset = centralOffset;
  for (let index = 0; index < entries; index++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break;
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (name === "word/document.xml") {
      const localNameLength = buffer.readUInt16LE(localOffset + 26);
      const localExtraLength = buffer.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const data = buffer.subarray(dataStart, dataStart + compressedSize);
      const xml = (method === 8 ? inflateRawSync(data) : data).toString("utf8");
      return decodeXml(xml.replace(/<w:tab\/>/g, "\t").replace(/<\/w:p>/g, "\n").replace(/<[^>]+>/g, "")).replace(/\n{3,}/g, "\n\n").trim();
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error("DOCX has no document.xml");
}

/** Best-effort PDF text extraction for uncompressed and FlateDecode streams. */
export function extractPdfText(buffer: Buffer): string {
  const text: string[] = [];
  let cursor = 0;
  while (true) {
    const start = buffer.indexOf("stream", cursor);
    if (start < 0) break;
    const end = buffer.indexOf("endstream", start);
    if (end < 0) break;
    let dataStart = start + 6;
    if (buffer[dataStart] === 0x0d) dataStart++;
    if (buffer[dataStart] === 0x0a) dataStart++;
    const dict = buffer.subarray(Math.max(0, start - 300), start).toString("latin1");
    const raw = buffer.subarray(dataStart, end);
    let decoded = "";
    try { decoded = dict.includes("FlateDecode") ? inflateSync(raw).toString("latin1") : raw.toString("latin1"); }
    catch { decoded = raw.toString("latin1"); }
    for (const match of decoded.matchAll(/\(([^()\\]|\\.)*\)\s*Tj/g)) {
      text.push(decodePdfString(match[0].replace(/^\s*\(/, "").replace(/\)\s*Tj$/, "")));
    }
    for (const match of decoded.matchAll(/\[((?:[^\[\]])*)\]\s*TJ/g)) {
      for (const piece of match[1]!.matchAll(/\(([^()\\]|\\.)*\)/g)) {
        text.push(decodePdfString(piece[0].slice(1, -1)));
      }
    }
    cursor = end + 9;
  }
  return text.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function extractText(filename: string, buffer: Buffer): { text: string; format: string } {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".docx")) return { text: extractDocxText(buffer), format: "docx" };
  if (lower.endsWith(".pdf")) return { text: extractPdfText(buffer), format: "pdf" };
  if (lower.endsWith(".txt") || lower.endsWith(".md")) return { text: extractTxtText(buffer), format: "text" };
  throw new Error("Unsupported format; upload PDF, DOCX, TXT or Markdown");
}

const SKILLS = ["TypeScript", "JavaScript", "React", "Next.js", "Node.js", "Python", "Java", "Go", "Rust", "C#", "SQL", "PostgreSQL", "MySQL", "MongoDB", "Redis", "Docker", "Kubernetes", "AWS", "Azure", "GCP", "Git", "CI/CD", "Terraform", "GraphQL", "REST", "Figma", "Product Management", "Project Management", "Agile", "Scrum", "Data Analysis", "Machine Learning", "Excel", "Communication", "Leadership", "Sales", "Marketing", "Accounting", "Payroll", "Recruitment", "Customer Service", "SEO", "DevOps", "Linux", "Tailwind CSS", "Vue", "Angular", "Django", "Flask", "Spring", "Laravel", "PHP", "Ruby", "Swift", "Kotlin", "Flutter", "React Native", "Power BI", "Tableau", "SAP", "QuickBooks"];

export function extractSkills(text: string): string[] {
  const lower = text.toLowerCase();
  return SKILLS.filter((skill) => {
    const needle = skill.toLowerCase();
    return new RegExp("(^|[^a-z0-9+#.])" + needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "([^a-z0-9+#.]|$)").test(lower);
  });
}

export function detectSections(text: string): string[] {
  const lower = text.toLowerCase();
  const candidates: Array<[string, RegExp]> = [
    ["summary", /(professional summary|profile|summary|objective)/],
    ["experience", /(experience|employment history|work history)/],
    ["education", /(education|academic)/],
    ["skills", /(skills|technical skills|competencies)/],
    ["projects", /(projects|portfolio)/],
    ["certifications", /(certifications?|licences?|licenses?)/],
  ];
  return candidates.filter(([, pattern]) => pattern.test(lower)).map(([name]) => name);
}

export function summarise(text: string): string {
  const lines = text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  const paragraph = lines.find((line) => line.length > 100 && !/^(experience|education|skills)/i.test(line));
  return (paragraph ?? lines.slice(0, 4).join(" ")).slice(0, 600);
}
