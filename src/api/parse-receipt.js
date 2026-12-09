// Vercel serverless function. Set ANTHROPIC_API_KEY in your Vercel project settings.
const PROMPT = 'Read this restaurant receipt. Reply with ONLY JSON: {"restaurant":"","address":"","date":"YYYY-MM-DD","items":[{"name":"","qty":1,"unit_price":0.00}],"tax":0.00,"tip":0.00}. unit_price is per unit in dollars. Use tip 0 if none is printed. No prose.';

export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  const image = req.body && req.body.image;
  if (typeof image !== "string" || image.length > 4_000_000) return res.status(400).json({ error: "bad image" });
  if (!process.env.ANTHROPIC_API_KEY) return res.status(500).json({ error: "ANTHROPIC_API_KEY not set" });
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-sonnet-5-5", max_tokens: 1500,
        messages: [{ role: "user", content: [
          { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
          { type: "text", text: PROMPT }] }]
      })
    });
    if (!r.ok) return res.status(502).json({ error: "upstream " + r.status });
    const j = await r.json();
    res.status(200).json({ text: (j.content.find(c => c.type === "text") || {}).text || "" });
  } catch (e) { res.status(502).json({ error: "upstream failure" }); }
}
