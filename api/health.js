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
    databaseConfigured: configured(),
    schedule: "A cada 30 minutos (quando implantado em hospedagem compatível)",
    shopee: getShopeeConnectionStatus(),
    note: "A busca real depende da aprovação e da documentação oficial da Shopee."
  });
};
