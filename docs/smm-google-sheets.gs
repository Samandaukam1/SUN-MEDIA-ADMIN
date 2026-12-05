/**
 * SUN MEDIA — Smm Api → Google Sheets ("Claud" varag'i).
 *
 * Server (sunmediagroup.uz) har daqiqada yangi / o'zgargan buyurtmalarni shu web-ilovaga yuboradi; bu kod ularni
 * "Claud" varag'iga yozadi yoki mavjud qatorni yangilaydi. Qator kaliti yashirin K ustunida ("SYNC ID") turadi.
 *
 * O'rnatish (bir marta):
 *   1. script.google.com → New project (yoki Sheets → Kengaytmalar → Apps Script) → shu kodni to'liq qo'ying → Saqlash.
 *      Alohida loyihada SPREADSHEET_ID bo'yicha ochiladi.
 *   2. Chapda ⚙️ Project Settings → Script Properties → Add: SECRET = <serverdagi SMM_SHEET_SECRET bilan bir xil>.
 *   3. Deploy → New deployment → turi "Web app" → Execute as: Me, Who has access: Anyone → Deploy → ruxsat bering.
 *   4. Chiqqan ".../exec" havolani serverga SMM_SHEET_WEBHOOK_URL qilib qo'ying.
 *
 * PROJECT qanday topiladi (topilmasa bo'sh qoladi, qo'lda yozilgan PROJECT hech qachon ustidan yozilmaydi):
 *   a) "SMM Loyihalar" varag'i bo'lsa: A = username yoki havola, B = loyiha nomi (aniq moslik);
 *   b) havola yoki profil kartasidagi username loyiha nomiga mos kelsa (sunmediauz → SUN MEDIA);
 *   c) video havolasi (reel kodi) kitobning boshqa varag'ida qaysi loyiha qatorida turgan bo'lsa;
 *   d) shu varaqda avval xuddi shu profil / video qaysi loyihaga yozilgan bo'lsa.
 */

var SPREADSHEET_ID = '1sCfzMd2cK-_TyBB5-_SaBzxb2363IuN9k8nGroyrH5U';
var SHEET_NAME = 'Claud';
var HEADER_ROW = 5;
var FIRST_ROW = 6;
var KEY_COL = 11; // K
var MAP_SHEET = 'SMM Loyihalar';
// Loyiha nomlari shu ustunlardan yig'iladi (varaq → ustun raqamlari).
var PROJECT_SOURCES = { Hisobot: [2], SUN: [2, 8], Plan: [3], TARGET: [1], Claud: [2] };
var NOT_PROJECT = /^(project|proekt|profil|data|kun|berildi|video.*|sun media (admin|target|plan|claud|instagram).*)$/i;

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    if (!secret || body.secret !== secret) return json_({ ok: false, error: 'secret' });
    if (!Array.isArray(body.rows)) return json_({ ok: false, error: 'rows' });
    lock.waitLock(20000);
    var written = writeRows_(body.rows);
    return json_({ ok: true, written: written });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message ? err.message : err).slice(0, 500) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function doGet() {
  return json_({ ok: true, sheet: SHEET_NAME });
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function writeRows_(rows) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) throw new Error('"' + SHEET_NAME + '" varag‘i topilmadi');
  ensureKeyColumn_(sh);

  var last = Math.max(sh.getLastRow(), FIRST_ROW);
  var data = sh.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, KEY_COL).getValues();
  var rowOfKey = {};
  for (var i = 0; i < data.length; i++) if (data[i][KEY_COL - 1]) rowOfKey[data[i][KEY_COL - 1]] = FIRST_ROW + i;
  var finder = projectFinder_(ss, data);
  var types = typeOptions_(sh);

  var written = [];
  rows.forEach(function (r) {
    if (!r || !/^[op]:[0-9a-f-]{36}$/.test(r.key)) return;
    var row = rowOfKey[r.key];
    if (!row) {
      row = firstEmptyRow_(data);
      data[row - FIRST_ROW] = data[row - FIRST_ROW] || [];
      data[row - FIRST_ROW][KEY_COL - 1] = r.key;
      data[row - FIRST_ROW][0] = r.date || '-';
      rowOfKey[r.key] = row;
    }
    var currentProject = String(sh.getRange(row, 2).getValue() || '').trim();
    var project = currentProject || finder(r);
    var values = [[
      text_(r.date), project, text_(r.active), text_(r.until), pickType_(r.type, types),
      text_(r.start), text_(r.done), text_(r.waiting), text_(r.som), text_(r.url),
    ]];
    sh.getRange(row, 1, 1, 10).setValues(values);
    sh.getRange(row, KEY_COL).setValue(r.key);
    finder.learn(r, project);
    written.push(r.key);
  });
  return written;
}

// Sana va sonlar Sheets o'zi o'girib yubormasligi uchun matn sifatida yoziladi ("05.12.2026", "1 439").
function text_(v) {
  v = v == null ? '' : String(v);
  return v && /^[0-9.,\s+-]+$/.test(v) && !/\s/.test(v.slice(-1)) ? "'" + v : v;
}

function ensureKeyColumn_(sh) {
  var head = sh.getRange(HEADER_ROW, KEY_COL);
  if (head.getValue() !== 'SYNC ID') {
    head.setValue('SYNC ID');
    sh.hideColumns(KEY_COL);
  }
}

