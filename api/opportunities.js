const { configured, supabase } = require("../lib/database");

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Método não permitido." });
  }

  if (!configured()) {
    return res.status(503).json({
      error: "Banco de dados ainda não configurado.",
      opportunities: []
    });
  }

  try {
    const rows = await supabase(
      "opportunities?select=*&sales_count=gte.1&sales_count=lte.10&status=eq.qualified&order=detected_at.desc&limit=10",
      { headers: { Accept: "application/json" }, prefer: "return=representation" }
    );
    return res.status(200).json({ opportunities: rows || [] });
  } catch (error) {
    return res.status(error.status || 500).json({ error: error.message });
  }
};
