
const crypto = require('node:crypto');

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method !== 'GET') {
    return res.status(405).end();
  }

  const password = process.env.SOFI_APP_PASSWORD;

  if (!password) {
    return res.status(503).end('Not configured');
  }

  const hash = value => crypto.createHash('sha256')
    .update(value).digest();

  const supplied = req.headers.authorization || '';
  const expected = 'Basic ' + Buffer.from(
    'sofi:' + password
  ).toString('base64');

  if (!crypto.timingSafeEqual(
    hash(supplied), hash(expected)
  )) {
    res.setHeader('WWW-Authenticate', 'Basic realm="SOFI"');
    return res.status(401).end('Unauthorized');
  }

  try {
    const credentials = JSON.parse(
      process.env.GOOGLE_SERVICE_ACCOUNT_JSON
    );
    const sheetId = process.env.GOOGLE_SHEET_ID;
    const now = Math.floor(Date.now() / 1000);

    const encode = obj => Buffer.from(
      JSON.stringify(obj)
    ).toString('base64url');

    const jwt = encode({
      alg: 'RS256', typ: 'JWT'
    }) + '.' + encode({
      iss: credentials.client_email,
      scope: 'https://www.googleapis.com/auth/drive.readonly',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    });

    const signature = crypto.sign(
      'RSA-SHA256',
      Buffer.from(jwt),
      credentials.private_key
    ).toString('base64url');

    const tokenResponse = await fetch(
      'https://oauth2.googleapis.com/token',
      {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion: jwt + '.' + signature
        })
      }
    );

    if (!tokenResponse.ok) {
      throw new Error('Authentication failed');
    }

    const token = await tokenResponse.json();

    const mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

    const response = await fetch(
      'https://www.googleapis.com/drive/v3/files/' +
      encodeURIComponent(sheetId) +
      '/export?mimeType=' + encodeURIComponent(mime),
      {
        headers: {
          Authorization: 'Bearer ' + token.access_token
        }
      }
    );

    if (!response.ok) {
      throw new Error('Export failed');
    }

    res.setHeader('Content-Type', mime);
    res.status(200).send(
      Buffer.from(await response.arrayBuffer())
    );

  } catch {
    res.status(502).end('Database connection failed');
  }
};
