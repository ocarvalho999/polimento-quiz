// Recebe os avisos de venda da Lastlink e põe o comprador na lista certa do Brevo.
// O Brevo envia os e-mails com data. Só nome e e-mail são repassados.
//
// Variáveis de ambiente (Vercel → Settings → Environment Variables):
//   BREVO_API_KEY         chave de API do Brevo
//   LASTLINK_WEBHOOK_KEY  senha que vai no fim da URL do webhook: /api/lastlink?k=SENHA

const crypto = require("crypto");

// Números das listas no Brevo (não são segredo).
const PRODUTOS = [
  { nome: "farol lucrativo", lista: 3 },
  { nome: "kit clientes na mao", lista: 4 },
  { nome: "acompanhamento do primeiro farol", lista: 5 },
];
const ATRIBUTO_NOME = "NOME";
const ENTRA = new Set(["Purchase_Order_Confirmed"]);
const SAI = new Set(["Payment_Refund", "Payment_Chargeback"]);
const API = "https://api.brevo.com/v3/contacts";

const limpo = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();

function criar(produtos) {
  return async function handler(req, res) {
    if (req.method !== "POST") { res.status(405).end(); return; }
    const chave = (process.env.BREVO_API_KEY || "").trim(), senha = (process.env.LASTLINK_WEBHOOK_KEY || "").trim();
    if (!chave || !senha) { res.status(503).json({ erro: "configuracao" }); return; }
    const k = (req.query && req.query.k) || "";
    if (!crypto.timingSafeEqual(hash(k), hash(senha))) { res.status(401).end(); return; }

    let b = req.body;
    try { if (typeof b === "string") b = JSON.parse(b); } catch (e) { b = null; }
    if (!b || !b.Event) { res.status(400).end(); return; }
    if (b.IsTest) { res.status(200).json({ teste: true, evento: b.Event }); return; }
    const entra = ENTRA.has(b.Event), sai = SAI.has(b.Event);
    if (!entra && !sai) { res.status(200).json({ ignorado: true }); return; }

    const d = b.Data || {}, email = limpo(d.Buyer && d.Buyer.Email);
    const nomes = (d.Products || []).map((p) => limpo(p.Name));
    const achados = produtos.filter((p) => nomes.includes(p.nome));
    if (!/^\S+@\S+\.\S+$/.test(email)) { res.status(400).end(); return; }
    if (!achados.length) { res.status(200).json({ ignorado: true }); return; }
    const listas = achados.map((p) => p.lista);
    if (listas.some((l) => !l)) { res.status(503).json({ erro: "lista" }); return; }

    const brevo = (url, corpo) => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "api-key": chave },
      body: JSON.stringify(corpo),
    });
    try {
      const rs = entra
        ? [await brevo(API, {
            email, listIds: listas, updateEnabled: true,
            attributes: { [ATRIBUTO_NOME]: String(d.Buyer.Name || "").trim().split(/\s+/)[0].slice(0, 60) },
          })]
        : await Promise.all(listas.map((l) => brevo(API + "/lists/" + l + "/contacts/remove", { emails: [email] })));
      // Remover quem já não está na lista devolve 400: não é falha.
      const ok = rs.every((r) => r.ok || (sai && r.status === 400));
      if (!ok) console.error("Brevo", b.Event, rs.map((r) => r.status).join(",")); // sem dados do comprador
      res.status(ok ? 200 : 502).json({ ok });
    } catch (e) {
      console.error("Brevo falhou", e && e.message);
      res.status(502).json({ ok: false });
    }
  };
}

module.exports = criar(PRODUTOS);
module.exports.criar = criar;
