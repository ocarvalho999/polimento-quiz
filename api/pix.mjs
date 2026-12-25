// Pix gerado e não pago → aviso no Telegram do Bruno, 4min45 depois, com botão que
// abre o WhatsApp da pessoa com a mensagem escrita. Quem envia é o Bruno, com um toque.
// Webhook da Lastlink: evento "Fatura Criada" (Purchase_Request_Confirmed), URL /api/pix?k=SENHA
//
// Variáveis (Vercel → Settings → Environment Variables):
//   RECUPERACAO_PIX       "on" liga; qualquer outra coisa desliga
//   LASTLINK_WEBHOOK_KEY  a mesma do api/lastlink.js
//   BREVO_API_KEY         a mesma do api/lastlink.js (diz quem já pagou)
//   TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID   robô particular que avisa o Bruno
//   AULA_GRATIS_URL       opcional; aparece no aviso para mandar quando a pessoa responder
import crypto from "node:crypto";

export const config = { maxDuration: 300 };

const PRODUTO = "farol lucrativo";
const LISTA_ALUNOS = 3; // api/lastlink.js põe aqui quem pagou o curso
const ESPERA = 285000;
const FATURA = "https://invoices.lastlink.com/";
// Código do checkout → plano. O de R$ 29,90 é o mesmo no quiz e na página de vendas.
const ESSENCIAL = "C7A5A2EF2", PRO = "CAEAE45B1";
const BREVO = "https://api.brevo.com/v3/contacts";

const limpo = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const hash = (s) => crypto.createHash("sha256").update(String(s)).digest();
const env = (n) => (process.env[n] || "").trim();
const json = (o, status = 200) => Response.json(o, { status });
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

export function telefone(t) {
  let n = String(t || "").replace(/\D/g, "").replace(/^0+/, "");
  if (n.length === 10 || n.length === 11) n = "55" + n;
  return /^55[1-9]\d{9,10}$/.test(n) ? n : null;
}

// Só o que é Pix do curso, com telefone e fatura válidos. Devolve texto quando não serve.
export function ler(b) {
  const d = b.Data || {}, p = d.Purchase || {};
  if (b.Event !== "Purchase_Request_Confirmed") return "evento";
  if (limpo(p.Payment && p.Payment.PaymentMethod) !== "pix" || p.IsUpsell) return "nao_pix";
  if (!(d.Products || []).some((x) => limpo(x.Name) === PRODUTO)) return "produto";
  const c = d.Buyer || {}, fone = telefone(c.PhoneNumber), email = limpo(c.Email);
  const url = String(p.InvoiceUrl || p.InvoiceURL || "");
  if (!fone || !/^\S+@\S+\.\S+$/.test(email)) return "contato";
  const nome = String(c.Name || "").trim().split(/\s+/)[0].slice(0, 30);
  const valor = Number(p.Price && p.Price.Value);
  if (!(valor > 0)) return "valor";
  // A Lastlink diz de qual checkout veio; sem isso, o preço exato decide.
  const oferta = (String((d.Offer && d.Offer.Url) || "").match(/^https:\/\/lastlink\.com\/p\/([A-Z0-9]+)/i) || [])[1];
  const codigo = oferta ? oferta.toUpperCase() : valor === 47.9 ? PRO : valor === 29.9 ? ESSENCIAL : "";
  const fatura = url.startsWith(FATURA) && url.length > FATURA.length;
  return {
    fone, email, fatura, pro: codigo === PRO,
    // Sem link da fatura, vai o do checkout que a pessoa usou.
    link: fatura ? url : codigo ? `https://lastlink.com/p/${codigo}/checkout-payment/` : "",
    nome: nome ? nome[0].toUpperCase() + nome.slice(1).toLowerCase() : "",
    valor: valor.toFixed(2).replace(".", ","),
  };
}

const brevo = (caminho, opcoes) => fetch(BREVO + caminho, {
  ...opcoes, headers: { "Content-Type": "application/json", "api-key": env("BREVO_API_KEY") },
});

async function jaPagou(email) {
  for (let i = 0; i < 2; i++) {
    const r = await brevo("/" + encodeURIComponent(email));
    if (r.status === 404) return false;
    if (r.ok) return ((await r.json()).listIds || []).includes(LISTA_ALUNOS);
  }
  throw new Error("Brevo não respondeu"); // na dúvida, não manda
}

// Cada número gera 1 aviso na vida: o Brevo recusa o mesmo código duas vezes.
// Guarda só um código embaralhado, não o telefone.
async function reservar(fone) {
  const r = await brevo("", { method: "POST", body: JSON.stringify({ ext_id: "pix-" + hash(fone).toString("hex").slice(0, 40) }) });
  if (r.ok) return true;
  const e = await r.json().catch(() => ({}));
  if (e.code === "duplicate_parameter") return false;
  throw new Error("Brevo reserva " + r.status);
}

