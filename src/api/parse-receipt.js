// Vercel serverless function. Set GEMINI_API_KEY in your Vercel project settings.
const PROMPT = 'Read this restaurant receipt. Reply with ONLY JSON: {"restaurant":"","address":"","date":"YYYY-MM-DD","items":[{"name":"","qty":1,"unit_price":0.00}],"tax":0.00,"tip":0.00}. unit_price is per unit in dollars. Use tip 0 if none is printed. No prose.';
const MODEL = process.env.GEMINI_MODEL || "gemini-flash-latest";

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const image = req.body && req.body.image;
  if (typeof image !== "string" || image.length > 4_000_000) return res.status(400).json({ error: "bad image" });
  if (!process.env.GEMINI_API_KEY) return res.status(500).json({ error: "GEMINI_API_KEY not set" });
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": process.env.GEMINI_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ inline_data: { mime_type: "image/jpeg", data: image } }, { text: PROMPT }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    });
    if (!r.ok) return res.status(502).json({ error: "upstream " + r.status });
    const j = await r.json();
    const parts = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
    res.status(200).json({ text: parts.map(p => p.text || "").join("") });
  } catch (e) { res.status(502).json({ error: "upstream failure" }); }
}
