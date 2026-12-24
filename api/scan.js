const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

// Varredura guiada dos dois segmentos definidos: eletrônicos e móveis.
// Cada termo consulta no máximo 20 ofertas, conforme o limite da API.
const SEARCHES = [
  { segment: "Eletrônicos", keyword: "Smart TV" },
  { segment: "Eletrônicos", keyword: "câmera de segurança" },
  { segment: "Eletrônicos", keyword: "TV" },
  { segment: "Móveis", keyword: "cantoneira para móveis" },
  { segment: "Móveis", keyword: "suporte para prateleira" },
  { segment: "Móveis", keyword: "acessórios para móveis" }
];

function queryFor(keyword) {
  return `{
    productOfferV2(keyword: ${JSON.stringify(keyword)}, sortType: 5, page: 1, limit: 20) {
      nodes {
        itemId commissionRate commission price sales imageUrl productName shopName
        productLink offerLink ratingStar priceDiscountRate shopId shopType
      }
    }
  }`;
}

function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  const appId = process.env.SHOPEE_APP_ID;
  const secret = process.env.SHOPEE_APP_SECRET;
  if (!appId || !secret) {
    return res.status(503).json({
      error: "A API oficial ainda não está configurada na hospedagem. Confira SHOPEE_APP_ID e SHOPEE_APP_SECRET na Vercel (Production)."
    });
  }

  const salesMin = 1;
  const salesMax = 10;
  const commissionMin = req.body && req.body.commissionMin !== undefined && req.body.commissionMin !== ""
    ? Number(req.body.commissionMin) : null;
  const found = [];
  const errors = [];

  try {
    for (let i = 0; i < SEARCHES.length; i++) {
      const item = SEARCHES[i];
      const timestamp = Math.floor(Date.now() / 1000);
      const payload = JSON.stringify({ query: queryFor(item.keyword) });
      const signature = crypto.createHash("sha256")
        .update(String(appId) + String(timestamp) + payload + String(secret))
        .digest("hex");
      const authorization = `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;

      const upstream = await fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: authorization },
        body: payload
      });
      const result = await upstream.json();

      if (!upstream.ok || result.errors || !result.data || !result.data.productOfferV2) {
        const first = result.errors && result.errors[0];
        const ext = first && first.extensions;
        errors.push({
          keyword: item.keyword,
          code: ext && ext.code != null ? ext.code : null,
          message: (ext && ext.message) || (first && first.message) || "Falha na consulta."
        });
      } else {
        const nodes = result.data.productOfferV2.nodes || [];
        for (const product of nodes) {
          const rate = Number(product.commissionRate);
          if (commissionMin !== null && Number.isFinite(commissionMin) && rate * 100 < commissionMin) continue;
          // Não filtrar por sales: sua equivalência com as vendas totais do anúncio não foi validada.
          found.push({ ...product, salesApi: product.sales == null ? null : product.sales, sales: null, salesVerified: false, segment: item.segment, matchedKeyword: item.keyword });
        }
      }
      if (i < SEARCHES.length - 1) await wait(350);
    }

    const unique = new Map();
    for (const p of found) {
      const key = String(p.itemId || p.productLink || p.productName);
      const old = unique.get(key);
      if (!old || Number(p.commissionRate) > Number(old.commissionRate)) unique.set(key, p);
    }

    const products = Array.from(unique.values()).sort((a, b) =>
      (Number(b.commissionRate) - Number(a.commissionRate)) ||
      (Number(b.ratingStar) - Number(a.ratingStar))
    ).slice(0, 20);

    return res.status(200).json({
      searches: SEARCHES.length,
      completed: SEARCHES.length - errors.length,
      errors,
      products,
      unavailableFields: ["total de vendas confirmado do anúncio", "data de publicação", "quantidade de afiliados", "comissão extra"],
      salesNotice: "O campo sales da API não foi confirmado como total de vendas exibido na página do anúncio. A contagem não é usada como filtro.",
      message: products.length
        ? "Varredura concluída. Produtos ordenados por comissão e avaliação. Confira as vendas diretamente na Shopee."
        : "Nenhuma oferta foi encontrada com os demais critérios pesquisados. Tente novamente mais tarde."
    });
  } catch (error) {
    return res.status(502).json({ error: "Falha ao executar a varredura na API oficial da Shopee. Tente novamente." });
  }
};
