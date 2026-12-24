const APIFY_BASE = "https://api.apify.com/v2";
function validShopeeUrl(value) {
  let parsed;
  try { parsed = new URL(value); } catch { return false; }
  return ["shopee.com.br", "www.shopee.com.br", "shope.ee"].includes(parsed.hostname);
}
module.exports = async function handler(req, res) {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) return res.status(503).json({ error: "A consulta de avaliações ainda não está configurada. Adicione APIFY_API_TOKEN nas variáveis da Vercel." });
  try {
    if (req.method === "POST") {
      const productUrl = String((req.body && req.body.productUrl) || "").trim();
      if (!validShopeeUrl(productUrl)) return res.status(400).json({ error: "Informe um link válido de produto da Shopee Brasil." });
      const response = await fetch(`${APIFY_BASE}/acts/scraplify~shopee-reviews-scraper/runs?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ startUrls: [productUrl], maxReviewsPerProduct: 20, includeSummary: true })
      });
      const data = await response.json();
      if (!response.ok || !data.data || !data.data.id) return res.status(502).json({ error: (data.error && data.error.message) || "O serviço de avaliações não conseguiu iniciar a consulta." });
      return res.status(202).json({ runId: data.data.id, status: data.data.status });
    }
    if (req.method === "GET") {
      const runId = String(req.query.runId || "");
      if (!/^[a-zA-Z0-9]+$/.test(runId)) return res.status(400).json({ error: "Identificador de consulta inválido." });
      const runResponse = await fetch(`${APIFY_BASE}/actor-runs/${encodeURIComponent(runId)}?token=${encodeURIComponent(token)}`);
      const runData = await runResponse.json();
      if (!runResponse.ok || !runData.data) return res.status(502).json({ error: "Não foi possível consultar o andamento das avaliações." });
      const status = runData.data.status;
      if (status !== "SUCCEEDED") return res.status(200).json({ status });
      const datasetId = runData.data.defaultDatasetId;
      const itemsResponse = await fetch(`${APIFY_BASE}/datasets/${encodeURIComponent(datasetId)}/items?clean=true&format=json&token=${encodeURIComponent(token)}`);
      const items = await itemsResponse.json();
      if (!itemsResponse.ok || !Array.isArray(items)) return res.status(502).json({ error: "A consulta terminou, mas não foi possível ler os comentários." });
      return res.status(200).json({ status, items });
    }
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido." });
  } catch (error) {
    return res.status(502).json({ error: "Falha ao consultar o serviço externo de avaliações. Tente novamente." });
  }
};
