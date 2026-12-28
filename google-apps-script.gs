function doPost(e) {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var headers = ['Entry ID', 'Visitor', 'Type', 'Company', 'Phone', 'Vehicle', 'Flat', 'Purpose', 'Status', 'Decision By', 'Location', 'Guard', 'In Time', 'Out Time'];
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold');
  }
  var d = JSON.parse(e.postData.contents || '{}');
  var row = [
    d.id || '', d.visitorName || '', d.entryType || '', d.company || '',
    d.phone || '', d.vehicleNo || '', d.whomToMeet || '', d.purpose || '',
    d.approvalStatus || '', d.decisionBy || '', d.location || '', d.guard || '',
    d.inTime || '', d.outTime || ''
  ];
  var data = sheet.getDataRange().getValues();
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][0]) === String(d.id)) {
      sheet.getRange(i + 1, 1, 1, row.length).setValues([row]);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, updated: true })).setMimeType(ContentService.MimeType.JSON);
    }
  }
  sheet.appendRow(row);
  return ContentService.createTextOutput(JSON.stringify({ ok: true, appended: true })).setMimeType(ContentService.MimeType.JSON);
}
