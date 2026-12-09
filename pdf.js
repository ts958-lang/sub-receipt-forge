import { jsPDF } from "jspdf";
import { fmt } from "./math.js";
/* ---------- PDF ---------- */
function drawPage(doc, d, C, first, S) {
  if (!first) doc.addPage();
  const W = 612, M = 48, R = W - M; let y = 56;
  const T = (s, x, yy, o) => doc.text(String(s), x, yy, o);
  doc.setFont("helvetica", "bold").setFontSize(19).setTextColor(20); T(S.rest || "Restaurant", M, y); y += 16;
  doc.setFont("helvetica", "normal").setFontSize(9.5).setTextColor(100); if (S.addr) { T(S.addr, M, y); y += 13; }
  T("Date: " + S.date, M, y); T("Payment ref: " + (S.ref || "n/a"), R, y, { align: "right" }); y += 12;
  doc.setDrawColor(190).line(M, y, R, y); y += 26;
  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(20); T("Itemized Sub-Receipt for " + d.p.name, M, y); y += 24;
  const head = () => { doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(100); T("ITEM", M, y); T("QTY", 360, y, { align: "right" }); T("RECEIPT LINE", 450, y, { align: "right" }); T("YOUR SHARE", R, y, { align: "right" }); y += 5; doc.setDrawColor(210).line(M, y, R, y); y += 14; };
  head();
  d.lines.forEach(l => {
    if (y > 700) { doc.addPage(); y = 56; head(); }
    const label = (l.n > 1 ? "1/" + l.n + " " : "") + l.name + (l.alc ? " *" : "");
    doc.setFont("helvetica", "normal").setFontSize(10.5).setTextColor(20);
    T(doc.splitTextToSize(label, 280)[0], M, y); T(l.qty, 360, y, { align: "right" });
    T(fmt(l.line), 450, y, { align: "right" }); T(fmt(l.share), R, y, { align: "right" });
    if (l.alc) { y += 11; doc.setFont("helvetica", "italic").setFontSize(8.5).setTextColor(160, 30, 30); T("* Alcohol: NON-REIMBURSABLE", M + 8, y); }
    y += 16;
  });
  if (y > 560) { doc.addPage(); y = 56; }
  y += 4; doc.setDrawColor(190).line(300, y, R, y); y += 18;
  const row = (k, v, bold, col) => { doc.setFont("helvetica", bold ? "bold" : "normal").setFontSize(bold ? 12 : 10.5).setTextColor(col || 20); T(k, 330, y); T(v, R, y, { align: "right" }); y += bold ? 20 : 16; };
  row("Subtotal", fmt(d.sub)); row("Tax (proportional share)", fmt(d.tax)); row("Tip (proportional share)", fmt(d.tip));
  doc.line(300, y - 8, R, y - 8); y += 4; row("TOTAL DUE", fmt(d.total), true);
  y += 6; row("Non-reimbursable (alcohol, incl. tax/tip)", "-" + fmt(d.alcAll), false, d.alcAll ? [160, 30, 30] : 120);
  row("REIMBURSABLE AMOUNT", fmt(d.reimb), true);
  y = Math.max(y + 30, 690);
  doc.setDrawColor(190).line(M, y, R, y); y += 16;
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(100);
  T("Master receipt total: " + fmt(C.master) + "   |   Payment reference: " + (S.ref || "n/a"), M, y); y += 12;
  T("Tax and tip allocated in proportion to each person’s subtotal. Shared items split evenly; cents balanced so all sub-receipts sum to the master total.", M, y, { maxWidth: R - M });
}
export const slug = s => String(s).replace(/[^\w-]+/g, "_");
export function makePDF(list, C, S) {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  list.forEach((d, i) => drawPage(doc, d, C, i === 0, S)); return doc.output("blob");
}
