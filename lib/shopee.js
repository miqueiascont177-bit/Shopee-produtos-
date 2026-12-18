/**
 * Shopee Affiliate Open API adapter.
 *
 * Intentionally not implemented with guessed endpoints or signatures.
 * The exact signing algorithm, request paths and available product fields
 * must come from the official documentation enabled for this affiliate account.
 */
function getShopeeConnectionStatus() {
  const hasCredentials = Boolean(
    process.env.SHOPEE_APP_ID && process.env.SHOPEE_APP_SECRET
  );

  return {
    credentialsConfigured: hasCredentials,
    apiAdapterReady: false,
    message: hasCredentials
      ? "Credenciais detectadas, mas falta implementar o adaptador conforme a documentação oficial liberada para esta conta."
      : "Aguardando aprovação da API e configuração segura das credenciais."
  };
}

async function searchProducts() {
  const status = getShopeeConnectionStatus();
  const error = new Error(status.message);
  error.status = 503;
  throw error;
}

module.exports = { getShopeeConnectionStatus, searchProducts };
