const crypto = require("crypto");
const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";
const PAGE_SIZE = 50;

async function searchShopee(keyword, page, appId, secret, itemId) {
  const query = [
    "query {",
    "  productOfferV2(keyword: " + JSON.stringify(keyword) + (itemId ? ", itemId: " + Number(itemId) : "") + ", sortType: 1, page: " + page + ", limit: " + PAGE_SIZE + ") {",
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

  let response;
  let result;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": authorization },
      body: payload
    });
    result = await response.json();
  } catch (error) {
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
  return {
    products: data.nodes || [],
    pageInfo: data.pageInfo || { page, limit: PAGE_SIZE, hasNextPage: false }
  };
}

function extractIds(url) {
  const patterns = [
    /\\/product\\/(\\d+)\\/(\\d+)/i,
    /-i\\.(\\d+)\\.(\\d+)/i,
    /[?&]shopid=(\\d+).*?[?&]itemid=(\\d+)/i,
    /[?&]itemid=(\\d+).*?[?&]shopid=(\\d+)/i
  ];
  for (let i=0;i<patterns.length;i++) {
    const m=url.match(patterns[i]);
    if (m) return i===3 ? {shopId:m[2],itemId:m[1]} : {shopId:m[1],itemId:m[2]};
  }
  return null;
}

async function resolveShopeeUrl(input) {
  let current=input;
  try {
    const parsed=new URL(input);
    if (!/(^|\\.)shopee\\.com\\.br$/i.test(parsed.hostname)) throw new Error();
    const response=await fetch(input,{method:"GET",redirect:"follow",headers:{"User-Agent":"Mozilla/5.0"}});
    current=response.url || input;
  } catch (_) {
    throw new Error("Não consegui abrir esse link. Cole um link válido de produto da Shopee.");
  }
  const ids=extractIds(current) || extractIds(input);
  if (!ids) throw new Error("Não consegui identificar o código do produto nesse link. Tente copiar o link direto da página do anúncio.");
  return ids;
}

function normalizeTitle(value) {
  return String(value||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLowerCase()
    .replace(/\\b(kit|com|unidades?|pecas?|pcs|un|pçs|quantidade|promocao)\\b/g," ")
    .replace(/\\b\\d+\\s*(unidades?|pecas?|pcs|un|pçs)?\\b/g," ")
    .replace(/[^a-z0-9]+/g," ").trim().split(/\\s+/).filter(Boolean);
}
function isSameProduct(reference, candidate) {
  const a=normalizeTitle(reference), b=normalizeTitle(candidate);
  if (!a.length || !b.length) return false;
  const core=a.filter(t=>t.length>2);
  if (!core.length) return false;
  const matched=core.filter(t=>b.includes(t)).length;
  return matched/core.length >= 0.72;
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
  const page = Number((req.body && req.body.page) || 1);
  if (!keyword || keyword.length > 100) {
    return res.status(400).json({ error: "Digite o nome do produto que deseja pesquisar." });
  }
  if (!Number.isInteger(page) || page < 1 || false) {
    return res.status(400).json({ error: "Página de pesquisa inválida." });
  }

  try {
    const result = await searchShopee(keyword, page, appId, secret);
    const products = result.products
      .filter(p => p && p.productName)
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
      products,
      page: Number(result.pageInfo.page) || page,
      hasNextPage: Boolean(result.pageInfo.hasNextPage),
      message: products.length ? "" : "A Shopee não encontrou anúncios para essa pesquisa."
    });
  } catch (error) {
    return res.status(502).json({
      error: error.message || "Erro ao pesquisar na Shopee.",
      shopeeCode: error.code == null ? null : error.code,
      httpStatus: error.status || null
    });
  }
};
