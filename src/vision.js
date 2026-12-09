import { toC, num } from "./math.js";

/* Downscale + JPEG-encode so the request stays small (serverless body limits). */
async function toJpegBase64(file, max = 1600) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

/* Swap this one function to change vision provider. The API key never touches the browser:
   the request goes to /api/parse-receipt (see api/parse-receipt.js), which returns {text}. */
export async function callVisionModel(file) {
  const image = await toJpegBase64(file);
  const r = await fetch("/api/parse-receipt", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ image })
  });
  if (!r.ok) throw new Error("server returned " + r.status);
  return (await r.json()).text;
}

export async function parseReceiptImage(file, fallbackDate) {
  const text = await callVisionModel(file);
  const m = text.match(/\{[\s\S]*\}/); if (!m) throw new Error("model returned no JSON");
  const d = JSON.parse(m[0]);
  return {
    restaurant: d.restaurant || "", address: d.address || "",
    date: /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? d.date : fallbackDate,
    items: (d.items || []).map(i => ({ name: String(i.name || "Item"), qty: num(i.qty), unit: toC(i.unit_price ?? i.price) })),
    tax: toC(d.tax), tip: toC(d.tip)
  };
}
