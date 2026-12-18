const supabaseUrl = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

function configured() {
  return Boolean(supabaseUrl && serviceKey);
}

async function supabase(path, options = {}) {
  if (!configured()) {
    const error = new Error("Banco de dados não configurado. Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.");
    error.status = 503;
    throw error;
  }

  const response = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: options.prefer || "return=representation",
      ...options.headers
    }
  });

  const body = await response.text();
  if (!response.ok) {
    const error = new Error(body || `Falha no banco de dados: HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return body ? JSON.parse(body) : null;
}

module.exports = { configured, supabase };