// O link do plano já vai na primeira mensagem, a pedido do Bruno (25/12/2026).
export function mensagem(v) {
  return `Oi${v.nome ? ", " + v.nome : ""}! Tudo bem? Aqui é da equipe do curso Farol Lucrativo, de restauração de faróis.

Vi que você gerou ${v.pro ? "o Pix do Plano PRO, de" : "um Pix de"} R$ ${v.valor}, mas o pagamento ainda não apareceu por aqui. Ficou alguma dúvida em que eu possa ajudar? Me responde só com o número:

1 - Medo de ser golpe
2 - Não entendi bem ${v.pro ? "o que vem no Plano PRO" : "como funciona o curso"}
3 - Tenho outra dúvida
${v.link ? `\nSe quiser concluir o pagamento, é por aqui: ${v.link}\n` : ""}
Se já pagou, pode desconsiderar.`;
}

// Respostas prontas, um botão cada. A opção 3 o Bruno responde na conversa.
export const respostas = (v) => [
  ["Respondeu 1: medo de golpe", "É normal ter esse receio. O pagamento é feito pela Lastlink, a plataforma onde o curso fica hospedado, e o acesso chega no seu e-mail depois que o Pix é confirmado. Você também tem 30 dias de garantia: se não gostar, é só pedir o dinheiro de volta. Quer que eu te mande o link do seu Pix de novo?"],
  ["Respondeu 2: como funciona", v.pro
    ? "O Plano PRO tem as aulas em vídeo, que ensinam passo a passo a restaurar faróis amarelados e foscos, e mais: o guia Vender e Cobrar, o grupo de alunos no WhatsApp, o desafio de 14 dias, a ficha para avaliar o farol e a calculadora de preço e lucro. Você assiste pelo celular, no seu ritmo. É um pagamento único, sem mensalidade. O que mais você quer saber?"
    : "É um curso em vídeo que ensina, passo a passo, a restaurar faróis amarelados e foscos, para você oferecer como serviço. Você assiste pelo celular, no seu ritmo. É um pagamento único, sem mensalidade. O que mais você quer saber?"],
  ...(v.link ? [["Mandar o link do Pix", v.fatura
    ? `Aqui está o seu Pix${v.pro ? " do Plano PRO" : ""}: ${v.link}\n\nSe já tiver vencido, me avisa que eu te ajudo.`
    : `Aqui está o link para concluir a sua compra${v.pro ? " do Plano PRO" : ""}: ${v.link}\n\nÉ só escolher Pix que ele gera um código novo.`]] : []),
];

const botao = (v, nome, texto) => [{ text: nome, url: `https://wa.me/${v.fone}${texto ? "?text=" + encodeURIComponent(texto) : ""}` }];

async function avisar(v) {
  const primeiro = botao(v, "Abrir WhatsApp com a mensagem", mensagem(v));
  const aula = env("AULA_GRATIS_URL");
  // Se o Telegram recusar os botões, tenta um aviso mais simples em vez de perder a venda.
  const tentativas = [[primeiro, ...respostas(v).map(([n, t]) => botao(v, n, t))], [primeiro], [botao(v, "Abrir WhatsApp")]];
  let st = "";
  for (const inline_keyboard of tentativas) {
    const r = await fetch(`https://api.telegram.org/bot${env("TELEGRAM_BOT_TOKEN")}/sendMessage`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: env("TELEGRAM_CHAT_ID"),
        text: `Pix não pago: ${v.nome || "sem nome"}, ${v.pro ? "Plano PRO, " : ""}R$ ${v.valor}\n\nToque no primeiro botão, confira e envie. Os outros são respostas prontas para quando a pessoa responder.` + (aula ? `\n\nAula grátis: ${aula}` : ""),
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard },
      }),
    }).catch(() => null); // o erro original traz o endereço com o token
    if (r && r.ok) return;
    st = r ? r.status : "fora do ar";
  }
  throw new Error("Telegram " + st);
}

export async function recuperar(v, espera = ESPERA) {
  try {
    await dormir(espera);
    if (env("RECUPERACAO_PIX") !== "on") return "desligado";
    if (await jaPagou(v.email)) { console.log("pix: ja pagou"); return "pago"; }
    if (!(await reservar(v.fone))) { console.log("pix: numero repetido"); return "repetido"; }
    await avisar(v);
    console.log("pix: avisado");
    return "avisado";
  } catch (e) {
    console.error("pix: falhou", e && e.message); // sem dados do comprador
    return "erro";
  }
}

export function criar(depois) {
  return async function POST(req) {
    const senha = env("LASTLINK_WEBHOOK_KEY");
    if (!senha) return json({ erro: "configuracao" }, 503);
    const k = new URL(req.url).searchParams.get("k") || "";
    if (!crypto.timingSafeEqual(hash(k), hash(senha))) return json({}, 401);
    const b = await req.json().catch(() => null);
    if (!b || !b.Event) return json({}, 400);
    if (b.IsTest) return json({ teste: true, evento: b.Event });
    if (env("RECUPERACAO_PIX") !== "on") return json({ desligado: true });
    const v = ler(b);
    if (typeof v === "string") {
      if (v !== "evento") console.log("pix: ignorado", v);
      return json({ ignorado: v });
    }
    if (!env("BREVO_API_KEY") || !env("TELEGRAM_BOT_TOKEN") || !env("TELEGRAM_CHAT_ID")) return json({ erro: "configuracao" }, 503);
    depois(recuperar(v)); // responde já à Lastlink e espera em segundo plano
    return json({ ok: true });
  };
}

export async function POST(req) {
  const { waitUntil } = await import("@vercel/functions");
  return criar(waitUntil)(req);
}
