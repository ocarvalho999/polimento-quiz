// API de Conversões da Meta (CAPI).
// O quiz manda aqui uma cópia de cada evento do pixel, com o mesmo eventID;
// esta função repassa para a Meta pelo servidor, com IP, navegador e cookies
// do clique. A Meta junta com o evento do navegador e conta uma vez só.
//
// Variáveis de ambiente (Vercel → Settings → Environment Variables):
//   META_CAPI_TOKEN       token gerado no Gerenciador de Eventos (obrigatório)
//   META_TEST_EVENT_CODE  código da aba "Testar eventos" (opcional, só para testar)
// Sem META_CAPI_TOKEN a função não envia nada.

const crypto = require("crypto");

const PIXEL_ID = "1393400136040676";
const GRAPH = "https://graph.facebook.com/v23.0/" + PIXEL_ID + "/events";
const HOST_PERMITIDO = "polimento-quiz.vercel.app";
const EVENTOS = new Set(["PageView", "QuizStart", "QuizProgress", "CompleteRegistration", "Lead", "InitiateCheckout"]);

const sha256 = (v) => crypto.createHash("sha256").update(String(v).trim().toLowerCase()).digest("hex");
const texto = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");

function lerCorpo(req) {
  if (req.body && typeof req.body === "object") return Promise.resolve(req.body);
  if (typeof req.body === "string") return Promise.resolve(JSON.parse(req.body || "{}"));
  return new Promise((resolve, reject) => {
    let s = "";
    req.on("data", (c) => { s += c; if (s.length > 20000) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(s || "{}")); } catch (e) { reject(e); } });
    req.on("error", reject);
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") { res.status(405).end(); return; }

  // Só aceita eventos vindos do próprio quiz.
  const origem = req.headers.origin || req.headers.referer || "";
  let hostOrigem = "";
  try { hostOrigem = new URL(origem).hostname; } catch (e) {}
  if (hostOrigem !== HOST_PERMITIDO) { res.status(403).end(); return; }

  const token = process.env.META_CAPI_TOKEN;
  if (!token) { res.status(204).end(); return; }

  let b;
  try { b = await lerCorpo(req); } catch (e) { res.status(400).end(); return; }
  if (!EVENTOS.has(b.event_name) || !b.event_id) { res.status(400).end(); return; }

  const ip = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const userData = {
    client_ip_address: ip || undefined,
    client_user_agent: req.headers["user-agent"] || undefined,
    fbp: texto(b.fbp, 200) || undefined,
    fbc: texto(b.fbc, 500) || undefined,
    external_id: b.external_id ? [sha256(texto(b.external_id, 100))] : undefined,
  };

  const customData = {};
  if (b.custom_data && typeof b.custom_data === "object") {
    for (const [k, v] of Object.entries(b.custom_data).slice(0, 20)) {
      if (typeof v === "string") customData[k] = v.slice(0, 200);
      else if (typeof v === "number" && Number.isFinite(v)) customData[k] = v;
    }
  }

  const payload = {
    data: [{
      event_name: b.event_name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: texto(b.event_id, 100),
      action_source: "website",
      event_source_url: texto(b.event_source_url, 1000) || undefined,
      user_data: userData,
      custom_data: customData,
    }],
  };
  if (process.env.META_TEST_EVENT_CODE) payload.test_event_code = process.env.META_TEST_EVENT_CODE;

  try {
    const r = await fetch(GRAPH + "?access_token=" + encodeURIComponent(token), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) console.error("CAPI", b.event_name, r.status, (await r.text()).slice(0, 300));
    res.status(r.ok ? 200 : 502).json({ ok: r.ok });
  } catch (e) {
    console.error("CAPI falhou", e && e.message);
    res.status(502).json({ ok: false });
  }
};
