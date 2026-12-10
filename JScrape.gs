/**
 * JScrape: pull Instagram bios and last 3 post captions into the sheet.
 * Uses Instagram's official Graph API (Business Discovery).
 *
 * Paste this whole file into Extensions > Apps Script, save, reload the sheet.
 * A "JScrape" menu appears at the top of the sheet.
 */

const GRAPH = 'https://graph.facebook.com/v21.0';
const DATA_TAB = 'IG data';
const BATCH_SIZE = 10;
const MAX_BATCH = 25;      // upper limit per click, to stay gentle with Instagram
const PAUSE_MS = 3000;     // wait between lookups; spacing them out makes blocks less likely

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('JScrape')
    .addItem('1. Save access token', 'saveToken')
    .addItem('2. Test connection', 'testConnection')
    .addSeparator()
    .addItem('Fetch Ambassadors…', 'fetchAmbassadors')
    .addItem('Fetch Affiliates…', 'fetchAffiliates')
    .addToUi();
}

/* ---------- setup ---------- */

function saveToken() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('Paste your long-lived access token', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const token = res.getResponseText().trim();
  const props = PropertiesService.getUserProperties();
  props.setProperty('IG_TOKEN', token);
  props.deleteProperty('IG_USER_ID');
  ui.alert('Token saved. Now run "2. Test connection".');
}

function testConnection() {
  const id = getMyIgId_();
  SpreadsheetApp.getUi().alert('Connected. Your Instagram business account ID is ' + id + '.');
}

function getToken_() {
  const t = PropertiesService.getUserProperties().getProperty('IG_TOKEN');
  if (!t) throw new Error('No token saved. Use JScrape > 1. Save access token first.');
  return t;
}

function getMyIgId_() {
  const props = PropertiesService.getUserProperties();
  const cached = props.getProperty('IG_USER_ID');
  if (cached) return cached;
  const data = call_(GRAPH + '/me/accounts?fields=' +
    encodeURIComponent('name,instagram_business_account{id,username}'));
  const page = (data.data || []).find(p => p.instagram_business_account);
  if (!page) {
    throw new Error('No Instagram Business/Creator account found on your Facebook Pages. ' +
      'Check that your Instagram is linked to your Page and the token has the right permissions.');
  }
  props.setProperty('IG_USER_ID', page.instagram_business_account.id);
  return page.instagram_business_account.id;
}

function call_(url) {
  const sep = url.indexOf('?') === -1 ? '?' : '&';
  let resp;
  try {
    resp = UrlFetchApp.fetch(url + sep + 'access_token=' + encodeURIComponent(getToken_()),
      { muteHttpExceptions: true });
  } catch (e) {
    // Never show the token in error messages
    throw new Error(String(e.message).replace(/access_token=[^&\s]*/g, 'access_token=HIDDEN'));
  }
  const body = JSON.parse(resp.getContentText());
  if (body.error) throw new Error(body.error.message);
  return body;
}

/* ---------- fetching ---------- */

function fetchAmbassadors() { askAndFetch_('Ambassadors'); }
function fetchAffiliates() { askAndFetch_('Affiliates'); }

// Ask how many accounts to fetch (1 to MAX_BATCH), defaulting to BATCH_SIZE
function askAndFetch_(tabName) {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt('Fetch ' + tabName,
    'How many accounts? (1 to ' + MAX_BATCH + ', leave blank for ' + BATCH_SIZE + ')',
    ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const text = res.getResponseText().trim();
  const n = text === '' ? BATCH_SIZE : parseInt(text, 10);
  if (!(n >= 1 && n <= MAX_BATCH)) {
    ui.alert('Please enter a number from 1 to ' + MAX_BATCH + '.');
    return;
  }
  fetchBatch_(tabName, n);
}

function fetchBatch_(tabName, batchSize) {
  const ss = SpreadsheetApp.getActive();
  const src = ss.getSheetByName(tabName);
  const out = getDataTab_(ss);
  const myId = getMyIgId_();

  // Rows already fetched for this tab
  const done = new Set(out.getDataRange().getValues().slice(1)
    .filter(r => r[0] === tabName && !String(r[4]).startsWith('Error'))  // errors are retried next time
    .map(r => String(r[1])));

  // Columns: A name, B URL, I intro message sent, L recent post mention
  const rows = src.getRange(2, 1, src.getLastRow() - 1, 12).getValues();
  // Rows whose name cell is highlighted (any fill other than white) are skipped
  const fills = src.getRange(2, 1, src.getLastRow() - 1, 1).getBackgrounds();
  let count = 0;
  for (let i = 0; i < rows.length && count < batchSize; i++) {
    const rowNum = i + 2;
    const [name, url] = rows[i];
    const introSent = rows[i][8];
    const recent = rows[i][11];
    const highlighted = !['#ffffff', '#fff', ''].includes(String(fills[i][0]).toLowerCase());
    if (!name || !url || introSent || recent || highlighted || done.has(String(rowNum))) continue;

    const username = usernameFromUrl_(url);
    let record;
    try {
      const fields = 'business_discovery.username(' + username + ')' +
        '{username,name,biography,followers_count,media.limit(12){caption,timestamp,permalink}}';
      const data = call_(GRAPH + '/' + myId + '?fields=' + encodeURIComponent(fields));
      const bd = data.business_discovery;
      // Sort by date ourselves so pinned posts can't push out newer ones
      const media = ((bd.media && bd.media.data) || [])
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
        .slice(0, 3);
      const post = n => media[n] ? (media[n].timestamp.slice(0, 10) + ': ' + (media[n].caption || '(no caption)')) : '';
      const link = n => media[n] ? media[n].permalink : '';
      record = [tabName, rowNum, name, username, 'OK', bd.biography || '',
        post(0), post(1), post(2), link(0), link(1), link(2), new Date()];
    } catch (e) {
      const msg = /cannot be found|does not exist|Invalid user id/i.test(e.message)
        ? 'Not available (personal or private account): paste captions manually'
        : 'Error: ' + e.message;
      record = [tabName, rowNum, name, username, msg, '', '', '', '', '', '', '', new Date()];
      // Stop the batch on a block or token problem instead of failing every row
      if (/blocked|access token|session has expired|rate limit|too many calls/i.test(e.message)) {
        out.appendRow(record);
        SpreadsheetApp.getUi().alert('Instagram stopped the fetch: ' + e.message +
          '\n\nNothing is lost. Fix the issue, then run Fetch again to retry.');
        return;
      }
    }
    out.appendRow(record);
    count++;
    Utilities.sleep(PAUSE_MS);
  }
  SpreadsheetApp.getUi().alert('Fetched ' + count + ' ' + tabName + ' accounts. See the "' + DATA_TAB + '" tab.');
}

function usernameFromUrl_(url) {
  return String(url).replace(/\\/g, '')
    .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
    .split(/[/?#]/)[0].replace(/^@/, '').trim();
}

function getDataTab_(ss) {
  let sh = ss.getSheetByName(DATA_TAB);
  if (!sh) {
    sh = ss.insertSheet(DATA_TAB);
    sh.appendRow(['Tab', 'Row', 'Name', 'Username', 'Status', 'Bio',
      'Post 1 (newest)', 'Post 2', 'Post 3', 'Post 1 link', 'Post 2 link', 'Post 3 link', 'Fetched at']);
    sh.setFrozenRows(1);
    sh.getRange('1:1').setFontWeight('bold');
    sh.setColumnWidths(6, 4, 300);
    sh.getRange('F:I').setWrap(true);
  }
  return sh;
}
