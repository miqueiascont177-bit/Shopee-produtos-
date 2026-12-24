const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const PAGE_SIZE = 50;

async function searchShopee(keyword, page, appId, secret, itemId) {
  const itemFilter = itemId ? ", itemId: " + Number(itemId) : "";
  const query = [
    "query {",
    "  productOfferV2(keyword: " + JSON.stringify(keyword) + itemFilter + ", sortType: 1, page: " + page + ", limit: " + PAGE_SIZE + ") {",
    "    nodes {",
    "      itemId productName price priceMin priceMax imageUrl productLink offerLink",
    "      shopId shopName sales ratingStar",
    "    }",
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

function extractItemId(url) {
  const patterns = [
    /\/product\/\d+\/(\d+)/i,
    /-i\.\d+\.(\d+)/i,
    /[?&]itemid=(\d+)/i
  ];
  for (const pattern of patterns) {
    const match = String(url).match(pattern);
    if (match) return match[1];
  }
  return null;
}

async function resolveShopeeUrl(input) {
  let parsed;
  try {
    parsed = new URL(input);
    if (!/(^|\.)shopee\.com\.br$/i.test(parsed.hostname)) throw new Error("domínio");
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
    // Alguns links curtos bloqueiam a resolução automática; ainda tentamos extrair o ID do próprio link.
  }

  const itemId = extractItemId(resolved) || extractItemId(input);
  if (!itemId) {
    throw new Error("Não consegui identificar o código desse anúncio. Tente colar o link direto da página do produto.");
  }
  return itemId;
}

function titleTokens(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/\b(kit|com|unidades?|pecas?|pcs|un|pçs|quantidade|promocao)\b/g, " ")
    .replace(/\b\d+\s*(unidades?|pecas?|pcs|un|pçs)?\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).filter(token => token.length > 2);
}

function isSameProduct(reference, candidate) {
  const base = [...new Set(titleTokens(reference))];
  const other = new Set(titleTokens(candidate));
  if (!base.length) return false;
  const common = base.filter(token => other.has(token)).length;
  return common / base.length >= 0.72;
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

  let keyword = String((req.body && req.body.keyword) || "").trim();
  const productUrl = String((req.body && req.body.productUrl) || "").trim();
  const page = Number((req.body && req.body.page) || 1);
  let referenceProduct = null;

  if (productUrl) {
    try {
      const itemId = await resolveShopeeUrl(productUrl);
      const reference = await searchShopee("", 1, appId, secret, itemId);
      referenceProduct = reference.products[0] || null;
      if (!referenceProduct || !referenceProduct.productName) {
        return res.status(404).json({ error: "A API não retornou os dados desse anúncio. Ele pode não estar disponível no catálogo de afiliados da sua conta." });
      }
      keyword = referenceProduct.productName;
    } catch (error) {
      return res.status(400).json({ error: error.message || "Não foi possível identificar o produto do link." });
    }
  }

  if (!keyword || keyword.length > 100) {
    return res.status(400).json({ error: "Digite o nome do produto ou cole um link da Shopee." });
  }
  if (!Number.isInteger(page) || page < 1) {
    return res.status(400).json({ error: "Página de pesquisa inválida." });
  }

  try {
    const result = await searchShopee(keyword, page, appId, secret);
    const products = result.products
      .filter(p => p && p.productName && (!referenceProduct || isSameProduct(referenceProduct.productName, p.productName)))
      .map(p => ({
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
      }));

    return res.status(200).json({
      keyword,
      referenceProduct: referenceProduct ? { productName: referenceProduct.productName, imageUrl: referenceProduct.imageUrl || null, itemId: referenceProduct.itemId || null } : null,
      products,
      page: Number(result.pageInfo.page) || page,
      hasNextPage: Boolean(result.pageInfo.hasNextPage),
      message: products.length ? "" : "A Shopee não encontrou anúncios correspondentes para essa pesquisa."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Erro ao pesquisar na Shopee.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
