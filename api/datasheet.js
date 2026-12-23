
const crypto = require('node:crypto');

const schemaVersion = 'sofi-linked-v1';
const columns = Object.freeze({
"Sensor_Pinouts": ["Sensor part number","Hardware variant","Connector ID","Cavity","Signal","Direction","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"],
"Diagnostic_Port_Pinouts": ["Diagnostic connector key","Hardware variant","Connector ID","Cavity","Signal","Direction","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"],
  "Vehicle_ECU_Candidates":["Vehicle key","Candidate ECU","Evidence","Status"],"Vehicle_Research_Details":["Vehicle key","Field","Value","Evidence","Status"],

  "Signals": [
    "ECU Part Number / Model Group",
    "Signal",
    "Source",
    "Proof",
    "Tested on car",
    "Tap Method / Connector",
    "Sensor Type / Wire Note",
    "Provenance Color",
    "Tap Ease"
  ],
  "Shared_Connectors": [
    "Toyota Part Number",
    "Pins",
    "Connector Family / Series",
    "TE/Tyco Equivalent",
    "Terminal Series",
    "Primary Use / Location",
    "Male/Header Mate Part Number",
    "Notes"
  ],
  "Vehicles": [
    "Model Code",
    "Model",
    "Engine Code",
    "Gearbox Code",
    "ECU Part Number",
    "Wiring Harness Part Number",
    "Diagnostics System",
    "Connector",
    "Make",
    "Years",
    "Fuel Type",
    "Gearbox Type"
  ],
  "Diagnostic_Parameters": [
    "Profile ID",
    "Service",
    "Parameter ID",
    "Signal definition",
    "Unit",
    "Decoder status",
    "Evidence reference"
  ],
  "Diagnostic_Profiles": [
    "Profile ID",
    "Family",
    "Protocol",
    "Connector",
    "Scope",
    "Verification status"
  ],
  "ECU_Pinouts": [
    "ECU part number",
    "Hardware variant",
    "Connector ID",
    "Cavity",
    "Signal",
    "Direction",
    "Electrical specification",
    "Evidence URL",
    "Verification status",
    "Shared pin key",
    "Signal type"
  ],
  "Shared_ECUs": [
    "ECU Part Number",
    "Maker",
    "Denso Number",
    "Plug Sizes (pins)",
    "Plug Type",
    "Application",
    "Wiring Harness Part Number",
    "Status / Notes",
    "Male/Header Mate Part Number",
    "Terminal Series",
    "Diagnostic Plug Mate"
  ],
  "Shared_Engines": [
    "Engine Code",
    "Fuel",
    "Size (cc)",
    "Air Intake",
    "Layout",
    "Notes"
  ],
  "Vehicle_Diagnostic_Links": [
    "Model Code",
    "Profile ID",
    "Responding module",
    "Support evidence",
    "Verification status"
  ],
  "Connector_Catalogue": [
    "Connector key",
    "Manufacturer / standard",
    "Housing part number",
    "Family / series",
    "Cavity count",
    "Terminal series",
    "Mating housing",
    "Equivalent",
    "Typical use",
    "Keying / gender",
    "Seal / lock",
    "Evidence / notes",
    "Verification status"
  ],
  "Cluster_Pinouts": [
    "Cluster part number",
    "Variant",
    "Connector ID",
    "Cavity",
    "Signal",
    "Electrical specification",
    "Evidence URL",
    "Verification status",
    "Shared pin key",
    "Signal type"
  ],
  "Sensor_Access_Routes": [
    "Route ID",
    "Instance ID",
    "Route",
    "Connector / access point",
    "Connector location",
    "Electrical / decoder notes",
    "Protocol / PID",
    "Proof",
    "Evidence reference",
    "Verification status"
  ],
  "Vehicle_Cluster_Links": [
    "Model Code",
    "Cluster part number",
    "Variant",
    "Evidence URL",
    "Verification status"
  ],
  "Sensor_Instances": [
    "Instance ID",
    "Signal ID",
    "Applicability key",
    "Scope type",
    "Physical location",
    "Sensor part number",
    "Evidence URL",
    "Verification status",
    "Documented complete wire count",
    "Wire count evidence reference"
  ],
  "Sensor_Catalogue": [
    "Signal ID",
    "Name",
    "Value type",
    "Unit",
    "Classification",
    "Scope"
  ],
  "Sensor_Wires": [
    "Wire ID",
    "Route ID",
    "Wire function",
    "Connector ID",
    "Cavity",
    "Base colour",
    "Stripe colour",
    "Other endpoint",
    "Shield / pair",
    "Electrical specification",
    "Evidence URL",
    "Verification status",
    "Destination connector ID",
    "Destination cavity",
    "Conductor record type",
    "Shared pin key",
    "Signal type"
  ],
  "Splice_Connector_Rules": [
    "Wire count",
    "Fallback connector",
    "Selection condition",
    "Harness readiness"
  ],
  "Route_Connector_Links": [
    "Route ID",
    "Vehicle connector reference",
    "Connector catalogue key",
    "Physical location",
    "Populated cavities",
    "Harness readiness",
    "Evidence reference",
    "Verification status"
  ],
  "Platform_References": [
    "Reference ID",
    "Module / route",
    "Connector",
    "Cavity",
    "Signal",
    "Electrical / decoder notes",
    "Evidence URL",
    "Verification status",
    "Shared pin key",
    "Signal type"
  ]
});
const v13Extended = new Set(["ECU_Pinouts","Cluster_Pinouts","Platform_References","Sensor_Wires"]);
const required = ['Vehicles', 'Signals', 'Shared_ECUs', 'Shared_Connectors'];
const syncTab = 'Web_Sync';

