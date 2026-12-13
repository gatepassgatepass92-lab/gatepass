async function sendAutoSms(phone, message) {
  const clean = String(phone || '').replace(/\s+/g, '');
  if (!clean) return 'no_phone';

  const sid = process.env.TWILIO_ACCOUNT_SID;
  const tok = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM;
  if (sid && tok && from) {
    try {
      const to = clean.startsWith('+') ? clean : `+91${clean}`;
      const body = new URLSearchParams({ To: to, From: from, Body: message });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: { Authorization: 'Basic ' + Buffer.from(`${sid}:${tok}`).toString('base64') },
        body
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  const f2s = process.env.FAST2SMS_API_KEY;
  if (f2s) {
    try {
      const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
        method: 'POST',
        headers: { authorization: f2s, 'Content-Type': 'application/json' },
        body: JSON.stringify({ route: 'q', message, numbers: clean.replace(/^\+91/, '') })
      });
      return res.ok ? 'sent' : 'failed';
    } catch {
      return 'failed';
    }
  }

  return 'manual';
}

module.exports = { sendAutoSms };
