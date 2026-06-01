// "Notify me when the next class drops" capture.
// Appends an email to a dedicated "Notify" tab in the same Google Sheet used
// for registrations (api/checkout.js). Reuses the same service-account auth.
//
// Env vars (already set for checkout/webhook):
//   GOOGLE_SERVICE_ACCOUNT_EMAIL
//   GOOGLE_PRIVATE_KEY
//   GOOGLE_SHEET_ID
//
// The "Notify" tab is created automatically on first use, so no manual sheet
// setup is required. Layout: A=Submitted At, B=Email, C=Source.

const { google } = require('googleapis');

const REQUIRED_ENV = ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY', 'GOOGLE_SHEET_ID'];
const NOTIFY_TAB = 'Notify';
const NOTIFY_HEADERS = ['Submitted At', 'Email', 'Source'];
const MAX_EMAIL_LENGTH = 254; // RFC 5321
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function missingEnvVars() {
  return REQUIRED_ENV.filter((name) => !process.env[name]);
}

function getSheetsClient() {
  const auth = new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  return google.sheets({ version: 'v4', auth });
}

// Create the Notify tab if it doesn't exist yet, then make sure the header row is present.
async function ensureNotifyTab(sheets, sheetId) {
  const meta = await sheets.spreadsheets.get({ spreadsheetId: sheetId });
  const exists = (meta.data.sheets || []).some((s) => s.properties && s.properties.title === NOTIFY_TAB);
  if (!exists) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: sheetId,
      requestBody: { requests: [{ addSheet: { properties: { title: NOTIFY_TAB } } }] },
    });
  }
  const range = `${NOTIFY_TAB}!A1:C1`;
  const existing = await sheets.spreadsheets.values.get({ spreadsheetId: sheetId, range });
  const headers = (existing.data.values && existing.data.values[0]) || [];
  const match = NOTIFY_HEADERS.every((h, i) => headers[i] === h);
  if (!match) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range,
      valueInputOption: 'RAW',
      requestBody: { values: [NOTIFY_HEADERS] },
    });
  }
}

async function alreadyOnList(sheets, sheetId, email) {
  const result = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${NOTIFY_TAB}!B2:B`,
  });
  const rows = result.data.values || [];
  return rows.some((r) => r[0] && r[0].trim().toLowerCase() === email);
}

module.exports = async function handler(req, res) {
  const allowedOrigins = ['https://hoodiez.dance', 'https://www.hoodiez.dance'];
  const origin = allowedOrigins.includes(req.headers.origin) ? req.headers.origin : allowedOrigins[0];
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const missingEnv = missingEnvVars();
  if (missingEnv.length > 0) {
    console.error('Notify configuration missing env vars:', missingEnv.join(', '));
    return res.status(503).json({ error: 'Sign-ups are temporarily unavailable' });
  }

  try {
    const body = req.body || {};

    // Honeypot: hidden field only bots fill. Pretend success.
    if (body._hp) {
      return res.status(200).json({ ok: true });
    }

    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!email || email.length > MAX_EMAIL_LENGTH || !EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    const sheets = getSheetsClient();
    const sheetId = process.env.GOOGLE_SHEET_ID;
    await ensureNotifyTab(sheets, sheetId);

    // Quietly skip duplicates (still report success, don't leak list membership).
    if (await alreadyOnList(sheets, sheetId, email)) {
      return res.status(200).json({ ok: true });
    }

    await sheets.spreadsheets.values.append({
      spreadsheetId: sheetId,
      range: `${NOTIFY_TAB}!A:C`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: [[new Date().toISOString(), email, 'standby']] },
    });

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Notify error:', err);
    return res.status(500).json({ error: 'Could not add you right now. Please try again.' });
  }
};
