module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ configured: false, reviewsConfigured: false, error: "Método não permitido." });
  }

  const shopeeConfigured = Boolean(
    process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET
  );
  const reviewsConfigured = Boolean(process.env.APIFY_API_TOKEN);

  return res.status(200).json({
    configured: shopeeConfigured,
    shopeeConfigured,
    reviewsConfigured,
    message: "Verificação de presença das variáveis concluída. Os valores secretos não são exibidos."
  });
};
