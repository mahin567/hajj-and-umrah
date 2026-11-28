// Builds the Umrah quotation PDF in the visitor's browser (nothing is uploaded). jsPDF is loaded only when the button is pressed.
// The built-in PDF fonts have no Bangla taka sign, so amounts are written as "BDT 1,25,000" in the PDF.
import { API, PHONE_DISPLAY, ADDRESS } from "@/config";
import { fetchLicence } from "@/lib/trust";

const AGENCY = "Own The World – Hajj & Umrah";
const bdt = (n) => `BDT ${Math.round(n).toLocaleString("en-IN")}`;
const OK = /[ -~ -ÿ–—‘’“”•…]/;
const clean = (t) => String(t ?? "").replace(/৳\s?/g, "BDT ").replace(/↔/g, "-").replace(/\s+/g, " ").split("").filter((c) => OK.test(c)).join("").trim();

/** `q` = { name, people:[[label,value]...], lines:[{group,label,detail,amount}], sub, service, cont, total, perPerson, serviceChargePct, contingencyPct } */
export async function makeQuotation(q) {
  const LICENCE = await fetchLicence();
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const W = 210, M = 16, R = W - M, BOTTOM = 280;
  let y = 0;
  const navy = [20, 49, 84], grey = [100, 110, 120];
  const need = (h) => { if (y + h > BOTTOM) { doc.addPage(); y = M; } };
  const text = (t, x, size, style = "normal", color = [30, 30, 30], opt) => { doc.setFont("helvetica", style); doc.setFontSize(size); doc.setTextColor(...color); doc.text(clean(t), x, y, opt); };

  // Header band
  doc.setFillColor(...navy); doc.rect(0, 0, W, 30, "F");
  y = 14; text(AGENCY, M, 17, "bold", [255, 255, 255]);
  y = 22; text("Umrah quotation (estimate)", M, 10.5, "normal", [220, 230, 240]);
  const now = new Date();
  const ref = `UQ-${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}`;
  y = 14; text(`Ref: ${ref}`, R, 9.5, "normal", [255, 255, 255], { align: "right" });
  y = 22; text(`Date: ${now.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`, R, 9.5, "normal", [220, 230, 240], { align: "right" });

  y = 42;
  if (q.name) { text("Prepared for", M, 9, "normal", grey); y += 5.5; text(q.name, M, 13, "bold", navy); y += 9; }
  // Travel summary
  text("Your trip", M, 11, "bold", navy); y += 2; doc.setDrawColor(200, 210, 220); doc.line(M, y, R, y); y += 5.5;
  for (const [k, v] of q.people) { text(k, M, 9.5, "normal", grey); text(v, M + 52, 9.5, "normal"); y += 5.2; }
  y += 4;

  // Itemised costs
  const groups = [...new Set(q.lines.map((l) => l.group))];
  text("Costs", M, 11, "bold", navy); y += 2; doc.line(M, y, R, y); y += 6;
  for (const g of groups) {
    need(16); text(g, M, 9, "bold", [60, 120, 150]); y += 5.2;
    for (const l of q.lines.filter((x) => x.group === g)) {
      const label = doc.splitTextToSize(clean(l.label), 118), detail = doc.splitTextToSize(clean(l.detail), 118);
      need(label.length * 4.6 + detail.length * 4 + 3);
      const top = y;
      doc.setFont("helvetica", "bold"); doc.setFontSize(9.5); doc.setTextColor(30, 30, 30); doc.text(label, M, y); y += label.length * 4.6;
      doc.setFont("helvetica", "normal"); doc.setFontSize(8.2); doc.setTextColor(...grey); doc.text(detail, M, y - 0.4); y += detail.length * 3.9;
      doc.setFont("helvetica", "normal"); doc.setFontSize(9.5); doc.setTextColor(30, 30, 30); doc.text(bdt(l.amount), R, top, { align: "right" });
      y += 2.2;
    }
    y += 2.5;
  }

  // Totals
  need(46); y += 1; doc.setDrawColor(...navy); doc.line(M, y, R, y); y += 6;
  const row = (k, v, bold) => { text(k, M, bold ? 11 : 9.5, bold ? "bold" : "normal", bold ? navy : [60, 60, 60]); text(v, R, bold ? 11 : 9.5, bold ? "bold" : "normal", bold ? navy : [60, 60, 60], { align: "right" }); y += bold ? 7 : 5.6; };
  row("Subtotal", bdt(q.sub));
  row(`Service charge (${q.serviceChargePct}%)`, bdt(q.service));
  row(`Price-change buffer (${q.contingencyPct}%)`, bdt(q.cont));
  y += 1; doc.setFillColor(232, 242, 248); doc.rect(M - 2, y - 5, R - M + 4, 15, "F");
  text("Estimated total for the group", M, 11.5, "bold", navy); text(bdt(q.total), R, 13.5, "bold", navy, { align: "right" }); y += 6.5;
  text(`About ${bdt(q.perPerson)} per person`, M, 9, "normal", grey); y += 14;

  // Notes + contact
  need(40);
  const notes = ["This is an estimate, not a confirmed price. Flights, hotels and exchange rates change.",
    "You receive a written, confirmed quotation from our team before any payment is taken.",
    "Items without a published price are not included in this estimate."];
  for (const n of notes) { const w = doc.splitTextToSize(`•  ${clean(n)}`, R - M); doc.setFont("helvetica", "normal"); doc.setFontSize(8.8); doc.setTextColor(...grey); doc.text(w, M, y); y += w.length * 4.2 + 1; }
  y += 4; need(24);
  text(AGENCY, M, 10, "bold", navy); y += 5; text(ADDRESS, M, 8.8, "normal", grey); y += 4.4; text(`Phone / WhatsApp: ${PHONE_DISPLAY}`, M, 8.8, "normal", grey); y += 4.4;
  if (LICENCE.number) text(`Licence: ${LICENCE.number}${LICENCE.authority ? `, ${LICENCE.authority}` : ""}`, M, 8.8, "normal", grey);

  // Page numbers
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.setTextColor(150, 150, 150); doc.text(`${ref} · Page ${i} of ${pages}`, W / 2, 290, { align: "center" }); }
  return { blob: doc.output("blob"), ref, filename: `Umrah-quotation-${ref}.pdf` };
}

const saveBlob = ({ blob, filename }) => {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

export async function downloadQuotation(q) { const r = await makeQuotation(q); saveBlob(r); return r.ref; }

/** Send the quotation PDF to the office together with the visitor's name and phone. Staff get it in the admin Inbox (and on the company
 *  WhatsApp when the server is set up for that). Returns { ok, status, error }. */
export async function sendQuotationToOffice(q, { name, phone, message, website }) {
  const r = await makeQuotation(q);
  const form = new FormData();
  form.append("name", name); form.append("phone", phone); form.append("ref", r.ref); form.append("message", message || ""); form.append("website", website || "");
  form.append("pdf", new File([r.blob], r.filename, { type: "application/pdf" }));
  try {
    const res = await fetch(`${API}/quotations/`, { method: "POST", credentials: "omit", headers: { Accept: "application/json" }, body: form });
    let data = null; try { data = await res.json(); } catch { /* empty */ }
    const first = data && typeof data === "object" ? Object.values(data).flat()[0] : "";
    return { ok: res.ok, status: res.status, ref: r.ref, error: typeof first === "string" ? first.slice(0, 200) : "" };
  } catch { return { ok: false, status: 0, ref: r.ref, error: "" }; }
}
