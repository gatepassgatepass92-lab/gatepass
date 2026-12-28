var SECRET = 'gatepass-gas-secret-2026';

function getSS() {
  return SpreadsheetApp.getActiveSpreadsheet();
}

function getOrCreateSheet(name, headers) {
  var ss = getSS();
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  } else if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  return sh;
}

function sha256(str) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(str || ''), Utilities.Charset.UTF_8);
  return raw.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function signToken(payload) {
  var exp = Date.now() + 12 * 3600 * 1000;
  var data = { id: payload.id, name: payload.name, role: payload.role, flatNo: payload.flatNo || '', exp: exp };
  var b64 = Utilities.base64EncodeWebSafe(JSON.stringify(data));
  var sig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(b64, SECRET));
  return b64 + '.' + sig;
}

function verifyToken(token) {
  if (!token || token.indexOf('.') === -1) throw new Error('Please login again');
  var parts = token.split('.');
  var expected = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(parts[0], SECRET));
  if (parts[1] !== expected) throw new Error('Please login again');
  var data = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[0])).getDataAsString());
  if (!data.exp || data.exp < Date.now()) throw new Error('Please login again');
  return data;
}

function normFlat(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sheetRows(sh) {
  var vals = sh.getDataRange().getValues();
  if (vals.length <= 1) return [];
  var headers = vals[0];
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var obj = { _row: i + 1 };
    for (var j = 0; j < headers.length; j++) obj[headers[j]] = vals[i][j];
    out.push(obj);
  }
  return out;
}

function ensureUsersSeeded() {
  var sh = getOrCreateSheet('Users', ['_id', 'name', 'username', 'password', 'role', 'flatNo', 'phone']);
  if (sh.getLastRow() <= 1) {
    var seed = [
      ['u-admin', 'Admin', 'admin', sha256('admin@123'), 'admin', '', ''],
      ['u-guard', 'Security Guard', 'guard', sha256('Guard@123'), 'guard', '', ''],
      ['u-r1', 'Vishwa', 'vishwa', sha256('Vishwa@123'), 'resident', 'A-101', '6366118850'],
      ['u-r2', 'Manjunath', 'manjunath', sha256('Manjunath@123'), 'resident', 'A-102', '8904637524'],
      ['u-r3', 'Anil', 'anil', sha256('Anil@123'), 'resident', 'A-103', '8431712924'],
      ['u-r4', 'Harish', 'harish', sha256('Harish@123'), 'resident', 'A-104', '8105487112'],
      ['u-r5', 'Gayathri', 'gayathri', sha256('Gayathri@123'), 'resident', 'A-105', '8220589949']
    ];
    seed.forEach(function (r) { sh.appendRow(r); });
  }
  return sh;
}

function getEntriesSheet() {
  return getOrCreateSheet('Entries', [
    '_id', 'visitorName', 'entryType', 'company', 'phone', 'vehicleNo',
    'whomToMeet', 'purpose', 'approvalStatus', 'decisionBy', 'decisionAt',
    'locationJson', 'guard', 'inTime', 'outTime', 'photo'
  ]);
}

function getRequestsSheet() {
  return getOrCreateSheet('Requests', [
    '_id', 'passCode', 'visitorName', 'phone', 'vehicleNo', 'purpose',
    'flatNo', 'residentId', 'residentName', 'expectedAt', 'status', 'entryId', 'createdAt'
  ]);
}

function getProfilesSheet() {
  return getOrCreateSheet('Profiles', [
    'phone', 'visitorName', 'entryType', 'company', 'vehicleNo', 'photo', 'updatedAt'
  ]);
}

