const { configured, supabase } = require("../lib/database");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método não permitido." });
  }
  if (!configured()) {
    return res.status(503).json({ error: "Banco de dados ainda não configurado.", opportunities: [] });
  }
  const category = String(req.query.category || "").trim();
  if (!category) return res.status(400).json({ error: "Escolha uma categoria para consultar.", opportunities: [] });

  const min = Math.max(1, Math.min(10, Number(req.query.sales_min || 1)));
  const max = Math.max(min, Math.min(10, Number(req.query.sales_max || 10)));
  const filters = [
    "select=*",
    "status=eq.qualified",
    `sales_count=gte.${min}`,
    `sales_count=lte.${max}`,
    `category=eq.${encodeURIComponent(category)}`,
    "order=detected_at.desc",
    "limit=10"
  ];
  if (req.query.commission_min !== undefined && req.query.commission_min !== "") {
    const value = Number(req.query.commission_min);
    if (Number.isFinite(value) && value >= 0) filters.push(`commission_percent=gte.${value}`);
  }
  if (req.query.affiliate_max !== undefined && req.query.affiliate_max !== "") {
    const value = Number(req.query.affiliate_max);
    if (Number.isInteger(value) && value >= 0) filters.push(`affiliate_count=lte.${value}`);
  }
  if (req.query.listing_days !== undefined && req.query.listing_days !== "") {
    const days = Number(req.query.listing_days);
    if (Number.isInteger(days) && days > 0) {
      const since = new Date(Date.now() - days * 86400000).toISOString();
      filters.push(`listing_created_at=gte.${encodeURIComponent(since)}`);
    }
  }

  try {
    const rows = await supabase("opportunities?" + filters.join("&"), {
      headers: { Accept: "application/json" },
      prefer: "return=representation"
    });
    return res.status(200).json({ category, opportunities: (rows || []).slice(0, 10) });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message, opportunities: [] });
  }
};
