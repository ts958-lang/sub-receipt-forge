import "./style.css";
import { ALC, fmt, toC, num, lineC, sumA, calc } from "./math.js";
import { makePDF, slug } from "./pdf.js";
import { parseReceiptImage } from "./vision.js";
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let uid = 1; const nid = () => uid++;
/* ---------- state ---------- */
const S = { rest: "", addr: "", date: new Date().toISOString().slice(0, 10), ref: "", items: [], people: [], tax: 0, tip: 0, status: "", thumb: "", newName: "" };

function loadSample() {
  const P = ["Alex", "Jordan", "Sam"].map(name => ({ id: nid(), name }));
  const [a, j, s] = P.map(p => p.id), all = [a, j, s];
  const mk = (name, qty, unit, assigned) => ({ id: nid(), name, qty, unit: Math.round(unit * 100), alcohol: ALC.test(name), assigned });
  Object.assign(S, {
    rest: "The Gilded Fig Kitchen & Bar", addr: "482 Larkin Street, Brooklyn, NY 11201", date: "2026-12-05", ref: "Check #4417 / Visa ending 4821",
    people: P, status: "Sample receipt loaded. Tweak anything below.", thumb: "",
    items: [
      mk("Burrata & Heirloom Tomato (shared)", 1, 16, all), mk("Crispy Calamari (shared)", 1, 15, all),
      mk("Truffle Fries (shared)", 1, 11, [a, j]), mk("Grilled Salmon", 1, 29, [a]),
      mk("12oz Ribeye", 1, 46, [j]), mk("Wild Mushroom Risotto", 1, 24, [s]),
      mk("Hazy IPA", 2, 8, [a]), mk("Spicy Margarita", 1, 14, [j]),
      mk("Pinot Noir (glass)", 2, 13, [s]), mk("Sparkling Water", 1, 6, [s]),
      mk("Chocolate Lava Cake (shared)", 1, 13, all)
    ]
  });
  const sub = sumA(S.items.map(lineC));
  S.tax = Math.round(sub * 0.08875); S.tip = Math.round(sub * 0.20);
}

async function handleUpload(file) {
  if (!file) return;
  S.thumb = URL.createObjectURL(file); S.status = "Reading receipt…"; render();
  try {
    const d = await parseReceiptImage(file, S.date);
    Object.assign(S, { rest: d.restaurant, addr: d.address, date: d.date, tax: d.tax, tip: d.tip });
    S.items = d.items.map(i => ({ id: nid(), name: i.name, qty: i.qty, unit: i.unit, alcohol: ALC.test(i.name), assigned: [] }));
    S.status = "Parsed " + S.items.length + " items. Please verify them in the table below.";
  } catch (e) {
    S.status = "Couldn’t auto-read this image (" + e.message + "). Enter the items manually below, or load the sample.";
    if (!S.items.length) S.items.push({ id: nid(), name: "", qty: 1, unit: 0, alcohol: false, assigned: [] });
  }
  render();
}

function toast(msg) { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove("show"), 3500); }
function save(blob, filename) {
  const url = URL.createObjectURL(blob), a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000); toast("Saved " + filename);
}
function download(pid) {
  const C = calc(S);
  if (pid === "all") { if (!C.list.length) return toast("Add people first."); return save(makePDF(C.list, C), "SubReceipts_" + slug(S.rest) + "_" + S.date + ".pdf"); }
  const d = C.list.find(x => x.p.id === pid); if (!d) return;
  if (!d.lines.length) return toast(d.p.name + " has no items assigned yet.");
  save(makePDF([d], C, S), "SubReceipt_" + slug(d.p.name) + "_" + S.date + ".pdf");
}

