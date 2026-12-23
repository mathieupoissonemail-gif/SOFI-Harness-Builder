// Private preview preflight: Google Sheets API must be enabled in the service-account project.
const crypto = require("node:crypto");
function diagnostic(code) { console.log("SOFI " + code); }
try {
  const key = JSON.parse(process.env.GOOGLE_SERVICE_ACCOUNT_JSON || "");
  if (!key.client_email || !key.private_key) throw Error();
  crypto.createPrivateKey(key.private_key);
  diagnostic("KEY OK");
  if (/^[a-z][a-z0-9-]{4,29}$/.test(key.project_id || "")) diagnostic("PROJECT "+key.project_id);
} catch { diagnostic("KEY INVALID"); }
diagnostic(/^[\w-]+$/.test(process.env.GOOGLE_SHEET_ID || "") ? "SHEET ID FORMAT OK" : "SHEET ID INVALID");
const actualFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  const stage = url.hostname === "oauth2.googleapis.com" ? "TOKEN" : url.hostname === "sheets.googleapis.com" ? (url.pathname.includes("/values:batchGet") ? "ROWS" : "META") : "OTHER";
  try {
    const response = await actualFetch(input, init);
    const allowed = new Set(["SERVICE_DISABLED","ACCESS_TOKEN_SCOPE_INSUFFICIENT","PERMISSION_DENIED","UNAUTHENTICATED","NOT_FOUND","RESOURCE_EXHAUSTED","INVALID_ARGUMENT","invalid_grant","invalid_client","unauthorized_client","invalid_scope","access_denied","RATE_LIMIT_EXCEEDED","API_KEY_SERVICE_BLOCKED","CONSUMER_INVALID"]);
    let reason = "";
    if (!response.ok) {
      try {
        const payload = await response.clone().json();
        const e = payload.error;
        const consumer = (e?.details || []).find(x => typeof x?.metadata?.consumer === "string")?.metadata?.consumer;
        if (/^projects\/[0-9]{6,20}$/.test(consumer || "")) diagnostic("CONSUMER "+ consumer.slice(9));
        const candidates = typeof e === "string" ? [e] : [...(e?.details || []).map(x=>x.reason), e?.status];
        reason = candidates.find(x=>allowed.has(x)) || "";
      } catch {}
    }
    diagnostic(stage+" "+response.status+(reason ? " "+reason : ""));
    return response;
  } catch (e) { diagnostic(stage+" NETWORK ERROR"); throw e; }
};
(async()=>{const handler=require("../api/datasheet.js");const password=process.env.SOFI_APP_PASSWORD;if(!password||!process.env.GOOGLE_SERVICE_ACCOUNT_JSON||!process.env.GOOGLE_SHEET_ID)throw new Error("Preview credentials missing");async function call(authorization){let status=200,body;const res={setHeader(){},status(n){status=n;return this},end(v){body=v;return this},send(v){body=v;return this}};await handler({method:"GET",headers:{authorization}},res);return{status,body}}const anonymous=await call("");if(anonymous.status!==401)throw new Error("Anonymous check failed");const authorized=await call("Basic "+Buffer.from("sofi:"+password).toString("base64"));if(authorized.status!==200)throw new Error("Live API status "+authorized.status);const v=authorized.body;const old=v.workbookSchemaVersion==="2026-12-22.1",current=v.workbookSchemaVersion==="2026-12-23.1";const optionalMigration=["Sensor_Pinouts","Diagnostic_Port_Pinouts"];const pinTables=["ECU_Pinouts","Cluster_Pinouts","Platform_References","Sensor_Wires","Sensor_Pinouts","Diagnostic_Port_Pinouts"];const missing=v.missingProjectionTables;const pinsOK=!current||pinTables.every(name=>JSON.stringify(v.grids?.[name]?.[0]?.slice(-2))==='["Shared pin key","Signal type"]');if((!old&&!current)||v.vehicleCount<28||!Array.isArray(missing)||missing.some(name=>!old||!optionalMigration.includes(name))||!v.grids?.Vehicles||!v.grids?.Sensor_Instances||!pinsOK)throw new Error("Live schema or coverage check failed");console.log("SOFI live database preflight passed; no workbook rows or credentials logged.")})().catch(e=>{console.error("SOFI live preflight failed: "+(/^(Preview credentials missing|Anonymous check failed|Live API status [0-9]{3}|Live schema or coverage check failed)$/.test(e.message)?e.message:"unexpected error"));process.exitCode=1})

