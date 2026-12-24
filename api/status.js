module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ configured: false, error: "Método não permitido." });
  }

  const configured = Boolean(
    process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET
  );

  return res.status(200).json({
    configured,
    message: configured
      ? "Credenciais encontradas no ambiente deste deploy."
      : "Credenciais não encontradas no ambiente deste deploy."
  });
};