/* ---------- render ---------- */
function itemHTML(it) {
  const n = it.assigned.filter(id => S.people.some(p => p.id === id)).length;
  const picks = S.people.map(p => `<button class="pick ${it.assigned.includes(p.id) ? "on" : ""}" data-act="pick" data-id="${it.id}" data-p="${p.id}">${esc(p.name)}</button>`).join("");
  return `<div class="item">
    <div class="ihead">
      <input type="text" data-id="${it.id}" data-f="name" value="${esc(it.name)}" placeholder="Item name" aria-label="Item name">
      <input type="number" min="1" step="1" data-id="${it.id}" data-f="qty" value="${it.qty}" aria-label="Quantity">
      <input type="number" min="0" step="0.01" data-id="${it.id}" data-f="unit" value="${(it.unit / 100).toFixed(2)}" aria-label="Unit price">
      <button class="ghost" data-act="del" data-id="${it.id}" aria-label="Remove item">✕</button>
    </div>
    <div class="assign">${picks || '<span class="empty">Add people in step 2 to assign.</span>'}
      ${S.people.length > 1 ? `<button class="pick" data-act="all" data-id="${it.id}">Everyone</button>` : ""}
      ${n > 1 ? `<span class="badge b-split">Split ${n} ways</span>` : ""}
      ${S.people.length && n === 0 ? '<span class="badge b-un">Unassigned</span>' : ""}
      ${it.alcohol ? '<span class="badge b-alc">Alcohol</span>' : ""}
      <label class="tog"><input type="checkbox" data-id="${it.id}" data-f="alcohol" ${it.alcohol ? "checked" : ""}> Alcohol / non-reimbursable</label>
      <span style="font-weight:600">${fmt(lineC(it))}</span>
    </div></div>`;
}
function render() {
  const C = calc(S), app = document.getElementById("app");
  const peopleChips = S.people.map(p => `<span class="chip">${esc(p.name)}<button data-act="rmp" data-p="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></span>`).join("") || '<span class="empty">No one yet.</span>';
  const cards = C.list.map(d => `<div class="pc"><h3>${esc(d.p.name)}<span>${fmt(d.total)}</span></h3>
    <ul>${d.lines.map(l => `<li><span>${l.n > 1 ? "1/" + l.n + " " : ""}${esc(l.name)} ${l.alc ? '<span class="badge b-alc">alc</span>' : ""}</span><span>${fmt(l.share)}</span></li>`).join("") || '<li>No items assigned</li>'}</ul>
    <div class="ln m"><span>Subtotal</span><span>${fmt(d.sub)}</span></div>
    <div class="ln m"><span>Tax share</span><span>${fmt(d.tax)}</span></div>
    <div class="ln m"><span>Tip share</span><span>${fmt(d.tip)}</span></div>
    <div class="ln t"><span>Total</span><span>${fmt(d.total)}</span></div>
    ${d.alcAll ? `<div class="ln m"><span>Non-reimbursable</span><span>-${fmt(d.alcAll)}</span></div><div class="ln"><span>Reimbursable</span><span>${fmt(d.reimb)}</span></div>` : ""}
    <button class="pri" style="width:100%;margin-top:10px" data-act="pdf" data-p="${d.p.id}">Download PDF</button></div>`).join("");
  const diff = C.got - C.master;
  app.innerHTML = `
  <section class="card"><div class="step"><b>1</b>Receipt</div>
    <div class="row">
      <button class="pri" data-act="sample">Load Sample Receipt</button>
      <label class="drop">Or upload a photo: <input type="file" id="file" accept="image/*"></label>
      ${S.thumb ? `<img class="thumb" src="${esc(S.thumb)}" alt="Uploaded receipt">` : ""}
    </div>
    ${S.status ? `<div class="status">${esc(S.status)}</div>` : ""}
    <div class="grid2">
      <label class="f">Restaurant<input type="text" data-g="rest" value="${esc(S.rest)}"></label>
      <label class="f">Address<input type="text" data-g="addr" value="${esc(S.addr)}"></label>
      <label class="f">Date<input type="date" data-g="date" value="${esc(S.date)}"></label>
      <label class="f">Payment reference<input type="text" data-g="ref" value="${esc(S.ref)}" placeholder="Check #, card last 4…"></label>
    </div></section>
  <section class="card"><div class="step"><b>2</b>People at the table</div>
    <div class="row" style="margin-bottom:12px">${peopleChips}</div>
    <div class="row"><input type="text" id="pname" style="max-width:240px" placeholder="Add a name, press Enter" value="${esc(S.newName)}"><button data-act="addp">Add person</button></div></section>
  <section class="card"><div class="step"><b>3</b>Items &amp; assignment</div>
    <div class="empty" style="margin-bottom:4px">Tap names to assign. Select several to split an item evenly. Columns: name, qty, unit price.</div>
    ${S.items.map(itemHTML).join("") || '<div class="empty">No items yet. Load the sample or add one.</div>'}
    <div class="row" style="margin-top:10px"><button data-act="additem">+ Add item</button></div>
    <div class="sum">
      <label class="f">Items subtotal<input type="text" value="${fmt(C.itemsSub)}" disabled></label>
      <label class="f">Tax ($)<input type="number" min="0" step="0.01" data-g="tax" value="${(S.tax / 100).toFixed(2)}"></label>
      <label class="f">Tip ($)<input type="number" min="0" step="0.01" data-g="tip" value="${(S.tip / 100).toFixed(2)}"></label>
    </div>
    <div class="row" style="margin-top:10px"><span class="empty">Quick tip:</span>${[15, 18, 20].map(p => `<button data-act="tip" data-pct="${p}">${p}%</button>`).join("")}</div></section>
  <section class="card"><div class="step"><b>4</b>Verify &amp; export</div>
    <div class="recon ${C.ok ? "ok" : "bad"}">${C.ok ? "✓ Reconciled to the cent" : "⚠ Doesn’t reconcile yet"}
      <small>Sub-receipts total ${fmt(C.got)} vs master receipt ${fmt(C.master)} (${fmt(C.itemsSub)} + ${fmt(S.tax)} tax + ${fmt(S.tip)} tip)${C.unassigned ? ` &mdash; ${fmt(C.unassigned)} of items unassigned` : diff ? ` &mdash; off by ${fmt(diff)}` : ""}${!S.people.length ? " &mdash; add people first" : ""}</small></div>
    <div class="people">${cards}</div>
    <div class="row" style="margin-top:14px"><button class="pri" data-act="pdf" data-p="all" ${C.list.length ? "" : "disabled"}>Download All (one combined PDF)</button></div></section>`;
  const f = document.getElementById("file"); if (f) f.onchange = () => handleUpload(f.files[0]);
}

