/**
 * Recebe um evento por (sessão, etapa) toda vez que alguém vê uma tela
 * do quiz, grava numa aba "Eventos" e recalcula automaticamente 4
 * painéis (valores já computados pelo próprio script, não fórmulas —
 * evita o erro de "planilha em português usa ; em vez de ,"):
 *
 *   - "Funil": quantas sessões únicas chegaram em cada etapa e o % em
 *     relação à etapa 0 (entrada no quiz) — pra ver onde as pessoas
 *     abandonam.
 *   - "Acessos por Dia" / "Acessos por Semana" / "Acessos por Mês":
 *     quantas sessões novas entraram no quiz (etapa 0) em cada período.
 *
 * SETUP:
 * 1. Crie uma planilha nova no Google Sheets (pode ser a mesma de
 *    leads se você já tiver uma nesse projeto, ou uma nova só pra isso).
 * 2. Extensões → Apps Script. Apague o conteúdo padrão e cole este
 *    arquivo inteiro.
 * 3. Implantar → Nova implantação → tipo "App da Web".
 *    - Executar como: Eu (sua conta)
 *    - Quem pode acessar: Qualquer pessoa
 * 4. Autorize as permissões pedidas (é sua própria planilha).
 * 5. Copie a URL do App da Web gerada (termina em /exec) e me envie —
 *    eu colo ela na constante FUNIL_WEBHOOK_URL do quiz.
 *
 * As abas "Funil" e "Acessos por..." são recalculadas do zero a cada
 * evento recebido — não edite as células de dados delas manualmente,
 * porque a próxima gravação sobrescreve.
 */

const SHEET_EVENTOS = "Eventos";
const HEADERS_EVENTOS = [
  "Timestamp", "Data", "Semana", "Mês",
  "Sessão ID", "Etapa Índice", "Etapa Nome",
  "UTM Source", "UTM Campaign", "URL"
];

const SHEET_RESPOSTAS = "Respostas";
const HEADERS_RESPOSTAS = [
  "Timestamp", "Data", "Sessão ID", "Etapa Índice",
  "Pergunta", "Resposta", "UTM Source", "UTM Campaign"
];

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const tz = Session.getScriptTimeZone();
  const agora = new Date();

  // Trava: com várias visitas ao mesmo tempo, uma gravação esperava a
  // outra terminar em vez de atropelar (antes eventos se perdiam).
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (data.tipo === "resposta") {
      gravarResposta_(data, tz, agora);
    } else {
      gravarEvento_(data, tz, agora);
      atualizarPaineis_();
    }
  } finally {
    lock.releaseLock();
  }

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

// Leitura para o dashboard (site na Vercel): devolve as abas Eventos e
// Respostas em JSON, só para quem mandar a chave certa (?k=...).
// A chave fica só na cópia colada no Google, nunca no GitHub.
const DASH_KEY = "COLE_A_CHAVE_AQUI";

function doGet(e) {
  const k = (e && e.parameter && e.parameter.k) || "";
  if (!DASH_KEY || DASH_KEY === "COLE_A_CHAVE_AQUI" || k !== DASH_KEY) {
    return json_({ ok: false, erro: "chave" });
  }
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  return json_({
    ok: true,
    agora: new Date().toISOString(),
    eventos: lerAba_(ss, SHEET_EVENTOS, 2, 8),   // colunas B a I
    respostas: lerAba_(ss, SHEET_RESPOSTAS, 2, 5) // colunas B a F
  });
}

function lerAba_(ss, nome, colInicio, numCols) {
  const sheet = ss.getSheetByName(nome);
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, colInicio, sheet.getLastRow() - 1, numCols).getDisplayValues();
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// Respostas de cada pergunta vão para uma aba própria, uma linha por
// pergunta respondida (a última resposta antes de clicar em Continuar).
function gravarResposta_(data, tz, agora) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateSheetComCabecalho_(ss, SHEET_RESPOSTAS, HEADERS_RESPOSTAS);
  sheet.appendRow([
    agora,
    Utilities.formatDate(agora, tz, "yyyy-MM-dd"),
    data.session_id || "",
    data.etapa_indice,
    data.etapa_nome || "",
    data.resposta || "",
    data.utm_source || "",
    data.utm_campaign || ""
  ]);
}

