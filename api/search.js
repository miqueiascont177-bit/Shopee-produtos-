const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const PAGE_SIZE = 50;

async function queryProducts({ keyword = "", page = 1, appId, secret, itemId = null, shopId = null }) {
  const args = [];
  if (keyword) args.push("keyword: " + JSON.stringify(keyword));
  if (itemId) args.push("itemId: " + Number(itemId));
  if (shopId) args.push("shopId: " + Number(shopId));
  args.push("sortType: 1", "page: " + Number(page), "limit: " + PAGE_SIZE);

  const query = [
    "query {",
    "  productOfferV2(" + args.join(", ") + ") {",
    "    nodes { itemId productName price priceMin priceMax imageUrl productLink offerLink shopId shopName sales ratingStar productCatIds }",
    "    pageInfo { page limit hasNextPage }",
    "  }",
    "}"
  ].join("\n");

  const payload = JSON.stringify({ query });
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = crypto.createHash("sha256")
    .update(String(appId) + String(timestamp) + payload + String(secret))
    .digest("hex");
  const authorization = "SHA256 Credential=" + appId + ", Timestamp=" + timestamp + ", Signature=" + signature;

  let response, result;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": authorization },
      body: payload
    });
    result = await response.json();
  } catch (_) {
    throw new Error("Não consegui conectar à Shopee. Tente novamente.");
  }

  const first = result.errors && result.errors[0];
  const code = first && first.extensions && Number(first.extensions.code);
  if (!response.ok || result.errors || !result.data || !result.data.productOfferV2) {
    const messages = {
      10000: "A Shopee apresentou uma falha temporária. Tente novamente.",
      10020: "A Shopee recusou a assinatura da API. Confira as credenciais na Vercel.",
      10030: "A Shopee limitou temporariamente as pesquisas. Aguarde e tente novamente.",
      10035: "A conta ainda não tem acesso liberado a essa função da API."
    };
    const error = new Error(messages[code] || (first && first.message) || "A Shopee não conseguiu concluir a pesquisa.");
    error.code = code == null ? null : code;
    error.status = response.status;
    throw error;
  }

  const data = result.data.productOfferV2;
  return { products: data.nodes || [], pageInfo: data.pageInfo || { page, limit: PAGE_SIZE, hasNextPage: false } };
}

function extractIdentity(url) {
  const patterns = [
    /\/product\/(\d+)\/(\d+)/i,
    /-i\.(\d+)\.(\d+)/i,
    /[?&]shopid=(\d+).*?[?&]itemid=(\d+)/i,
    /[?&]itemid=(\d+).*?[?&]shopid=(\d+)/i
  ];
  for (let i = 0; i < patterns.length; i++) {
    const m = String(url).match(patterns[i]);
    if (!m) continue;
    if (i === 3) return { itemId: m[1], shopId: m[2] };
    return { shopId: m[1], itemId: m[2] };
  }
  return null;
}

async function resolveShopeeProductUrl(input) {
  let parsed;
  try {
    parsed = new URL(input);
    if (!/(^|\.)shopee\.com\.br$/i.test(parsed.hostname)) throw new Error();
  } catch (_) {
    throw new Error("Cole um link válido de produto da Shopee Brasil.");
  }

  let resolved = input;
  try {
    const response = await fetch(input, {
      method: "GET",
      redirect: "follow",
      headers: { "User-Agent": "Mozilla/5.0" }
    });
    resolved = response.url || input;
  } catch (_) {
    // Alguns links curtos podem bloquear redirecionamentos automáticos.
  }

  const identity = extractIdentity(resolved) || extractIdentity(input);
  if (!identity || !identity.itemId || !identity.shopId) {
    throw new Error("Não consegui ler o código do produto e da loja desse link curto. Tente copiar o link direto da página do anúncio.");
  }
  return identity;
}

function normalizeTitle(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(kit|com|unidades?|pecas?|pcs|un|pçs|quantidade|promocao)\b/g, " ")
    .replace(/\b\d+\s*(unidades?|pecas?|pcs|un|pçs)?\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(token => token.length > 2);
}

function sameProduct(reference, candidate, referenceCategories = [], candidateCategories = []) {
  const base = [...new Set(normalizeTitle(reference))];
  const other = new Set(normalizeTitle(candidate));
  if (!base.length) return false;
  const overlap = base.filter(token => other.has(token)).length / base.length;
  const a = new Set((referenceCategories || []).map(String).filter(x => x !== "0"));
  const b = new Set((candidateCategories || []).map(String).filter(x => x !== "0"));
  const categoryMatch = !a.size || !b.size || [...a].some(x => b.has(x));
  return overlap >= 0.82 && categoryMatch;
}

function formatProduct(p) {
  return {
    itemId: p.itemId || null,
    productName: p.productName,
    price: p.price != null ? Number(p.price) : (p.priceMin != null ? Number(p.priceMin) : null),
    imageUrl: p.imageUrl || null,
    productLink: p.productLink || null,
    offerLink: p.offerLink || p.productLink || null,
    shopId: p.shopId || null,
    shopName: p.shopName || null,
    sales: p.sales == null ? null : Number(p.sales),
    ratingStar: p.ratingStar == null ? null : Number(p.ratingStar)
  };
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

  const productUrl = String((req.body && req.body.productUrl) || "").trim();
  const page = Number((req.body && req.body.page) || 1);
  if (!productUrl) return res.status(400).json({ error: "Cole o link do anúncio da Shopee para começar a pesquisa." });
  if (!Number.isInteger(page) || page < 1) return res.status(400).json({ error: "Página de pesquisa inválida." });

  try {
    const identity = await resolveShopeeProductUrl(productUrl);
    const referenceResult = await queryProducts({
      appId, secret, page: 1, itemId: identity.itemId, shopId: identity.shopId
    });
    const reference = referenceResult.products.find(p =>
      String(p.itemId) === String(identity.itemId) && String(p.shopId) === String(identity.shopId)
    );

    if (!reference) {
      return res.status(404).json({
        error: "A Shopee não retornou esse anúncio no catálogo de afiliados da sua conta. O link foi lido, mas não foi possível obter os dados do produto pela API."
      });
    }

    // O título é extraído do anúncio identificado pelo par exato loja + produto.
    // Ele é usado internamente para descobrir ofertas parecidas; o usuário só informa o link.
    const candidates = await queryProducts({
      appId, secret, page, keyword: reference.productName
    });

    const matching = candidates.products.filter(p =>
      p && p.productName &&
      sameProduct(reference.productName, p.productName, reference.productCatIds, p.productCatIds)
    );

    const products = matching.map(formatProduct);
    return res.status(200).json({
      referenceProduct: formatProduct(reference),
      products,
      page: Number(candidates.pageInfo.page) || page,
      hasNextPage: Boolean(candidates.pageInfo.hasNextPage),
      message: products.length ? "" : "Não encontrei outros anúncios com correspondência suficiente para esse produto nesta página."
    });
  } catch (error) {
    return res.status(400).json({
      error: error.message || "Não foi possível pesquisar esse link.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
