function getShopeeConnectionStatus() {
  const credentialsConfigured = Boolean(
    process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET
  );
  return {
    credentialsConfigured,
    apiAdapterReady: true,
    message: credentialsConfigured
      ? "Integração configurada para consultas manuais."
      : "Código da integração pronto; faltam as credenciais nas variáveis de ambiente da hospedagem."
  };
}

module.exports = { getShopeeConnectionStatus };
