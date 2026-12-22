# SOFI preview contribution inbox

The intake preview accepts a small reviewed schema, never workbook uploads or personal fields. The browser builds a JSON envelope locally. Keep the local JSON export available when this endpoint is unavailable. A successful receipt means **pending review**, not verified or imported. Do not retry blindly after a connection interruption: check inbox receipt and payload first to avoid duplicate rows.

## Preview only

Create a separate, private Google Sheet. Its `Intake` tab must have columns `Receipt ID`, `Received UTC`, `Review status`, and `Sanitized submission JSON`. Enable Sheets API for a dedicated intake service account, grant that account Writer on **only** the intake workbook, and do not share the master workbook with it. The existing live-data service account stays Reader on the master. Configure the variables only for this preview branch:
- `SOFI_INTAKE_ENABLED=true`
- `SOFI_INTAKE_SHEET_ID`: intake workbook ID, not the master ID.
- `SOFI_INTAKE_SERVICE_ACCOUNT_JSON`: dedicated writer credentials; server secret only.
- `SOFI_INTAKE_ORIGIN`: exact HTTPS browser origin without trailing slash.
- `SOFI_INTAKE_EVIDENCE_HOSTS`: optional comma-separated, audited exact public documentation hostnames. Do not allow personal hosting or Drive.
- Existing `SOFI_APP_PASSWORD`, `GOOGLE_SHEET_ID` and `GOOGLE_SERVICE_ACCOUNT_JSON` secure the app and enforce separation.

Only use test records until authenticated Preview persistence is verified. No public customer write access is enabled. Do not put credentials, full VINs, plates, chassis serials, contact info or customer notes in submissions. Structured checks reject common patterns but cannot identify arbitrary personally identifying text; reviewer must quarantine any accidental disclosure. Connection warnings must not say sent. Run `node --test tests/submissions.test.cjs` after edits.