function formatEntry(r) {
  var loc = undefined;
  if (r.locationJson) {
    try { loc = JSON.parse(r.locationJson); } catch (e) {}
  }
  return {
    _id: String(r._id),
    visitorName: r.visitorName || '',
    entryType: r.entryType || 'visitor',
    company: r.company || '',
    phone: String(r.phone || ''),
    vehicleNo: r.vehicleNo || '',
    whomToMeet: String(r.whomToMeet || ''),
    purpose: r.purpose || '',
    approvalStatus: r.approvalStatus || 'pending',
    decisionBy: r.decisionBy || '',
    decisionAt: r.decisionAt || null,
    location: loc,
    guard: r.guard || '',
    inTime: r.inTime || null,
    outTime: r.outTime || null,
    photo: r.photo || ''
  };
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function doGet(e) {
  try {
    var p = (e && e.parameter) || {};
    var route = p.route || '';
    var token = p.token || '';
    if (route === 'app-version') {
      return jsonOut({ version: '1.2.0', versionCode: 3, apkUrl: '', notes: 'Running 100% free on Google Apps Script' });
    }
    if (route.indexOf('requests/pass/') === 0) {
      var code = route.replace('requests/pass/', '').trim().toUpperCase();
      var reqs = sheetRows(getRequestsSheet());
      var found = reqs.filter(function (x) { return String(x.passCode).toUpperCase() === code; })[0];
      if (!found) return jsonOut({ error: 'Pass not found', _status: 404 });
      return jsonOut(found);
    }
    if (route === 'entries/export.csv' || route === 'entries/export.xlsx') {
      var userExp = verifyToken(token);
      if (userExp.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
      var listExp = filterEntries(sheetRows(getEntriesSheet()), userExp, p).map(formatEntry);
      var csvRows = [['Visitor', 'Type', 'Company', 'Phone', 'Vehicle', 'Flat / Meeting', 'Purpose', 'Status', 'Location', 'Guard', 'In Time', 'Out Time']];
      listExp.forEach(function (x) {
        csvRows.push([
          x.visitorName, x.entryType, x.company, x.phone, x.vehicleNo, x.whomToMeet,
          x.purpose, x.approvalStatus, x.location && x.location.address ? x.location.address : '',
          x.guard, x.inTime || '', x.outTime || ''
        ]);
      });
      var csvStr = csvRows.map(function (r) {
        return r.map(function (v) { return '"' + String(v || '').replace(/"/g, '""') + '"'; }).join(',');
      }).join('\n');
      return ContentService.createTextOutput(csvStr).setMimeType(ContentService.MimeType.CSV);
    }
    return handleApi('GET', route, p, {}, token);
  } catch (err) {
    return jsonOut({ error: err.message || 'Error', _status: err.message === 'Please login again' ? 401 : 400 });
  }
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) {
      body = JSON.parse(e.postData.contents);
    }
    var p = (e && e.parameter) || {};
    var method = (body._method || 'POST').toUpperCase();
    var route = body._route || p.route || '';
    var token = body._token || p.token || '';
    return handleApi(method, route, p, body, token);
  } catch (err) {
    return jsonOut({ error: err.message || 'Error', _status: err.message === 'Please login again' ? 401 : 400 });
  }
}

function filterEntries(rows, user, p) {
  var todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  var q = String(p.q || '').toLowerCase();
  var inside = p.inside === '1';
  var date = p.date || '';
  return rows.filter(function (r) {
    var inT = r.inTime ? new Date(r.inTime) : null;
    if (user.role === 'guard' && inT && inT < todayStart) return false;
    if (user.role === 'admin' && date && inT) {
      var s = new Date(date + 'T00:00:00');
      var e = new Date(s.getTime() + 86400000);
      if (inT < s || inT >= e) return false;
    }
    if (inside && r.outTime) return false;
    if (q) {
      var hay = [r.visitorName, r.vehicleNo, r.whomToMeet, r.phone].join(' ').toLowerCase();
      if (hay.indexOf(q) === -1) return false;
    }
    return true;
  }).sort(function (a, b) {
    return new Date(b.inTime || 0).getTime() - new Date(a.inTime || 0).getTime();
  }).slice(0, 500);
}

function handleApi(method, route, p, body, token) {
  var usersSh = ensureUsersSeeded();

  if (route === 'login' && method === 'POST') {
    var uname = String(body.username || '').trim().toLowerCase();
    var pwHash = sha256(body.password || '');
    var users = sheetRows(usersSh);
    var u = users.filter(function (x) { return String(x.username).toLowerCase() === uname && x.password === pwHash; })[0];
    if (!u) return jsonOut({ error: 'Wrong username or password', _status: 401 });
    var tok = signToken({ id: u._id, name: u.name, role: u.role, flatNo: u.flatNo });
    return jsonOut({ token: tok, role: u.role, name: u.name, flatNo: u.flatNo || '' });
  }

  var user = verifyToken(token);

  if (route === 'change-password' && method === 'PUT') {
    if (!body.currentPassword || String(body.newPassword || '').length < 4) throw new Error('New password must be at least 4 characters');
    var allU = sheetRows(usersSh);
    var me = allU.filter(function (x) { return String(x._id) === String(user.id); })[0];
    if (!me || me.password !== sha256(body.currentPassword)) return jsonOut({ error: 'Current password is incorrect', _status: 400 });
    usersSh.getRange(me._row, 4).setValue(sha256(body.newPassword));
    return jsonOut({ ok: true });
  }

  if (route === 'stats' && method === 'GET') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var allE = sheetRows(getEntriesSheet());
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var todayC = allE.filter(function (x) { return x.inTime && new Date(x.inTime) >= d0; }).length;
    var insideC = allE.filter(function (x) { return !x.outTime; }).length;
    return jsonOut({ today: todayC, inside: insideC, total: allE.length });
  }

  if (route === 'users' && method === 'GET') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var wantRole = (p.role === 'resident') ? 'resident' : 'guard';
    return jsonOut(sheetRows(usersSh).filter(function (x) { return x.role === wantRole; }).map(function (x) {
      return { _id: x._id, name: x.name, username: x.username, role: x.role, flatNo: x.flatNo || '', phone: String(x.phone || '') };
    }));
  }

  if (route === 'users' && method === 'POST') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var rRole = (body.role === 'resident') ? 'resident' : 'guard';
    if (!body.name || !body.username || String(body.password || '').length < 4) throw new Error('Fill all fields (password min 4)');
    if (rRole === 'resident' && !String(body.flatNo || '').trim()) throw new Error('Flat / Unit no. is required');
    var un = String(body.username).trim().toLowerCase();
    var dup = sheetRows(usersSh).filter(function (x) { return String(x.username).toLowerCase() === un; })[0];
    if (dup) throw new Error('Username already exists');
    var uid = 'u-' + Date.now();
    usersSh.appendRow([uid, String(body.name).trim(), un, sha256(body.password), rRole, String(body.flatNo || '').trim(), String(body.phone || '').trim()]);
    return jsonOut({ _id: uid, name: body.name, username: un, role: rRole, flatNo: body.flatNo || '', phone: body.phone || '' });
  }

  if (route.indexOf('users/') === 0 && method === 'PUT') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var eid = route.replace('users/', '');
    var targetU = sheetRows(usersSh).filter(function (x) { return String(x._id) === eid && x.role !== 'admin'; })[0];
    if (!targetU) return jsonOut({ error: 'User not found', _status: 404 });
    if (body.flatNo !== undefined) usersSh.getRange(targetU._row, 6).setValue(String(body.flatNo).trim());
    if (body.phone !== undefined) usersSh.getRange(targetU._row, 7).setValue(String(body.phone).trim());
    return jsonOut({ ok: true });
  }

  if (route.indexOf('users/') === 0 && method === 'DELETE') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var did = route.replace('users/', '');
    var delU = sheetRows(usersSh).filter(function (x) { return String(x._id) === did && x.role !== 'admin'; })[0];
    if (delU) usersSh.deleteRow(delU._row);
    return jsonOut({ ok: true });
  }

  if (route === 'entries/flats' && method === 'GET') {
    var fl = sheetRows(usersSh).filter(function (x) { return x.role === 'resident'; }).map(function (x) {
      return { name: x.name, flatNo: x.flatNo || '', phone: String(x.phone || '') };
    });
    return jsonOut(fl);
  }

  if (route === 'entries/lookup' && method === 'GET') {
    var ph = String(p.phone || '').replace(/\D/g, '');
    if (ph.length < 6) return jsonOut(null);
    var prof = sheetRows(getProfilesSheet()).filter(function (x) { return String(x.phone).replace(/\D/g, '') === ph; })[0];
    return jsonOut(prof || null);
  }

  if (route === 'entries/my' && method === 'GET') {
    var mf = normFlat(p.flatNo || user.flatNo);
    if (!mf) return jsonOut([]);
    var myRows = sheetRows(getEntriesSheet()).filter(function (x) { return normFlat(x.whomToMeet) === mf; })
      .sort(function (a, b) { return new Date(b.inTime || 0) - new Date(a.inTime || 0); }).slice(0, 200);
    return jsonOut(myRows.map(formatEntry));
  }

  if (route === 'entries' && method === 'GET') {
    return jsonOut(filterEntries(sheetRows(getEntriesSheet()), user, p).map(formatEntry));
  }

  if (route === 'entries' && method === 'POST') {
    if (!String(body.visitorName || '').trim() || !String(body.whomToMeet || '').trim()) throw new Error('Visitor name and flat are required');
    var eSh = getEntriesSheet();
    var eId = 'e-' + Date.now();
    var nowIso = new Date().toISOString();
    var eType = body.entryType === 'delivery' ? 'delivery' : 'visitor';
    var comp = eType === 'delivery' ? String(body.company || '').trim() : '';
    var veh = String(body.vehicleNo || '').toUpperCase().replace(/\s+/g, '');
    var locJson = body.location ? JSON.stringify(body.location) : '';
    var photoStr = String(body.photo || '').slice(0, 48000);
    eSh.appendRow([
      eId, String(body.visitorName).trim(), eType, comp, String(body.phone || '').trim(), veh,
      String(body.whomToMeet).trim(), String(body.purpose || '').trim(), 'pending', '', '',
      locJson, user.name, nowIso, '', photoStr
    ]);

    var cPhone = String(body.phone || '').replace(/\D/g, '');
    if (cPhone.length >= 6) {
      var pSh = getProfilesSheet();
      var pRow = sheetRows(pSh).filter(function (x) { return String(x.phone).replace(/\D/g, '') === cPhone; })[0];
      var pVals = [cPhone, String(body.visitorName).trim(), eType, comp, veh, photoStr || (pRow ? pRow.photo : ''), nowIso];
      if (pRow) pSh.getRange(pRow._row, 1, 1, pVals.length).setValues([pVals]);
      else pSh.appendRow(pVals);
    }

    var resMatch = sheetRows(usersSh).filter(function (u) {
      return u.role === 'resident' && normFlat(u.flatNo) === normFlat(body.whomToMeet);
    })[0];

    return jsonOut({
      _id: eId, visitorName: body.visitorName, entryType: eType, company: comp,
      notifiedResident: resMatch ? { name: resMatch.name, flatNo: resMatch.flatNo, phone: String(resMatch.phone || '') } : null
    });
  }

  if (route.indexOf('entries/') === 0 && route.indexOf('/decision') > 0 && method === 'PUT') {
    var decId = route.split('/')[1];
    var dec = body.decision;
    if (['approved', 'leave_at_gate', 'denied'].indexOf(dec) === -1) throw new Error('Invalid decision');
    var dSh = getEntriesSheet();
    var targetE = sheetRows(dSh).filter(function (x) { return String(x._id) === decId; })[0];
    if (!targetE) return jsonOut({ error: 'Entry not found', _status: 404 });
    if (dec === 'leave_at_gate' && targetE.entryType !== 'delivery') throw new Error('Leave at gate is only for delivery entries');
    if (user.role === 'resident' && normFlat(targetE.whomToMeet) !== normFlat(user.flatNo)) return jsonOut({ error: 'Not your flat', _status: 403 });
    dSh.getRange(targetE._row, 9).setValue(dec);
    dSh.getRange(targetE._row, 10).setValue(user.name);
    dSh.getRange(targetE._row, 11).setValue(new Date().toISOString());
    if ((dec === 'leave_at_gate' || dec === 'denied') && !targetE.outTime) {
      dSh.getRange(targetE._row, 15).setValue(new Date().toISOString());
    }
    return jsonOut({ ok: true, approvalStatus: dec });
  }

  if (route.indexOf('entries/') === 0 && route.indexOf('/out') > 0 && method === 'PUT') {
    var outId = route.split('/')[1];
    var oSh = getEntriesSheet();
    var outE = sheetRows(oSh).filter(function (x) { return String(x._id) === outId; })[0];
    if (outE) {
      oSh.getRange(outE._row, 15).setValue(new Date().toISOString());
      var rSh = getRequestsSheet();
      var linkR = sheetRows(rSh).filter(function (x) { return String(x.entryId) === outId; })[0];
      if (linkR) rSh.getRange(linkR._row, 11).setValue('checked_out');
    }
    return jsonOut({ ok: true });
  }

  if (route.indexOf('entries/') === 0 && method === 'DELETE') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var deId = route.replace('entries/', '');
    var deSh = getEntriesSheet();
    var deRow = sheetRows(deSh).filter(function (x) { return String(x._id) === deId; })[0];
    if (deRow) deSh.deleteRow(deRow._row);
    return jsonOut({ ok: true });
  }

  if (route === 'requests' && method === 'GET') {
    var rqAll = sheetRows(getRequestsSheet());
    var today0 = new Date(); today0.setHours(0, 0, 0, 0);
    var rqOut = rqAll.filter(function (x) {
      if (user.role === 'resident') return String(x.residentId) === String(user.id);
      if (user.role === 'guard') return x.status === 'pending' || (x.createdAt && new Date(x.createdAt) >= today0);
      return true;
    }).sort(function (a, b) { return new Date(b.createdAt || 0) - new Date(a.createdAt || 0); }).slice(0, 200);
    return jsonOut(rqOut);
  }

  if (route === 'requests' && method === 'POST') {
    if (user.role !== 'resident' && user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    if (!String(body.visitorName || '').trim()) throw new Error('Visitor name is required');
    var unit = String(user.role === 'resident' ? user.flatNo : (body.flatNo || user.flatNo || '')).trim();
    if (!unit) throw new Error('Flat / Unit no. is required');
    var rSh2 = getRequestsSheet();
    var rId = 'r-' + Date.now();
    var pCode = 'GP-' + Math.floor(100000 + Math.random() * 900000);
    var nowR = new Date().toISOString();
    rSh2.appendRow([
      rId, pCode, String(body.visitorName).trim(), String(body.phone || '').trim(),
      String(body.vehicleNo || '').toUpperCase().replace(/\s+/g, ''), String(body.purpose || '').trim(),
      unit, user.id, user.name, body.expectedAt || nowR, 'pending', '', nowR
    ]);
    return jsonOut({
      _id: rId, passCode: pCode, visitorName: body.visitorName, phone: body.phone || '',
      flatNo: unit, residentName: user.name, expectedAt: body.expectedAt || nowR, status: 'pending', smsStatus: 'manual'
    });
  }

  if (route.indexOf('requests/code/') === 0 && method === 'GET') {
    var lkCode = route.replace('requests/code/', '').trim().toUpperCase();
    var lk = sheetRows(getRequestsSheet()).filter(function (x) { return String(x.passCode).toUpperCase() === lkCode; })[0];
    if (!lk) return jsonOut({ error: 'Invalid pass code', _status: 404 });
    return jsonOut(lk);
  }

  if (route.indexOf('requests/') === 0 && route.indexOf('/checkin') > 0 && method === 'POST') {
    var ckId = route.split('/')[1];
    var ckSh = getRequestsSheet();
    var ckR = sheetRows(ckSh).filter(function (x) { return String(x._id) === ckId; })[0];
    if (!ckR) return jsonOut({ error: 'Request not found', _status: 404 });
    if (ckR.status === 'cancelled') throw new Error('Request was cancelled');
    if (ckR.status !== 'pending') throw new Error('Pass already used');
    var eSh2 = getEntriesSheet();
    var neId = 'e-' + Date.now();
    var nowCk = new Date().toISOString();
    eSh2.appendRow([
      neId, ckR.visitorName, 'visitor', '', ckR.phone, ckR.vehicleNo, ckR.flatNo,
      ckR.purpose ? ckR.purpose + ' (Pass ' + ckR.passCode + ')' : 'Pre-approved (' + ckR.passCode + ')',
      'approved', ckR.residentName, nowCk, body.location ? JSON.stringify(body.location) : '',
      user.name, nowCk, '', String(body.photo || '').slice(0, 48000)
    ]);
    ckSh.getRange(ckR._row, 11).setValue('checked_in');
    ckSh.getRange(ckR._row, 12).setValue(neId);
    return jsonOut({ request: ckR, entry: { _id: neId } });
  }

  if (route.indexOf('requests/') === 0 && route.indexOf('/cancel') > 0 && method === 'PUT') {
    var cnId = route.split('/')[1];
    var cnSh = getRequestsSheet();
    var cnR = sheetRows(cnSh).filter(function (x) { return String(x._id) === cnId && x.status === 'pending'; })[0];
    if (!cnR) return jsonOut({ error: 'Pending request not found', _status: 404 });
    cnSh.getRange(cnR._row, 11).setValue('cancelled');
    return jsonOut({ ok: true });
  }

  if (route.indexOf('requests/') === 0 && method === 'DELETE') {
    if (user.role !== 'admin') return jsonOut({ error: 'Not allowed', _status: 403 });
    var drId = route.replace('requests/', '');
    var drSh = getRequestsSheet();
    var drR = sheetRows(drSh).filter(function (x) { return String(x._id) === drId; })[0];
    if (drR) drSh.deleteRow(drR._row);
    return jsonOut({ ok: true });
  }

  return jsonOut({ error: 'Not found: ' + route, _status: 404 });
}
