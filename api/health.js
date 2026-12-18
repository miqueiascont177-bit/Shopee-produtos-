const { configured } = require("../lib/database");
const { getShopeeConnectionStatus } = require("../lib/shopee");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método não permitido." });
  }
  return res.status(200).json({
    service: "Garimpo Shopee",
    status: "backend_created",
    mode: "manual_category_search",
    databaseConfigured: configured(),
    scheduledScanning: false,
    shopee: getShopeeConnectionStatus(),
    note: "A consulta é iniciada pelo usuário após escolher uma categoria. A busca real depende da API oficial da Shopee."
  });
};
