const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

async function searchShopee(keyword, appId, secret) {
  const query = `{
    productOfferV2(keyword: ${JSON.stringify(keyword)}, sortType: 2, page: 1, limit: 50) {
      nodes {
        itemId
        productName
        sales
        price
        priceMin
        priceMax
        imageUrl
        productLink
        offerLink
        periodStartTime
      }
    }
  }`;
  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHash("sha256")
    .update(String(appId) + String(timestamp) + payload + String(secret))
    .digest("hex");
  const authorization = `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": authorization
    },
    body: payload
  });

  const result = await response.json();
  if (!response.ok || result.errors || !result.data || !result.data.productOfferV2) {
    const first = result.errors && result.errors[0];
    const error = new Error((first && first.message) || "A Shopee não conseguiu concluir a pesquisa.");
    error.code = first && first.extensions && first.extensions.code;
    error.status = response.status;
    throw error;
  }
  return result.data.productOfferV2.nodes || [];
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  const appId = process.env.SHOPEE_APP_ID;
  const secret = process.env.SHOPEE_APP_SECRET;
  if (!appId || !secret) {
    return res.status(503).json({ error: "A conexão com a API da Shopee não está configurada na Vercel." });
  }

  const keyword = String((req.body && req.body.keyword) || "").trim();
  if (!keyword || keyword.length > 100) {
    return res.status(400).json({ error: "Digite o nome do produto que deseja pesquisar." });
  }

  try {
    const products = await searchShopee(keyword, appId, secret);
    const ranked = products
      .filter(p => p && p.productName)
      .sort((a, b) => {
        const salesDiff = (Number(b.sales) || 0) - (Number(a.sales) || 0);
        if (salesDiff !== 0) return salesDiff;
        return (Number(b.periodStartTime) || 0) - (Number(a.periodStartTime) || 0);
      })
      .slice(0, 3)
      .map(p => ({
        itemId: p.itemId,
        productName: p.productName,
        sales: Number(p.sales) || 0,
        price: p.price != null ? Number(p.price) : (p.priceMin != null ? Number(p.priceMin) : null),
        imageUrl: p.imageUrl || null,
        productLink: p.productLink || null,
        offerLink: p.offerLink || p.productLink || null,
        periodStartTime: p.periodStartTime || null
      }));

    return res.status(200).json({
      keyword,
      products: ranked,
      message: ranked.length ? "" : "A Shopee não encontrou produtos para essa pesquisa."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Erro ao pesquisar na Shopee.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
