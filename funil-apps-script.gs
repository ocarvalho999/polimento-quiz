/**
 * Recebe um evento por (sessão, etapa) toda vez que alguém vê uma tela
 * do quiz, grava numa aba "Eventos" e monta automaticamente 3 painéis
 * com fórmulas QUERY que se atualizam sozinhas conforme os dados chegam:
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
 * As abas "Funil" e "Acessos por..." são criadas automaticamente no
 * primeiro evento recebido. Se você editar as fórmulas manualmente,
 * elas NÃO são sobrescritas depois — o script só cria a aba se ela
 * ainda não existir.
 */

const SHEET_EVENTOS = "Eventos";
const HEADERS_EVENTOS = [
  "Timestamp", "Data", "Semana", "Mês",
  "Sessão ID", "Etapa Índice", "Etapa Nome",
  "UTM Source", "UTM Campaign", "URL"
];

function doPost(e) {
  const data = JSON.parse(e.postData.contents);
  const sheet = getOrCreateEventosSheet_();
  const tz = Session.getScriptTimeZone();
  const agora = new Date();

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

  garantirPaineis_();

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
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

function garantirPaineis_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  criarPainelFunil_(ss);
  criarPainelAcessos_(ss, "Acessos por Dia", "B");
  criarPainelAcessos_(ss, "Acessos por Semana", "C");
  criarPainelAcessos_(ss, "Acessos por Mês", "D");
}

function criarPainelFunil_(ss) {
  if (ss.getSheetByName("Funil")) return; // já existe, não mexe
  const sheet = ss.insertSheet("Funil");

  sheet.getRange("A1:D1").setValues([["Etapa", "Nome", "Sessões Únicas", "% do Início"]]);
  sheet.getRange("A1:D1").setFontWeight("bold");
  sheet.setFrozenRows(1);

  sheet.getRange("A2").setFormula(
    '=QUERY(' + SHEET_EVENTOS + '!E2:G, ' +
    '"select F, G, count(E) where F is not null group by F, G order by F ' +
    'label F \'Etapa\', G \'Nome\', count(E) \'Sessões Únicas\'", 0)'
  );

  // % em relação à etapa 0 (linha 2). Cobre até 9 etapas (índices 0-8) —
  // se o quiz ganhar mais telas no futuro, é só arrastar a fórmula pra baixo.
  for (let linha = 2; linha <= 10; linha++) {
    sheet.getRange("D" + linha).setFormula('=IFERROR(C' + linha + '/C$2, "")');
    sheet.getRange("D" + linha).setNumberFormat("0.0%");
  }

  sheet.autoResizeColumns(1, 4);
}

function criarPainelAcessos_(ss, nomeAba, colunaAgrupamento) {
  if (ss.getSheetByName(nomeAba)) return; // já existe, não mexe
  const sheet = ss.insertSheet(nomeAba);

  sheet.getRange("A1:B1").setValues([["Período", "Sessões (entraram no quiz)"]]);
  sheet.getRange("A1:B1").setFontWeight("bold");
  sheet.setFrozenRows(1);

  sheet.getRange("A2").setFormula(
    '=QUERY(' + SHEET_EVENTOS + '!B2:F, ' +
    '"select ' + colunaAgrupamento + ', count(E) where F=0 group by ' + colunaAgrupamento + ' ' +
    'order by ' + colunaAgrupamento + ' desc ' +
    'label ' + colunaAgrupamento + ' \'Período\', count(E) \'Sessões\'", 0)'
  );

  sheet.autoResizeColumns(1, 2);
}