function firstEmptyRow_(data) {
  for (var i = 0; i < data.length; i++) {
    var empty = true;
    for (var c = 0; c < 10; c++) if (String(data[i][c] || '').trim()) { empty = false; break; }
    if (empty && !data[i][KEY_COL - 1]) return FIRST_ROW + i;
  }
  return FIRST_ROW + data.length;
}

function typeOptions_(sh) {
  try {
    var rule = sh.getRange(FIRST_ROW, 5).getDataValidation();
    if (!rule) return [];
    var args = rule.getCriteriaValues();
    if (rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return args[0] || [];
    if (rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
      return args[0].getValues().map(function (x) { return String(x[0] || '').trim(); }).filter(String);
    }
  } catch (_) {}
  return [];
}

// "Follower" ↔ "Followers", "Views" ↔ "View": ro'yxatdagi eng yaqin variant; topilmasa serverdagi nom.
function pickType_(type, options) {
  if (!type) return '';
  var t = norm_(type).replace(/s$/, '');
  for (var i = 0; i < options.length; i++) if (norm_(options[i]).replace(/s$/, '') === t) return options[i];
  return type;
}

function norm_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
}

function shortcode_(url) {
  var m = /instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})/.exec(String(url || ''));
  return m ? m[1] : '';
}

function projectFinder_(ss, ownData) {
  var projects = {};
  Object.keys(PROJECT_SOURCES).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh || sh.getLastRow() < 1) return;
    var vals = sh.getRange(1, 1, sh.getLastRow(), Math.max.apply(null, PROJECT_SOURCES[name])).getValues();
    vals.forEach(function (row) {
      PROJECT_SOURCES[name].forEach(function (c) {
        var v = String(row[c - 1] || '').trim();
        if (v && v.length <= 40 && norm_(v).length >= 3 && /[A-Za-zА-Яа-я]/.test(v) && !/[$%]/.test(v) && !NOT_PROJECT.test(v)) projects[v] = norm_(v);
      });
    });
  });

  var explicit = {};
  var map = ss.getSheetByName(MAP_SHEET);
  if (map && map.getLastRow() >= 1) {
    map.getRange(1, 1, map.getLastRow(), 2).getValues().forEach(function (r) {
      var k = String(r[0] || '').trim(), p = String(r[1] || '').trim();
      if (!k || !p) return;
      explicit[shortcode_(k) || norm_(k.replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, ''))] = p;
    });
  }

  // Shu varaqdagi avvalgi qatorlar: profil / video → loyiha.
  var seen = {};
  ownData.forEach(function (row) {
    var p = String(row[1] || '').trim(), url = String(row[9] || '');
    if (!p || !url) return;
    var sc = shortcode_(url);
    if (sc) seen[sc] = p;
    var u = /instagram\.com\/([A-Za-z0-9._]+)\/?(\?|$)/.exec(url);
    if (u) seen[norm_(u[1])] = p;
  });

  // Reel kodi → loyiha (boshqa varaqlardan), kerak bo'lganda bir marta quriladi. Havoladan chapdagi eng yaqin loyiha
  // katagi (SUN: H "PROEKT" → J "QAYSI VIDEO"), bo'lmasa yuqoridagi bo'lim sarlavhasi (TARGET: "STATUS DENTAL" ostidagi videolar).
  var codeIndex = null;
  function byCode(code) {
    if (codeIndex === null) {
      codeIndex = {};
      ss.getSheets().forEach(function (sh) {
        if (sh.getName() === SHEET_NAME || sh.getLastRow() < 1 || sh.getLastColumn() < 1) return;
        var vals = sh.getRange(1, 1, Math.min(sh.getLastRow(), 3000), Math.min(sh.getLastColumn(), 30)).getValues();
        var section = '';
        vals.forEach(function (row) {
          var cells = row.map(function (c) { return String(c || '').trim(); });
          var filled = cells.filter(function (c) { return c && c !== 'false' && c !== 'FALSE'; });
          if (filled.length === 1 && projects[filled[0]]) { section = filled[0]; return; }
          cells.forEach(function (cell, ci) {
            var sc = shortcode_(cell);
            if (!sc || codeIndex[sc]) return;
            var hit = '';
            for (var k = ci - 1; k >= 0 && !hit; k--) if (projects[cells[k]]) hit = cells[k];
            if (hit || section) codeIndex[sc] = hit || section;
          });
        });
      });
    }
    return codeIndex[code] || '';
  }

  function byUsername(u) {
    var n = norm_(u);
    if (n.length < 3) return '';
    var best = '', bestLen = 0;
    Object.keys(projects).forEach(function (p) {
      var pn = projects[p];
      if ((n.indexOf(pn) >= 0 || (n.length >= 4 && pn.indexOf(n) >= 0)) && pn.length > bestLen) { best = p; bestLen = pn.length; }
    });
    return best;
  }

  var find = function (r) {
    var code = shortcode_(r.url);
    var user = norm_(r.username);
    return (code && explicit[code]) || (user && explicit[user]) ||
      (user && byUsername(r.username)) || (code && byCode(code)) ||
      (code && seen[code]) || (user && seen[user]) || '';
  };
  find.learn = function (r, project) {
    if (!project) return;
    var code = shortcode_(r.url);
    if (code) seen[code] = project;
    if (r.username) seen[norm_(r.username)] = project;
  };
  return find;
}