function gravarEvento_(data, tz, agora) {
  const sheet = getOrCreateEventosSheet_();
  sheet.appendRow([
    agora,
    Utilities.formatDate(agora, tz, "yyyy-MM-dd"),
    Utilities.formatDate(agora, tz, "YYYY-'S'ww"),
    Utilities.formatDate(agora, tz, "yyyy-MM"),
    data.session_id || "",
    data.etapa_indice,
    data.etapa_nome || "",
    data.utm_source || "",
    data.utm_campaign || "",
    data.url || ""
  ]);
}

function getOrCreateEventosSheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = ss.getSheetByName(SHEET_EVENTOS);
  if (!sheet) sheet = ss.insertSheet(SHEET_EVENTOS);

  if (sheet.getLastRow() === 0) {
    const range = sheet.getRange(1, 1, 1, HEADERS_EVENTOS.length);
    range.setValues([HEADERS_EVENTOS]);
    sheet.setFrozenRows(1);
    range.setFontWeight("bold");
  }
  return sheet;
}

function atualizarPaineis_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const eventos = lerEventos_(ss);
  atualizarFunil_(ss, eventos);
  atualizarAcessos_(ss, eventos, "Acessos por Dia", function (ev) { return ev.data; });
  atualizarAcessos_(ss, eventos, "Acessos por Semana", function (ev) { return ev.semana; });
  atualizarAcessos_(ss, eventos, "Acessos por Mês", function (ev) { return ev.mes; });
}

function lerEventos_(ss) {
  const sheet = ss.getSheetByName(SHEET_EVENTOS);
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  const valores = sheet.getRange(2, 1, lastRow - 1, HEADERS_EVENTOS.length).getValues();
  return valores
    .filter(function (row) { return row[4]; }) // precisa ter Sessão ID
    .map(function (row) {
      return {
        data: row[1], semana: row[2], mes: row[3],
        sessionId: row[4], etapaIndice: row[5], etapaNome: row[6]
      };
    });
}

function atualizarFunil_(ss, eventos) {
  const sheet = getOrCreateSheetComCabecalho_(ss, "Funil", ["Etapa", "Nome", "Sessões Únicas", "% do Início"]);

  const porEtapa = {};
  eventos.forEach(function (ev) {
    const idx = ev.etapaIndice;
    if (idx === "" || idx === null || idx === undefined) return;
    if (!porEtapa[idx]) porEtapa[idx] = { nome: ev.etapaNome, sessoes: {} };
    porEtapa[idx].sessoes[ev.sessionId] = true;
  });

  const indices = Object.keys(porEtapa).map(Number).sort(function (a, b) { return a - b; });
  const base = indices.length ? Object.keys(porEtapa[indices[0]].sessoes).length : 0;

  const linhas = indices.map(function (idx) {
    const contagem = Object.keys(porEtapa[idx].sessoes).length;
    const pct = base > 0 ? contagem / base : 0;
    return [idx, porEtapa[idx].nome, contagem, pct];
  });

  limparEEscrever_(sheet, linhas, 4);
  if (linhas.length) sheet.getRange(2, 4, linhas.length, 1).setNumberFormat("0.0%");
}

function atualizarAcessos_(ss, eventos, nomeAba, chaveFn) {
  const sheet = getOrCreateSheetComCabecalho_(ss, nomeAba, ["Período", "Sessões (entraram no quiz)"]);

  const porPeriodo = {};
  eventos.forEach(function (ev) {
    if (Number(ev.etapaIndice) !== 0) return;
    const chave = chaveFn(ev);
    if (!porPeriodo[chave]) porPeriodo[chave] = {};
    porPeriodo[chave][ev.sessionId] = true;
  });

  const periodos = Object.keys(porPeriodo).sort().reverse();
  const linhas = periodos.map(function (p) {
    return [p, Object.keys(porPeriodo[p]).length];
  });

  limparEEscrever_(sheet, linhas, 2);
}

function getOrCreateSheetComCabecalho_(ss, nome, cabecalho) {
  let sheet = ss.getSheetByName(nome);
  if (!sheet) {
    sheet = ss.insertSheet(nome);
    const range = sheet.getRange(1, 1, 1, cabecalho.length);
    range.setValues([cabecalho]);
    range.setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function limparEEscrever_(sheet, linhas, numColunas) {
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, numColunas).clearContent();
  }
  if (linhas.length) {
    sheet.getRange(2, 1, linhas.length, numColunas).setValues(linhas);
  }
}
