const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

function buildQuery(keyword, sortType, limit = 20) {
  return `{
    productOfferV2(keyword: ${JSON.stringify(keyword)}, sortType: ${sortType}, page: 1, limit: ${limit}) {
      nodes {
        itemId commissionRate appExistRate appNewRate webExistRate webNewRate
        commission price sales imageUrl productName shopName productLink offerLink
        periodEndTime periodStartTime priceMin priceMax productCatIds ratingStar
        priceDiscountRate shopId shopType sellerCommissionRate shopeeCommissionRate
      }
      pageInfo { page limit hasNextPage scrollId }
    }
  }`;
}

async function fetchOffers(appId, secret, keyword, sortType) {
  const timestamp = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ query: buildQuery(keyword, sortType, 20) });
  const signature = crypto.createHash("sha256")
    .update(String(appId) + String(timestamp) + payload + String(secret))
    .digest("hex");
  const authorization = `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;
  let upstream, result;
  for (let attempt = 0; attempt < 2; attempt++) {
    upstream = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authorization },
      body: payload
    });
    result = await upstream.json();
    const first = result.errors && result.errors[0];
    const code = first && first.extensions && first.extensions.code;
    if (String(code) === "10000" && attempt === 0) {
      await new Promise(resolve => setTimeout(resolve, 700));
      continue;
    }
    break;
  }
  if (!upstream.ok || result.errors || !result.data || !result.data.productOfferV2) {
    const first = result.errors && result.errors[0];
    const ext = first && first.extensions;
    const error = new Error((ext && ext.message) || (first && first.message) || "A Shopee não retornou ofertas válidas.");
    error.code = ext && ext.code;
    error.status = upstream.status;
    throw error;
  }
  return result.data.productOfferV2.nodes || [];
}

function normalizeText(value) {
  return String(value || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
}

const ALIASES = {
  "geladeira": ["geladeira", "refrigerador", "frigobar"],
  "refrigerador": ["geladeira", "refrigerador"],
  "tv": ["tv", "smart tv", "televisao", "televisor"],
  "televisao": ["televisao", "televisor", "tv"],
  "ar condicionado": ["ar condicionado", "climatizador"],
  "microondas": ["microondas", "micro onda"],
  "air fryer": ["air fryer", "fritadeira eletrica"],
  "fogao": ["fogao", "cooktop"],
  "maquina de lavar": ["maquina de lavar", "lavadora de roupas"],
  "freezer": ["freezer", "congelador"],
  "camera de seguranca": ["camera de seguranca", "camera wifi", "camera ip"],
  "cantoneira": ["cantoneira", "suporte de canto"],
  "suporte para prateleira": ["suporte para prateleira", "mao francesa", "suporte de prateleira"]
};

function searchTerms(keyword) {
  const normalized = normalizeText(keyword);
  const aliases = ALIASES[normalized] || [keyword];
  return [...new Set([keyword, ...aliases])].slice(0, 3);
}

function matchesRequestedProduct(productName, keyword) {
  const title = normalizeText(productName);
  const query = normalizeText(keyword);
  if (!title || !query) return false;
  const terms = ALIASES[query] || [keyword];
  return terms.some(term => {
    const normalizedTerm = normalizeText(term);
    if (normalizedTerm.length <= 2) return (" " + title + " ").includes(" " + normalizedTerm + " ");
    return title.includes(normalizedTerm);
  });
}

function scoreProducts(products, mode) {
  const maxSales = Math.max(1, ...products.map(p => Math.max(0, Number(p.sales) || 0)));
  const maxCommission = Math.max(0.01, ...products.map(p => Math.max(0, Number(p.commissionRate) || 0)));
  return products.map(p => {
    const rate = Math.max(0, Number(p.commissionRate) || 0);
    const rating = Math.max(0, Math.min(5, Number(p.ratingStar) || 0));
    const discount = Math.max(0, Math.min(100, Number(p.priceDiscountRate) || 0));
    const sales = Math.max(0, Number(p.sales) || 0);
    const commissionScore = Math.min(1, rate / maxCommission) * 30;
    const ratingScore = (rating / 5) * 25;
    const discountScore = (discount / 100) * 10;
    const demandScore = Math.log1p(sales) / Math.log1p(maxSales) * 25;
    const lowSalesScore = maxSales === 0 ? 0 : (1 - Math.log1p(sales) / Math.log1p(maxSales)) * 10;
    const price = Math.max(0, Number(p.price) || 0);
    const priceScore = price > 0 ? (price <= 50 ? 10 : price <= 150 ? 8 : price <= 400 ? 6 : 4) : 0;
    let score = mode === "demanda"
      ? commissionScore + ratingScore + discountScore + demandScore + priceScore
      : mode === "pouco_explorados"
        ? commissionScore + ratingScore + discountScore + lowSalesScore + priceScore
        : commissionScore + ratingScore + discountScore + (demandScore * 0.55 + lowSalesScore * 0.45) + priceScore;
    score = Math.round(Math.max(0, Math.min(100, score)));
    const reasons = [];
    if (rate > 0) reasons.push("comissão total " + (rate * 100).toFixed(1).replace(".", ",") + "%");
    if (Number(p.sellerCommissionRate) > 0) reasons.push("componente do vendedor " + (Number(p.sellerCommissionRate) * 100).toFixed(1).replace(".", ",") + "%");
    if (p.commission != null) reasons.push("comissão estimada informada pela API");
    if (rating >= 4.5) reasons.push("avaliação alta");
    if (discount >= 15) reasons.push("desconto anunciado");
    if (sales > 0) reasons.push("sinal de procura na API");
    if (price > 0 && price <= 150) reasons.push("preço de entrada");
    return {
      ...p,
      salesApi: p.sales == null ? null : p.sales,
      sales: null,
      salesVerified: false,
      extraCommission: null,
      affiliateCount: null,
      listingCreatedAt: null,
      opportunityScore: score,
      opportunityReasons: reasons,
      scoreMode: mode,
      estimatedCommissionValue: p.commission != null ? Number(p.commission) : (price > 0 && rate > 0 ? Number((price * rate).toFixed(2)) : null)
    };
  }).sort((a, b) => b.opportunityScore - a.opportunityScore);
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }
  const appId = process.env.SHOPEE_APP_ID;
  const secret = process.env.SHOPEE_APP_SECRET;
  if (!appId || !secret) {
    return res.status(503).json({ error: "A API ainda não está configurada na hospedagem. Confira as variáveis da Shopee na Vercel." });
  }
  const keyword = String((req.body && req.body.keyword) || "").trim();
  if (!keyword || keyword.length > 100) {
    return res.status(400).json({ error: "Escolha um tipo de produto válido (até 100 caracteres)." });
  }
  const commissionMin = req.body.commissionMin === null || req.body.commissionMin === ""
    ? null : Number(req.body.commissionMin);
  const mode = ["demanda", "pouco_explorados", "equilibrado"].includes(req.body.mode)
    ? req.body.mode : "equilibrado";
  try {
    const terms = searchTerms(keyword);
    const results = [];
    for (const term of terms) {
      const [best, offers, highCommission] = await Promise.all([
        fetchOffers(appId, secret, term, 2),
        fetchOffers(appId, secret, term, 1),
        fetchOffers(appId, secret, term, 5)
      ]);
      results.push({ term, best, offers, highCommission });
      if (term !== terms[terms.length - 1]) await new Promise(resolve => setTimeout(resolve, 350));
    }
    const allBest = results.flatMap(r => r.best).filter(p => matchesRequestedProduct(p.productName, keyword));
    const allOffers = results.flatMap(r => [...r.offers, ...r.highCommission]).filter(p => matchesRequestedProduct(p.productName, keyword));
    const dedupe = list => {
      const map = new Map();
      for (const p of list) {
        const key = String(p.itemId || p.productLink || p.productName);
        if (!map.has(key)) map.set(key, p);
      }
      return [...map.values()];
    };
    const bestSellers = dedupe(allBest);
    const candidates = dedupe(allOffers);
    const reference = [...bestSellers].sort((a, b) => Number(b.sales || 0) - Number(a.sales || 0))[0] || null;
    if (!reference) {
      return res.status(200).json({
        keyword, referenceProduct: null, products: [],
        message: "A Shopee não retornou produtos cujo título corresponda a “" + keyword + "”. Nenhum produto de outra categoria será mostrado."
      });
    }
    const referenceId = String(reference.itemId || "");
    const filtered = candidates.filter(p => {
      if (referenceId && String(p.itemId) === referenceId) return false;
      const rate = Number(p.commissionRate);
      if (commissionMin !== null && Number.isFinite(commissionMin) && rate * 100 < commissionMin) return false;
      return true;
    });
    const ranked = scoreProducts(filtered, mode).slice(0, 10);
    return res.status(200).json({
      keyword, mode, referenceProduct: {
        ...reference, salesApi: reference.sales == null ? null : reference.sales,
        sales: null, salesVerified: false
      },
      products: ranked,
      searches: terms,
      unavailableFields: ["total de vendas confirmado do anúncio", "data de publicação", "quantidade de afiliados", "comissão extra confirmada"],
      salesNotice: "Vendas da API são apenas um sinal auxiliar e não foram confirmadas como total de vendas exibido no anúncio. Não são usadas como filtro eliminatório.",
      scoreNotice: "Pontuação comparativa desta busca, não é previsão nem garantia de venda. Não inclui concorrência quando esse dado não está disponível.",
      message: ranked.length
        ? "Produtos encontrados e classificados pelos sinais disponíveis. Confira o anúncio e as avaliações antes de divulgar."
        : "Produto de referência encontrado, mas nenhuma alternativa passou pelos filtros. Reduza a comissão mínima ou tente outro termo."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Falha ao consultar a API da Shopee. Tente novamente.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
