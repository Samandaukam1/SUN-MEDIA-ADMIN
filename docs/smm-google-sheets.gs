/**
 * SUN MEDIA — Smm Api → Google Sheets ("Claud" varag'i).
 *
 * Server (sunmediagroup.uz) har daqiqada yangi / o'zgargan buyurtmalarni shu web-ilovaga yuboradi; bu kod ularni
 * "Claud" varag'iga yozadi yoki mavjud qatorni yangilaydi. Qator kaliti qatorning ko'rinmas metadata'sida turadi
 * ("smm_sync"): ustun qo'shilmaydi, yashirilmaydi; saralansa ham qator bilan birga ko'chadi.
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
var META_KEY = 'smm_sync';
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
    if (body.check) return json_({ ok: true, columns: describe_() });
    if (Array.isArray(body.remove)) { lock.waitLock(20000); return json_({ ok: true, removed: removeRows_(body.remove) }); }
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
  // Eski versiya K5 ga yozgan sarlavha (endi kerak emas).
  var oldHead = sh.getRange(HEADER_ROW, 11);
  if (oldHead.getValue() === 'SYNC ID') oldHead.setValue('');

  var rowOfKey = {};
  sh.createDeveloperMetadataFinder().withKey(META_KEY).find().forEach(function (m) {
    var loc = m.getLocation();
    if (loc.getLocationType() === SpreadsheetApp.DeveloperMetadataLocationType.ROW) rowOfKey[m.getValue()] = loc.getRow().getRow();
  });
  var taken = {};
  Object.keys(rowOfKey).forEach(function (k) { taken[rowOfKey[k]] = true; });

  var last = Math.max(sh.getLastRow(), FIRST_ROW);
  var data = sh.getRange(FIRST_ROW, 1, last - FIRST_ROW + 1, 10).getValues();
  var defaults = sh.getRange(FIRST_ROW, 1, 1, 10).getDataValidations()[0];
  var kinds = kindsOf_(defaults, data);
  var finder = projectFinder_(ss, data, optionsOf_(defaults[1]) || []);

  var written = [];
  rows.forEach(function (r) {
    if (!r || !/^[op]:[0-9a-f-]{36}$/.test(r.key)) return;
    var row = rowOfKey[r.key];
    if (!row) {
      row = firstEmptyRow_(data, taken);
      taken[row] = true;
      rowOfKey[r.key] = row;
      sh.getRange(row + ':' + row).addDeveloperMetadata(META_KEY, r.key);
    }
    // Shu qatorning o'z qoidasi (dropdown) bo'lsa o'sha, bo'lmasa 6-qatorniki.
    var own = sh.getRange(row, 1, 1, 10).getDataValidations()[0];
    var rule = function (c) { return own[c] || defaults[c]; };
    var currentProject = String(sh.getRange(row, 2).getValue() || '').trim();
    var raw = [r.date, currentProject || finder(r), r.active, r.until, r.type, r.start, r.done, r.waiting, r.som, r.url];
    var values = raw.map(function (v, c) {
      if (c === 1 && currentProject) return sh.getRange(row, 2).getValue();
      return cell_(v, rule(c), kinds[c], c === 6);
    });
    var range = sh.getRange(row, 1, 1, 10);
    range.setValues([values]);
    values.forEach(function (v, c) {
      if (v instanceof Date) range.getCell(1, c + 1).setNumberFormat('dd.mm.yyyy');
      // SO'M: faqat son ("13 300"), "so'm" so'zisiz.
      else if (c === 8 && typeof v === 'number') range.getCell(1, c + 1).setNumberFormat('#,##0');
    });
    data[row - FIRST_ROW] = values;
    finder.learn(r, String(values[1] || ''));
    written.push(r.key);
  });
  return written;
}

// Har ustunda allaqachon nima turadi: sana, son yoki matn (qo'lda kiritilgan qatorlarga qarab).
function kindsOf_(rules, data) {
  var kinds = [];
  for (var c = 0; c < 10; c++) {
    var kind = isDateRule_(rules[c]) ? 'date' : '';
    for (var i = 0; !kind && i < data.length; i++) {
      var v = data[i][c];
      if (v === '' || v == null) continue;
      kind = v instanceof Date ? 'date' : typeof v === 'number' ? 'number' : 'text';
    }
    kinds.push(kind || 'text');
  }
  return kinds;
}

function isDateRule_(rule) {
  try { return !!rule && String(rule.getCriteriaType()).indexOf('DATE_') === 0; } catch (_) { return false; }
}

function isCheckbox_(rule) {
  try { return !!rule && rule.getCriteriaType() === SpreadsheetApp.DataValidationCriteria.CHECKBOX; } catch (_) { return false; }
}

// Dropdown variantlari (ro'yxat yoki boshqa oraliqdan); dropdown bo'lmasa null.
function optionsOf_(rule) {
  if (!rule) return null;
  try {
    var t = rule.getCriteriaType(), a = rule.getCriteriaValues();
    if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_LIST) return (a[0] || []).map(function (x) { return String(x).trim(); }).filter(String);
    if (t === SpreadsheetApp.DataValidationCriteria.VALUE_IN_RANGE) {
      return a[0].getValues().reduce(function (acc, r) { return acc.concat(r); }, [])
        .map(function (x) { return String(x == null ? '' : x).trim(); }).filter(String);
    }
  } catch (_) {}
  return null;
}

// Bitta katak: dropdown bo'lsa faqat o'zining varianti (mos kelmasa bo'sh), belgilash katagi bo'lsa true/false,
// sana ustuniga haqiqiy sana, son ustuniga son, qolganiga matn.
function cell_(value, rule, kind, isStatus) {
  if (isCheckbox_(rule)) return isStatus ? norm_(value).indexOf('complet') === 0 : !!value;
  if (value === '' || value == null) return '';
  var options = optionsOf_(rule);
  if (options) {
    if (isStatus) return pickStatus_(value, options);
    // "Story Views" → ro'yxatda faqat "Views" bo'lsa o'sha.
    return pick_(value, options) || pick_(String(value).split(/\s+/).pop(), options);
  }
  if (kind === 'date') {
    var m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(value));
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : text_(value);
  }
  if (kind === 'number') {
    var n = String(value).replace(/[^0-9,.\-]/g, '').replace(',', '.');
    return /^-?\d+(\.\d+)?$/.test(n) ? Number(n) : text_(value);
  }
  return text_(value);
}

var stem_ = function (x) { return norm_(x).replace(/ll/g, 'l').replace(/(ed|es|s)$/, ''); };

// "Follower" ↔ "Followers", "Like" ↔ "Likes", "SUN MEDIA" ↔ "Sun Media": ro'yxatdagi variantning o'zi; topilmasa ''.
function pick_(value, options) {
  var v = norm_(value), i;
  if (!v) return '';
  for (i = 0; i < options.length; i++) if (norm_(options[i]) === v) return options[i];
  for (i = 0; i < options.length; i++) if (stem_(options[i]) === stem_(value)) return options[i];
  for (i = 0; i < options.length; i++) {
    var o = norm_(options[i]);
    if (o.length >= 4 && (v.indexOf(o) === 0 || o.indexOf(v) === 0)) return options[i];
  }
  return '';
}

// Holat: Completed / Canceled / Partial → ro'yxatdagi ma'nodoshi (inglizcha, o'zbekcha yoki ruscha).
var STATUS_WORDS = {
  completed: ['complet', 'complat', 'done', 'finish', 'bajarildi', 'bajarilgan', 'tugadi', 'tugagan', 'yakun', 'tayyor', 'выполн', 'заверш', 'готов'],
  canceled: ['cancel', 'bekor', 'otmen', 'отмен', 'refund', 'qaytar'],
  // Qisman bajarilgan (qolgani qaytarilgan) ro'yxatda alohida variant bo'lmasa "Cancel" bo'ladi.
  partial: ['partial', 'qisman', 'chala', 'частич', 'cancel', 'bekor', 'отмен'],
};
function pickStatus_(value, options) {
  var exact = pick_(value, options);
  if (exact) return exact;
  var words = STATUS_WORDS[norm_(value)] || [];
  for (var i = 0; i < options.length; i++) {
    var o = String(options[i]).toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
    for (var w = 0; w < words.length; w++) if (o.indexOf(words[w]) >= 0) return options[i];
  }
  return '';
}

// Tekshiruv: har ustunning sarlavhasi, qoidasi (dropdown / sana / belgilash), turi va dropdown variantlari.
// Server kalit bilan { check: true } yuborsa qaytadi; Apps Script'da checkSetup → Run jurnalga chiqaradi.
function checkSetup() {
  describe_().forEach(function (c) { Logger.log(JSON.stringify(c)); });
}

function describe_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(SHEET_NAME);
  var heads = sh.getRange(HEADER_ROW, 1, 1, 10).getValues()[0];
  var rules = sh.getRange(FIRST_ROW, 1, 1, 10).getDataValidations()[0];
  var data = sh.getRange(FIRST_ROW, 1, Math.max(1, sh.getLastRow() - FIRST_ROW + 1), 10).getValues();
  var kinds = kindsOf_(rules, data);
  return heads.map(function (h, c) {
    return { col: c + 1, head: String(h), rule: rules[c] ? String(rules[c].getCriteriaType()) : null, kind: kinds[c], options: optionsOf_(rules[c]) };
  });
}

// Kalitlari berilgan qatorlarni tozalaydi (A–J qiymatlari va metadata; format va dropdown qoladi).
function removeRows_(keys) {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.openById(SPREADSHEET_ID);
  var sh = ss.getSheetByName(SHEET_NAME);
  var removed = [];
  sh.createDeveloperMetadataFinder().withKey(META_KEY).find().forEach(function (m) {
    if (keys.indexOf(m.getValue()) < 0) return;
    var row = m.getLocation().getRow().getRow();
    sh.getRange(row, 1, 1, 10).clearContent();
    removed.push(m.getValue());
    m.remove();
  });
  return removed;
}

// Matn ustunida sana / son ko'rinishidagi qiymat Sheets o'zi o'girmasligi uchun matn bo'lib yoziladi ("2000+", "1 439").
function text_(v) {
  v = v == null ? '' : String(v);
  return v && /^[0-9.,\s+-]+$/.test(v) ? "'" + v : v;
}

function firstEmptyRow_(data, taken) {
  for (var i = 0; i < data.length; i++) {
    if (taken[FIRST_ROW + i]) continue;
    var empty = true;
    for (var c = 0; c < 10; c++) if (String(data[i][c] || '').trim()) { empty = false; break; }
    if (empty) return FIRST_ROW + i;
  }
  var n = FIRST_ROW + data.length;
  while (taken[n]) n++;
  return n;
}

function norm_(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9а-яё]/g, '');
}

function shortcode_(url) {
  var m = /instagram\.com\/(?:[A-Za-z0-9._]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})/.exec(String(url || ''));
  return m ? m[1] : '';
}

function projectFinder_(ss, ownData, projectOptions) {
  var projects = {};
  projectOptions.forEach(function (p) { if (norm_(p).length >= 3) projects[p] = norm_(p); });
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
