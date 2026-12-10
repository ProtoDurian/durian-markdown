// Makes the small fillable sample PDF (src/parts/pdf/media/form.pdf), by hand, with no PDF library: one A4 page, a few
// AcroForm fields (text, a multi-line text, a drop-down, two check boxes, three radio buttons). About 4 KB.
//   bun scripts/make-form-pdf.ts [out file]
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? join(import.meta.dir, "../src/parts/pdf/media/form.pdf");
const objs: string[] = [];           // object n is objs[n - 1]
const add = (body: string) => { objs.push(body); return objs.length; };
const ref = (n: number) => `${n} 0 R`;
const stream = (dict: string, data: string) => `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
const esc = (s: string) => s.replace(/[\\()]/g, "\\$&");

// fixed numbers, so the fields can point at each other
const CAT = 1, PAGES = 2, PAGE = 3, FONT = 4, CONTENT = 5, ACRO = 6;
const fields: number[] = [], annots: number[] = [];
let next = 7;
const reserve = () => next++;
const widgets: Record<number, string> = {};
const put = (n: number, body: string) => { widgets[n] = body; };

const FIELD_BOX = "/MK << /BC [0.35 0.4 0.55] /BG [0.96 0.97 1] >> /F 4 /Border [0 0 1]";
const text = (name: string, rect: number[], extra = "", tip = name) => {
  const n = reserve(); fields.push(n); annots.push(n);
  put(n, `<< /Type /Annot /Subtype /Widget /FT /Tx /T (${name}) /TU (${esc(tip)}) /Rect [${rect.join(" ")}] /P ${ref(PAGE)} /DA (/Helv 11 Tf 0 g) ${FIELD_BOX} ${extra} >>`);
};
// a check box's two looks: a ticked one (a drawn tick) and an empty one
const yesAp = reserve(), offAp = reserve();
put(yesAp, stream("/Type /XObject /Subtype /Form /BBox [0 0 16 16]", "0.1 0.2 0.5 RG 2 w 3.5 8.5 m 6.8 4 l 12.5 12.5 l S"));
put(offAp, stream("/Type /XObject /Subtype /Form /BBox [0 0 16 16]", " "));
const check = (name: string, rect: number[], tip: string) => {
  const n = reserve(); fields.push(n); annots.push(n);
  put(n, `<< /Type /Annot /Subtype /Widget /FT /Btn /T (${name}) /TU (${esc(tip)}) /Rect [${rect.join(" ")}] /P ${ref(PAGE)} /V /Off /AS /Off /AP << /N << /Yes ${ref(yesAp)} /Off ${ref(offAp)} >> >> ${FIELD_BOX} >>`);
};
const dotAp = reserve();
put(dotAp, stream("/Type /XObject /Subtype /Form /BBox [0 0 16 16]", "0.1 0.2 0.5 rg 8 4 m 10.2 4 12 5.8 12 8 c 12 10.2 10.2 12 8 12 c 5.8 12 4 10.2 4 8 c 4 5.8 5.8 4 8 4 c f"));
const radioGroup = (name: string, items: [string, number[]][]) => {
  const g = reserve(); fields.push(g); const kids: number[] = [];
  for (const [v, rect] of items) {
    const k = reserve(); kids.push(k); annots.push(k);
    put(k, `<< /Type /Annot /Subtype /Widget /Parent ${ref(g)} /Rect [${rect.join(" ")}] /P ${ref(PAGE)} /AS /Off /AP << /N << /${v} ${ref(dotAp)} /Off ${ref(offAp)} >> >> /MK << /BC [0.35 0.4 0.55] /BG [0.96 0.97 1] >> /F 4 >>`);
  }
  put(g, `<< /FT /Btn /Ff 49152 /T (${name}) /V /Off /Kids [${kids.map(ref).join(" ")}] >>`);
};

// the page: A4, 595 x 842
text("name", [150, 690, 540, 712], "", "Your name");
text("date", [150, 655, 330, 677], "", "Today's date");
const combo = reserve(); fields.push(combo); annots.push(combo);
put(combo, `<< /Type /Annot /Subtype /Widget /FT /Ch /Ff 131072 /T (team) /TU (Your team) /Rect [150 620 330 642] /P ${ref(PAGE)} /DA (/Helv 11 Tf 0 g) /Opt [(Design) (Engineering) (Support) (Other)] ${FIELD_BOX} >>`);
radioGroup("size", [["Small", [150, 585, 166, 601]], ["Medium", [260, 585, 276, 601]], ["Large", [370, 585, 386, 601]]]);
check("agree", [150, 550, 166, 566], "I agree");
check("news", [150, 520, 166, 536], "Send me the news");
text("comments", [60, 380, 540, 480], "/Ff 4096", "Comments");

const content = [
  "BT /Helv 22 Tf 60 780 Td 0.08 0.1 0.2 rg (Visitor form) Tj ET",
  "BT /Helv 11 Tf 60 750 Td 0.3 0.33 0.4 rg 14 TL (Fill the boxes, tick a check box, pick a size.) Tj T* (Select any words to highlight them. Your edits stay in this browser until you press Reset.) Tj ET",
  "BT /Helv 11 Tf 0.1 0.1 0.15 rg 60 696 Td (Name) Tj 0 -35 Td (Date) Tj 0 -35 Td (Team) Tj 0 -35 Td (Size) Tj ET",
  "BT /Helv 10 Tf 0.1 0.1 0.15 rg 170 589 Td (Small) Tj 110 0 Td (Medium) Tj 110 0 Td (Large) Tj ET",
  "BT /Helv 11 Tf 0.1 0.1 0.15 rg 176 554 Td (I agree to the visiting rules.) Tj 0 -30 Td (Send me the news.) Tj ET",
  "BT /Helv 11 Tf 0.1 0.1 0.15 rg 60 490 Td (Comments) Tj ET",
  "BT /Helv 9 Tf 0.4 0.4 0.45 rg 60 330 Td (A sample made for the DurianMarkdown format page.) Tj ET",
].join("\n");

add(`<< /Type /Catalog /Pages ${ref(PAGES)} /AcroForm ${ref(ACRO)} >>`);
add(`<< /Type /Pages /Kids [${ref(PAGE)}] /Count 1 >>`);
add(`<< /Type /Page /Parent ${ref(PAGES)} /MediaBox [0 0 595 842] /Resources << /Font << /Helv ${ref(FONT)} >> >> /Contents ${ref(CONTENT)} /Annots [ANNOTS] >>`);
add(`<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>`);
add(stream("", content));
add(`<< /Fields [FIELDS] /DA (/Helv 0 Tf 0 g) /DR << /Font << /Helv ${ref(FONT)} >> >> /NeedAppearances true >>`);
while (objs.length < next - 1) add("null");
for (const [n, body] of Object.entries(widgets)) objs[+n - 1] = body;
objs[PAGE - 1] = objs[PAGE - 1].replace("ANNOTS", annots.map(ref).join(" "));
objs[ACRO - 1] = objs[ACRO - 1].replace("FIELDS", fields.map(ref).join(" "));

let pdf = "%PDF-1.7\n"; const offsets: number[] = [];
objs.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
const xref = pdf.length;
pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
pdf += `trailer\n<< /Size ${objs.length + 1} /Root ${ref(CAT)} >>\nstartxref\n${xref}\n%%EOF\n`;
writeFileSync(out, Buffer.from(pdf, "latin1"));
console.log(`${out}: ${pdf.length} bytes, ${fields.length} fields`);