function assertOK(response) {
  if (!response.ok) throw new Error('Upstream request failed');
  return response.json();
}

// Projection tabs contain only intentionally published data. Never request raw
// source values. Header verification and PII pattern checks are additional
// safeguards, not a substitute for a publication review and a safe join key.
function safeCell(value) {
  if (value == null) return '';
  if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean')
    throw new Error('Invalid published cell');
  const cell = String(value);
  if (cell.length > 2048 || /^#(?:N\/A|REF!|VALUE!|DIV\/0!|NAME\?|NUM!|NULL!|ERROR!|SPILL!|CALC!)$/i.test(cell) ||
      /\b[A-HJ-NPR-Z0-9]{17}\b/i.test(cell) ||
      /\b[^\s@]+@[^\s@]+\.[^\s@]+\b/.test(cell) ||
      /\b(?:vin|plate|registration)\s*[:=]/i.test(cell) ||
      /(?:-----BEGIN .*PRIVATE KEY-----|docs\.google\.com\/spreadsheets|drive\.google\.com)/i.test(cell))
    throw new Error('Unsafe published cell');
  return cell;
}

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

  const supplied = typeof req.headers?.authorization === 'string' ? req.headers.authorization : '';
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
    if (!sheetId || !/^[\w-]+$/.test(sheetId)) throw new Error('Invalid spreadsheet ID');
    const now = Math.floor(Date.now() / 1000);

    const encode = obj => Buffer.from(
      JSON.stringify(obj)
    ).toString('base64url');

    const jwt = encode({
      alg: 'RS256', typ: 'JWT'
    }) + '.' + encode({
      iss: credentials.client_email,
      scope: 'https://www.googleapis.com/auth/spreadsheets.readonly',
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

    const base = 'https://sheets.googleapis.com/v4/spreadsheets/' +
      encodeURIComponent(sheetId);
    const auth = { headers: { Authorization: 'Bearer ' + token.access_token } };
    const meta = await assertOK(await fetch(base + '?fields=sheets(properties(title,gridProperties(rowCount,columnCount)))', auth));
    const sheetProperties = new Map((meta.sheets || []).map(s => [s.properties?.title, s.properties]));
    const titles = new Set(sheetProperties.keys());
    if (!titles.has(syncTab) || required.some(name => !titles.has('Web_' + name))) {
      return res.status(503).end('Reviewed web projection unavailable');
    }
    const grids = {};
    const entries = Object.entries(columns).filter(([name]) => titles.has('Web_' + name));
    const missingProjectionTables = Object.keys(columns).filter(name => !titles.has('Web_' + name));
    if (entries.some(([name]) => {
      const capacity = sheetProperties.get('Web_' + name)?.gridProperties?.rowCount;
      return !Number.isInteger(capacity) || capacity > 2001;
    })) throw new Error('Projected sheet exceeds row limit');
    const args = new URLSearchParams({valueRenderOption:'FORMATTED_VALUE'});
    args.append('ranges', "'" + syncTab + "'!A1:C2");
    for (const [name, fields] of entries) {
      args.append('ranges', "'Web_" + name + "'!A1:" + String.fromCharCode(64 + Math.min(fields.length, sheetProperties.get('Web_' + name).gridProperties.columnCount || fields.length)) + sheetProperties.get('Web_' + name).gridProperties.rowCount);
    }
    const response = await assertOK(await fetch(base + '/values:batchGet?' + args, auth));
    const ranges = response.valueRanges;
    if (!Array.isArray(ranges) || ranges.length !== entries.length + 1)
      throw new Error('Incomplete projection');
    const markerRows = ranges[0]?.values;
    if (markerRows?.[0]?.[0] !== 'SOFI Web Projection' ||
        markerRows?.[0]?.[1] !== 'Sync marker' ||
        markerRows?.[0]?.[2] !== 'Workbook schema version' ||
        markerRows?.[1]?.[0] !== 'reviewed-v1') {
      return res.status(503).end('Reviewed web projection unavailable');
    }
    const workbookSchemaVersion = markerRows?.[1]?.[2];
    if (typeof workbookSchemaVersion !== 'string' || !/^\d{4}-\d{2}-\d{2}\.\d{1,4}$/.test(workbookSchemaVersion))
      throw new Error('Invalid workbook schema version');
    const syncMarker = markerRows?.[1]?.[1] ?? '';
    if (syncMarker && !/^test-[0-9]{8}-[a-f0-9]{6,16}$/.test(syncMarker))
      throw new Error('Invalid sync marker');
    entries.forEach(([name, fields], i) => {
      const [header, ...rows] = ranges[i + 1]?.values || [];
      const legacyWidth = fields.length - 2;
      const legacyHeader = workbookSchemaVersion === '2026-12-22.1' && v13Extended.has(name) && header?.length === legacyWidth;
      const allowed = legacyHeader ? fields.slice(0,legacyWidth) : fields;
      if (!header || allowed.some((field, k) => header[k] !== field) || rows.length >= sheetProperties.get('Web_' + name).gridProperties.rowCount)
        throw new Error('Bad header or truncated projection');
      grids[name] = [allowed, ...rows.filter(row => row.some(x => x != null && x !== '')).map(row => allowed.map((_, k) => safeCell(row[k])))];
    });
    if (grids.Vehicles.length < 2) throw new Error('Empty web projection');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.status(200).send({ schemaVersion, workbookSchemaVersion, missingProjectionTables, synchronizedAt: new Date().toISOString(), vehicleCount: grids.Vehicles.length - 1, syncMarker: syncMarker || null, grids });
  } catch {
    return res.status(502).end('Database connection failed');
  }
};

