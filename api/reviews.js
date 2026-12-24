const APIFY_BASE = "https://api.apify.com/v2";

function validShopeeUrl(value) {
  let parsed;
  try { parsed = new URL(value); } catch { return false; }
  return ["shopee.com.br", "www.shopee.com.br", "shope.ee"].includes(parsed.hostname);
}

function getItemId(value) {
  try {
    const url = new URL(value);
    const match = url.pathname.match(/-i\\.(\\d+)\\.(\\d+)/) || url.pathname.match(/\\/product\\/(\\d+)\\/(\\d+)/);
    return match ? match[2] : "";
  } catch { return ""; }
}

function summarize(items, requested) {
  const reviews = items.filter(row => !row._type && (row.created_at || row.createdAt));
  const summaries = items.filter(row => row._type === "product_summary");
  return requested.map(product => {
    const itemId = getItemId(product.url);
    const summary = summaries.find(row =>
      String(row.product_id || "") === itemId ||
      (row.product_url && getItemId(row.product_url) === itemId)
    );
    const matching = reviews.filter(row =>
      String(row.product_id || "") === itemId ||
      (row.product_url && getItemId(row.product_url) === itemId)
    );
    const dates = matching.map(row => row.created_at || row.createdAt).filter(Boolean).sort();
    const newest = (summary && summary.newest_review_at) || dates[dates.length - 1] || null;
    const ratings = matching.map(row => Number(row.rating)).filter(n => Number.isFinite(n) && n >= 1 && n <= 5);
    const average = summary && summary.average_rating_found != null
      ? Number(summary.average_rating_found)
      : (ratings.length ? ratings.reduce((a,b)=>a+b,0)/ratings.length : null);
    return {
      itemId,
      productName: product.name,
      newestReviewAt: newest,
      reviewsFound: summary && summary.reviews_delivered != null ? summary.reviews_delivered : matching.length,
      averageRating: Number.isFinite(average) ? average : null,
      coverage: summary && summary.coverage || (matching.length ? "partial" : "unknown"),
      available: Boolean(newest || matching.length || summary)
    };
  });
}

module.exports = async function handler(req, res) {
  const token = process.env.APIFY_API_TOKEN;
  if (!token) return res.status(503).json({ error: "A chave APIFY_API_TOKEN não foi encontrada na Vercel." });

  try {
    if (req.method === "POST") {
      const raw = req.body && (req.body.products || (req.body.productUrl ? [{ url: req.body.productUrl }] : []));
      const products = Array.isArray(raw) ? raw.slice(0, 10).map(p => ({
        url: String(p.url || "").trim(),
        name: String(p.name || "")
      })) : [];
      if (!products.length || products.some(p => !validShopeeUrl(p.url))) {
        return res.status(400).json({ error: "Não foi possível identificar os links dos produtos para consultar avaliações." });
      }
      const response = await fetch(`${APIFY_BASE}/acts/scraplify~shopee-reviews-scraper/runs?token=${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          startUrls: products.map(p => p.url),
          maxReviewsPerProduct: 20,
          includeSummary: true
        })
      });
      const data = await response.json();
      if (!response.ok || !data.data || !data.data.id) {
        return res.status(502).json({ error: (data.error && data.error.message) || "O Apify não conseguiu iniciar a leitura das avaliações." });
      }
      return res.status(202).json({ runId: data.data.id, status: data.data.status, products });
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
      if (!itemsResponse.ok || !Array.isArray(items)) return res.status(502).json({ error: "A consulta terminou, mas não foi possível ler os dados das avaliações." });
      const products = JSON.parse(String(req.query.products || "[]"));
      return res.status(200).json({
        status,
        activities: summarize(items, Array.isArray(products) ? products : []),
        totalRows: items.length
      });
    }

    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido." });
  } catch (error) {
    return res.status(502).json({ error: "Falha ao consultar as avaliações na Apify: " + String(error.message || "erro desconhecido").slice(0, 180) });
  }
};
