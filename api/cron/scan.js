const { getShopeeConnectionStatus, searchProducts } = require("../../lib/shopee");

module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", "GET, POST");
    return res.status(405).json({ error: "Método não permitido." });
  }

  const expected = process.env.CRON_SECRET;
  const authorization = req.headers.authorization || "";
  if (!expected || authorization !== `Bearer ${expected}`) {
    return res.status(401).json({ error: "Execução não autorizada." });
  }

  try {
    const products = await searchProducts();
    return res.status(200).json({
      scanned: products.length,
      message: "Consulta concluída."
    });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({
      scanned: 0,
      message: error.message,
      shopee: getShopeeConnectionStatus()
    });
  }
};
