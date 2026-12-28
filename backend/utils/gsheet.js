function fmtTime(d) {
  return d ? new Date(d).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' }) : '';
}

async function syncToGoogleSheet(entry) {
  const url = process.env.GOOGLE_SHEET_WEBHOOK;
  if (!url || !entry) return;
  try {
    const payload = {
      id: String(entry._id),
      visitorName: entry.visitorName || '',
      entryType: entry.entryType === 'delivery' ? 'Delivery' : 'Visitor',
      company: entry.company || '',
      phone: entry.phone || '',
      vehicleNo: entry.vehicleNo || '',
      whomToMeet: entry.whomToMeet || '',
      purpose: entry.purpose || '',
      approvalStatus: entry.approvalStatus || 'pending',
      decisionBy: entry.decisionBy || '',
      location: entry.location && entry.location.address ? entry.location.address : '',
      guard: entry.guard || '',
      inTime: fmtTime(entry.inTime),
      outTime: fmtTime(entry.outTime)
    };
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
  } catch (err) {
    console.warn('Google Sheet sync skipped:', err.message);
  }
}

module.exports = { syncToGoogleSheet };
