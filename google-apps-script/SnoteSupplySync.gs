/**
 * Snote Supply Google Sheets → Supabase sync
 * Bound to the uploaded SupplyBook Google Sheet.
 * Run installSnoteSync() once from Apps Script and approve Google permissions.
 */
const SNOTE_SPREADSHEET_ID = '1ZfMvgyL2eoMe8BPSwJjukRPiTW3TUxNp';
const SNOTE_SYNC_ENDPOINT = 'https://jvkkksiqihoddvheysak.supabase.co/functions/v1/supply-sheet-sync';
const SNOTE_TOKEN_PROPERTY = 'SNOTE_SUPPLY_SYNC_TOKEN';

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Snote Sync')
    .addItem('Connect / Install Auto Sync', 'installSnoteSync')
    .addItem('Sync All Weeks Now', 'syncAllSheets')
    .addToUi();
}

function installSnoteSync() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Connect Snote Supply',
    'Paste the private Snote sync token supplied by the Snote administrator. It will be stored in this Apps Script project, not in the spreadsheet cells.',
    ui.ButtonSet.OK_CANCEL
  );
  if (response.getSelectedButton() !== ui.Button.OK) return;
  const token = response.getResponseText().trim();
  if (token.length < 40) {
    ui.alert('The token is incomplete. Please paste the full token.');
    return;
  }
  PropertiesService.getScriptProperties().setProperty(SNOTE_TOKEN_PROPERTY, token);

  // Replace duplicate triggers so every edit/change causes a fresh full snapshot.
  ScriptApp.getProjectTriggers().forEach(t => {
    if (['syncAllSheets', 'handleSnoteSheetChange'].includes(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('handleSnoteSheetChange').forSpreadsheet(SNOTE_SPREADSHEET_ID).onEdit().create();
  ScriptApp.newTrigger('handleSnoteSheetChange').forSpreadsheet(SNOTE_SPREADSHEET_ID).onChange().create();

  const result = syncAllSheets();
  ui.alert('Snote connection test', 'Initial sync completed. Rows sent: ' + result.received + '. Auto sync triggers are installed.', ui.ButtonSet.OK);
}

function handleSnoteSheetChange(e) {
  // Ignore formatting-only changes when an edit event has no range.
  if (e && e.changeType && e.changeType === 'FORMAT') return;
  syncAllSheets();
}

function syncAllSheets() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { received: 0, skipped: true };
  try {
    const token = PropertiesService.getScriptProperties().getProperty(SNOTE_TOKEN_PROPERTY);
    if (!token) throw new Error('Snote sync is not connected. Use Snote Sync → Connect / Install Auto Sync first.');

    const ss = SpreadsheetApp.openById(SNOTE_SPREADSHEET_ID);
    const sheets = ss.getSheets();
    const rows = [];
    sheets.forEach(sheet => {
      const name = sheet.getName().trim();
      const match = name.match(/^(?:week\s*)?(\d{1,2})$/i);
      if (!match) return; // Ignore cover, summary and non-week tabs.
      const weekNumber = Number(match[1]);
      if (weekNumber < 1 || weekNumber > 53) return;

      const values = sheet.getDataRange().getDisplayValues();
      if (!values.length) return;
      const headerInfo = findHeaderRow(values);
      if (!headerInfo) return;
      const { headerIndex, headers } = headerInfo;

      for (let r = headerIndex + 1; r < values.length; r++) {
        const line = values[r];
        if (line.every(v => String(v).trim() === '')) continue;
        const data = {};
        headers.forEach((h, c) => {
          if (h) data[h] = line[c] === undefined ? '' : line[c];
        });
        // Skip totals and empty spacer rows, but preserve any genuine record with an Article or Plan.
        const article = findValue(data, ['article', 'article no', 'articleno']);
        const plan = findValue(data, ['plan']);
        const dept = findValue(data, ['dept', 'department']);
        if (!article && !plan && !dept) continue;
        rows.push({
          sheetName: name,
          weekNumber: weekNumber,
          rowNumber: r + 1,
          data: data
        });
      }
    });

    const batchId = Utilities.getUuid();
    const payload = {
      spreadsheetId: SNOTE_SPREADSHEET_ID,
      batchId: batchId,
      fullSnapshot: true,
      rows: rows
    };
    const response = UrlFetchApp.fetch(SNOTE_SYNC_ENDPOINT, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-snote-sync-token': token },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    const status = response.getResponseCode();
    const body = JSON.parse(response.getContentText() || '{}');
    if (status < 200 || status >= 300 || !body.ok) {
      throw new Error('Snote sync failed (' + status + '): ' + (body.error || response.getContentText()));
    }
    PropertiesService.getScriptProperties().setProperty('SNOTE_LAST_SYNC', body.syncedAt || new Date().toISOString());
    PropertiesService.getScriptProperties().setProperty('SNOTE_LAST_COUNT', String(body.received || rows.length));
    return body;
  } finally {
    lock.releaseLock();
  }
}

function findHeaderRow(values) {
  const known = ['lab', 'link', 'dept', 'department', 'plan', 'article', 'pho', 'photo', 'c/h', 'ch', 'pairs', 'f/s', 'fs', '680/bl', 'remarks', 'remark'];
  let best = null;
  for (let i = 0; i < Math.min(values.length, 12); i++) {
    const headers = values[i].map(v => String(v).trim());
    const normalized = headers.map(v => v.toLowerCase());
    const score = normalized.filter(v => known.includes(v)).length;
    if (score >= 3 && (!best || score > best.score)) best = { headerIndex: i, headers, score };
  }
  return best;
}

function findValue(data, names) {
  const wanted = names.map(n => n.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const key = Object.keys(data).find(k => wanted.includes(k.toLowerCase().replace(/[^a-z0-9]/g, '')));
  return key ? String(data[key] || '').trim() : '';
}
