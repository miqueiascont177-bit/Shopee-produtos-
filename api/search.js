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

  let upstream;
  let result;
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

function toDisplayProduct(product, extra = {}) {
  return {
    ...product,
    sales: null,
    salesApi: product.sales == null ? null : product.sales,
    salesVerified: false,
    extraCommission: null,
    affiliateCount: null,
    listingCreatedAt: null,
    ...extra
  };
}

function normalizeText(value) {
  return String(value || "").toLowerCase()
    .normalize("NFD").replace(/[\\u0300-\\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\\s+/g, " ").trim();
}

function matchesRequestedProduct(productName, keyword) {
  const title = normalizeText(productName);
  const query = normalizeText(keyword);
  if (!title || !query) return false;

  const aliases = {
    "geladeira": ["geladeira", "refrigerador", "frigobar"],
    "refrigerador": ["geladeira", "refrigerador"],
    "tv": [" tv ", "smart tv", "televisao", "televisor"],
    "televisao": ["televisao", "televisor", " tv "],
    "ar condicionado": ["ar condicionado", "climatizador"],
    "microondas": ["microondas", "micro onda"],
    "air fryer": ["air fryer", "fritadeira eletrica"],
    "fogao": ["fogao", "cooktop"],
    "maquina de lavar": ["maquina de lavar", "lavadora de roupas"],
    "freezer": ["freezer", "congelador"]
  };
  const terms = aliases[query] || [query];
  return terms.some(term => {
    const normalizedTerm = normalizeText(term);
    if (normalizedTerm.length <= 2) {
      return (" " + title + " ").includes(" " + normalizedTerm + " ");
    }
    return title.includes(normalizedTerm);
  });
}

function titleSearchPhrase(name, originalKeyword) {
  const ignored = new Set(["para", "com", "sem", "kit", "novo", "nova", "original", "promoção", "oferta"]);
  const words = String(name || "").toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ").split(/\s+/)
    .filter(word => word.length >= 3 && !ignored.has(word));
  const phrase = words.slice(0, 4).join(" ");
  return phrase.length >= 5 && phrase.toLowerCase() !== originalKeyword.toLowerCase() ? phrase : "";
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

  try {
    // 1) Encontra um produto de referência usando a ordenação por quantidade vendida.
    const bestSellers = (await fetchOffers(appId, secret, keyword, 2))
      .filter(product => matchesRequestedProduct(product.productName, keyword));
    const reference = [...bestSellers].sort((a, b) => Number(b.sales || 0) - Number(a.sales || 0))[0] || null;

    if (!reference) {
      return res.status(200).json({
        keyword, referenceProduct: null, products: [],
        message: "A Shopee não retornou produtos cujo título corresponda a “" + keyword + "”. Nenhum produto de outra categoria será mostrado. Tente outro termo mais específico."
      });
    }

    // 2) Procura alternativas relacionadas pela busca original e por palavras do produto campeão.
    // Mantém a busca presa ao tipo escolhido. Não amplia a pesquisa usando
    // palavras aleatórias do título do produto de referência.
    const candidateKeywords = [keyword];
    const candidateLists = [await fetchOffers(appId, secret, keyword, 1)];

    const byId = new Map();
    for (const product of candidateLists.flat()) {
      const id = String(product.itemId || product.productLink || product.productName);
      if (!byId.has(id)) byId.set(id, product);
    }

    const referenceId = String(reference.itemId || "");
    let candidates = Array.from(byId.values()).filter(product => {
      if (referenceId && String(product.itemId) === referenceId) return false;
      if (!matchesRequestedProduct(product.productName, keyword)) return false;
      const apiSales = Number(product.sales);
      if (!Number.isFinite(apiSales) || apiSales < 0 || apiSales > 10) return false;
      const rate = Number(product.commissionRate);
      if (commissionMin !== null && Number.isFinite(commissionMin) && rate * 100 < commissionMin) return false;
      return true;
    });

    candidates.sort((a, b) =>
      (Number(a.sales || 0) - Number(b.sales || 0)) ||
      (Number(b.commissionRate) - Number(a.commissionRate)) ||
      (Number(b.ratingStar) - Number(a.ratingStar))
    );

    return res.status(200).json({
      keyword,
      referenceProduct: toDisplayProduct(reference, { referenceSalesApi: reference.sales == null ? null : reference.sales }),
      referenceNotice: "Produto de referência escolhido pela ordenação de vendas da API. A contagem ainda precisa ser conferida na página pública da Shopee.",
      candidateKeywords,
      products: candidates.slice(0, 10).map(product => toDisplayProduct(product, {
        opportunityType: Number(product.sales) === 0 ? "Sem vendas segundo a API" : "Baixo volume segundo a API"
      })),
      unavailableFields: ["total de vendas confirmado do anúncio", "data de publicação", "quantidade de afiliados"],
      salesNotice: "Os números de vendas são valores retornados pela API e ainda não foram confirmados como equivalentes ao total exibido na página do anúncio. Confira cada oportunidade na Shopee.",
      message: candidates.length
        ? "Produto campeão encontrado. Abaixo estão alternativas relacionadas com até 10 vendas segundo o campo da API."
        : "Produto de referência encontrado, mas a busca não retornou alternativas relacionadas com até 10 vendas segundo a API. Tente outra pesquisa."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Falha ao consultar a API da Shopee. Tente novamente.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
