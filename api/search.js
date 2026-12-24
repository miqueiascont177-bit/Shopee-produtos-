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
  let upstream, result;
  for (let attempt = 0; attempt < 2; attempt++) {
    // A tentativa precisa de timestamp, assinatura e payload novos.
    const timestamp = Math.floor(Date.now() / 1000);
    const payload = JSON.stringify({ query: buildQuery(keyword, sortType, 20) });
    const signature = crypto.createHash("sha256")
      .update(String(appId) + String(timestamp) + payload + String(secret))
      .digest("hex");
    const authorization = `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;
    upstream = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: authorization },
      body: payload
    });
    result = await upstream.json();
    const first = result.errors && result.errors[0];
    const code = first && first.extensions && first.extensions.code;
    if (String(code) === "10000" && attempt === 0) {
      await new Promise(resolve => setTimeout(resolve, 900));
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

const ALIAS_GROUPS = [
  ["smart tv", "tv smart", "televisao smart", "televisor smart", "tv 4k", "tv led", "android tv", "google tv"],

  ["geladeira", "refrigerador", "frigobar"],
  ["tv", "smart tv", "televisao", "televisor"],
  ["ar condicionado", "arcondicionado", "climatizador"],
  ["microondas", "micro onda", "forno microondas"],
  ["air fryer", "fritadeira eletrica", "fritadeira sem oleo"],
  ["fogao", "cooktop"],
  ["maquina de lavar", "lavadora de roupas", "lavadora"],
  ["freezer", "congelador"],
  ["camera de seguranca", "camera wifi", "camera ip", "camera vigilancia"],
  ["cantoneira", "cantoneira para moveis", "suporte de canto", "conector de canto"],
  ["suporte para prateleira", "suporte de prateleira", "mao francesa"],
  ["furadeira", "parafusadeira", "furadeira parafusadeira"],
  ["fone bluetooth", "fone sem fio", "headphone bluetooth", "earbuds"],
  ["notebook", "laptop"],
  ["celular", "smartphone", "telefone celular"],
  ["carregador", "fonte carregadora"],
  ["capinha", "capa para celular", "case celular"],
  ["ventilador", "ventilador de mesa", "ventilador de coluna"],
  ["secador de cabelo", "secador"],
  ["chapinha", "prancha alisadora"],
  ["escova secadora", "escova eletrica secadora"],
  ["pinos para prateleira", "pino suporte prateleira", "suporte pino prateleira"],
  ["painel para tv", "painel tv", "rack painel tv"],
  ["air fryer", "fritadeira eletrica"]
];

const STOP_WORDS = new Set(["para", "de", "da", "do", "com", "e", "em", "a", "o", "um", "uma", "kit", "tipo", "modelo"]);

function tokens(value) {
  return normalizeText(value).split(" ").filter(t => t && !STOP_WORDS.has(t));
}

function getAliasTerms(keyword) {
  const q = normalizeText(keyword);
  const group = ALIAS_GROUPS.find(items => items.some(item => normalizeText(item) === q));
  return group ? group : [String(keyword).trim()];
}

function searchTerms(keyword) {
  const q = String(keyword).trim();
  const aliases = getAliasTerms(q);
  const normalized = normalizeText(q);
  const candidates = [q, ...aliases];
  if (normalized !== q.toLowerCase()) candidates.push(normalized);
  return [...new Set(candidates.map(x => String(x).trim()).filter(Boolean))].slice(0, 5);
}

function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a || !b) return Math.max(a.length, b.length);
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = curr;
  }
  return prev[b.length];
}

function relevance(productName, keyword) {
  const title = normalizeText(productName);
  if (!title) return 0;
  const titleTokens = tokens(title);
  const aliases = getAliasTerms(keyword).map(normalizeText);
  if (aliases.some(alias => {
    if (!alias) return false;
    if (alias.length <= 2) return titleTokens.includes(alias);
    return title.includes(alias);
  })) return 100;

  const queryTokens = tokens(keyword);
  if (!queryTokens.length) return 0;
  // Em buscas por Smart TV, muitos vendedores omitem "smart" e anunciam apenas
  // marca/modelo + TV; inclui esses aparelhos, mas evita acessórios de TV.
  if (queryTokens.includes("smart") && queryTokens.includes("tv") && titleTokens.includes("tv")) {
    const accessoryTerms = ["suporte", "rack", "painel", "cabo", "antena", "controle", "conversor", "receptor", "capa", "pelicula"];
    if (!accessoryTerms.some(term => titleTokens.includes(term))) return 84;
  }
  const matched = queryTokens.filter(q => {
    if (titleTokens.some(t => t === q || (q.length >= 4 && (t.includes(q) || q.includes(t))))) return true;
    if (q.length >= 5 && titleTokens.some(t => levenshtein(q, t) <= 1)) return true;
    return false;
  }).length;
  const ratio = matched / queryTokens.length;
  if (queryTokens.length === 1) return matched ? 82 : 0;
  if (ratio >= 0.75) return 90;
  if (ratio >= 0.5) return 72;
  return 0;
}

function matchesRequestedProduct(productName, keyword) {
  return relevance(productName, keyword) >= 70;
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
    const lowSalesScore = (1 - Math.log1p(sales) / Math.log1p(maxSales)) * 10;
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
      relevanceScore: relevance(p.productName, p.searchKeyword || ""),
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
      // Consultas sequenciais reduzem picos de chamadas e evitam limite da API.
      const sortTypes = [1, 2];
      for (const sortType of sortTypes) {
        const items = await fetchOffers(appId, secret, term, sortType);
        results.push({ term, sortType, items });
      }
      if (term !== terms[terms.length - 1]) await new Promise(resolve => setTimeout(resolve, 500));
    }

    const allCandidates = results.flatMap(batch => batch.items.map(p => ({ ...p, searchKeyword: keyword })));
    const dedupe = list => {
      const map = new Map();
      for (const p of list) {
        const key = String(p.itemId || p.productLink || p.productName);
        if (!map.has(key)) map.set(key, p);
      }
      return [...map.values()];
    };
    const candidates = dedupe(allCandidates);
    const relevant = candidates
      .map(p => ({ ...p, relevanceScore: relevance(p.productName, keyword) }))
      .filter(p => p.relevanceScore >= 70);

    const filtered = relevant.filter(p => {
      const rate = Number(p.commissionRate);
      if (commissionMin !== null && Number.isFinite(commissionMin) && rate * 100 < commissionMin) return false;
      return true;
    });

    const ranked = scoreProducts(filtered, mode)
      .sort((a, b) => (b.relevanceScore - a.relevanceScore) || (b.opportunityScore - a.opportunityScore))
      .slice(0, 10);

    const bestReference = candidates
      .filter(p => matchesRequestedProduct(p.productName, keyword))
      .sort((a, b) => Number(b.sales || 0) - Number(a.sales || 0))[0] || null;

    return res.status(200).json({
      keyword, mode,
      referenceProduct: bestReference ? {
        ...bestReference,
        salesApi: bestReference.sales == null ? null : bestReference.sales,
        sales: null, salesVerified: false
      } : null,
      products: ranked,
      searches: terms,
      totalCandidates: candidates.length,
      relevantCandidates: relevant.length,
      unavailableFields: ["total de vendas confirmado do anúncio", "data de publicação", "quantidade de afiliados", "comissão extra confirmada"],
      salesNotice: "Vendas da API são apenas um sinal auxiliar e não foram confirmadas como total de vendas exibido no anúncio. Não são usadas como filtro eliminatório.",
      scoreNotice: "Pontuação comparativa desta busca, não é previsão nem garantia de venda. Não inclui concorrência quando esse dado não está disponível.",
      message: ranked.length
        ? "Produtos relacionados encontrados em várias ordenações da Shopee."
        : candidates.length
          ? "A Shopee retornou anúncios, mas nenhum título foi reconhecido como suficientemente relacionado. Tente um nome alternativo ou uma busca mais específica."
          : "A Shopee não retornou anúncios para esse termo. Tente outra forma de escrever o produto."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Falha ao consultar a API da Shopee. Tente novamente.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
