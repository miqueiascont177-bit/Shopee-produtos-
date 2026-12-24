const crypto = require("crypto");

const ENDPOINT = "https://open-api.affiliate.shopee.com.br/graphql";

function buildQuery(keyword, page, limit) {
  const safeKeyword = JSON.stringify(keyword);
  return `{
    productOfferV2(keyword: ${safeKeyword}, sortType: 5, page: ${page}, limit: ${limit}) {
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

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  const appId = process.env.SHOPEE_APP_ID;
  const secret = process.env.SHOPEE_APP_SECRET;
  if (!appId || !secret) {
    return res.status(503).json({
      error: "A API ainda não está configurada na hospedagem. Cadastre SHOPEE_APP_ID e SHOPEE_APP_SECRET nas variáveis de ambiente da Vercel."
    });
  }

  const keyword = String((req.body && req.body.keyword) || "").trim();
  if (!keyword || keyword.length > 100) {
    return res.status(400).json({ error: "Digite um tipo de produto válido (até 100 caracteres)." });
  }

  // productOfferV2.sales não foi validado como total de vendas do anúncio.
  // Não usar esse campo para filtrar nem apresentá-lo como venda confirmada.
  const commissionMin = req.body.commissionMin === null || req.body.commissionMin === ""
    ? null : Number(req.body.commissionMin);
  const affiliateMax = req.body.affiliateMax === null || req.body.affiliateMax === ""
    ? null : Number(req.body.affiliateMax);

  const timestamp = Math.floor(Date.now() / 1000);
  const payload = JSON.stringify({ query: buildQuery(keyword, 1, 20) });
  const factor = String(appId) + String(timestamp) + payload + String(secret);
  const signature = crypto.createHash("sha256").update(factor).digest("hex");
  const authorization = `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;

  try {
    let upstream;
    let result;
    // Erro 10000 é um erro interno da Shopee; repetir uma vez pode resolver falhas transitórias.
    for (let attempt = 0; attempt < 2; attempt++) {
      upstream = await fetch(ENDPOINT, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": authorization
        },
        body: payload
      });
      result = await upstream.json();

      const firstError = result.errors && result.errors[0];
      const errorCode = firstError && firstError.extensions && firstError.extensions.code;
      if (String(errorCode) === "10000" && attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 700));
        continue;
      }
      break;
    }

    if (!upstream.ok || result.errors || !result.data || !result.data.productOfferV2) {
      const firstError = result.errors && result.errors[0];
      const extensions = firstError && firstError.extensions;
      const detail = (extensions && extensions.message) || (firstError && firstError.message);
      const errorCode = extensions && extensions.code;
      return res.status(upstream.status >= 400 ? upstream.status : 502).json({
        error: detail || (String(errorCode) === "10000"
          ? "A Shopee retornou erro interno (10000) mesmo após uma nova tentativa. Tente novamente mais tarde."
          : "A Shopee não retornou uma resposta válida. Confira a mensagem técnica abaixo."),
        shopeeCode: errorCode == null ? null : errorCode,
        httpStatus: upstream.status
      });
    }

    let products = result.data.productOfferV2.nodes || [];
    products = products.filter(p => {
      const rate = Number(p.commissionRate);
      if (commissionMin !== null && Number.isFinite(commissionMin) && rate * 100 < commissionMin) return false;
      // Vendas do anúncio, afiliados e data de publicação não foram validados.
      return true;
    });

    products.sort((a, b) =>
      (Number(b.commissionRate) - Number(a.commissionRate)) ||
      (Number(b.ratingStar) - Number(a.ratingStar))
    );

    return res.status(200).json({
      keyword,
      received: (result.data.productOfferV2.nodes || []).length,
      products: products.slice(0, 10).map(p => ({
        ...p,
        sales: null,
        salesApi: p.sales == null ? null : p.sales,
        salesVerified: false,
        extraCommission: null,
        affiliateCount: null,
        listingCreatedAt: null
      })),
      unavailableFields: ["total de vendas confirmado do anúncio", "data de publicação", "quantidade de afiliados", "comissão extra"],
      salesNotice: "O campo sales da API não foi confirmado como total de vendas exibido na página do anúncio. A contagem não é usada como filtro.",
      message: products.length
        ? "Ofertas encontradas. A quantidade de vendas do anúncio precisa ser conferida diretamente na Shopee."
        : "A Shopee retornou ofertas, mas nenhuma corresponde aos demais critérios escolhidos. Tente outra palavra-chave."
    });
  } catch (error) {
    return res.status(502).json({ error: "Falha ao conectar à API da Shopee. Tente novamente." });
  }
};