/* ---------- events ---------- */
function addPerson() {
  const el = document.getElementById("pname"), name = el.value.trim(); if (!name) return;
  S.people.push({ id: nid(), name }); S.newName = ""; render(); document.getElementById("pname").focus();
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const a = b.dataset.act, id = +b.dataset.id, p = +b.dataset.p, it = S.items.find(x => x.id === id);
  if (a === "sample") loadSample();
  else if (a === "addp") return addPerson();
  else if (a === "rmp") { S.people = S.people.filter(x => x.id !== p); S.items.forEach(i => i.assigned = i.assigned.filter(x => x !== p)); }
  else if (a === "pick") it.assigned = it.assigned.includes(p) ? it.assigned.filter(x => x !== p) : [...it.assigned, p];
  else if (a === "all") it.assigned = S.people.map(x => x.id);
  else if (a === "del") S.items = S.items.filter(x => x.id !== id);
  else if (a === "additem") S.items.push({ id: nid(), name: "", qty: 1, unit: 0, alcohol: false, assigned: [] });
  else if (a === "tip") S.tip = Math.round(sumA(S.items.map(lineC)) * (+b.dataset.pct) / 100);
  else if (a === "pdf") return download(b.dataset.p === "all" ? "all" : p);
  render();
});
document.addEventListener("change", e => {
  const t = e.target, id = +t.dataset.id, it = S.items.find(x => x.id === id);
  if (t.dataset.g) { const g = t.dataset.g; S[g] = (g === "tax" || g === "tip") ? toC(t.value) : t.value; }
  else if (it && t.dataset.f) {
    const f = t.dataset.f;
    if (f === "name") { it.name = t.value; it.alcohol = ALC.test(t.value); }
    else if (f === "qty") it.qty = num(t.value);
    else if (f === "unit") it.unit = toC(t.value);
    else if (f === "alcohol") it.alcohol = t.checked;
  } else return;
  render();
});
document.addEventListener("input", e => { if (e.target.id === "pname") S.newName = e.target.value; });
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "pname") { e.preventDefault(); addPerson(); } });
render();
