// Run from repo root: node --test tests/datasheet.test.cjs
const source = require('node:fs').readFileSync(require('node:path').resolve(__dirname, '../api/datasheet.js'), 'utf8');

const test = require('node:test'), assert = require('node:assert/strict');
const {generateKeyPairSync} = require('node:crypto');
const {privateKey} = generateKeyPairSync('rsa',{modulusLength:2048});
const key = privateKey.export({type:'pkcs8',format:'pem'});
const env={ SOFI_APP_PASSWORD:'dev-fixture',GOOGLE_SHEET_ID:'fixture',GOOGLE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:'fixture@example.org',private_key:key}) };
const cfg={"Vehicle_ECU_Candidates":["Vehicle key","Candidate ECU","Evidence","Status"],"Vehicle_Research_Details":["Vehicle key","Field","Value","Evidence","Status"],"Signals":["ECU Part Number / Model Group","Signal","Source","Proof","Tested on car","Tap Method / Connector","Sensor Type / Wire Note","Provenance Color","Tap Ease"],"Shared_Connectors":["Toyota Part Number","Pins","Connector Family / Series","TE/Tyco Equivalent","Terminal Series","Primary Use / Location","Male/Header Mate Part Number","Notes"],"Vehicles":["Model Code","Model","Engine Code","Gearbox Code","ECU Part Number","Wiring Harness Part Number","Diagnostics System","Connector","Make","Years","Fuel Type","Gearbox Type"],"Diagnostic_Parameters":["Profile ID","Service","Parameter ID","Signal definition","Unit","Decoder status","Evidence reference"],"Diagnostic_Profiles":["Profile ID","Family","Protocol","Connector","Scope","Verification status"],"ECU_Pinouts":["ECU part number","Hardware variant","Connector ID","Cavity","Signal","Direction","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"],"Shared_ECUs":["ECU Part Number","Maker","Denso Number","Plug Sizes (pins)","Plug Type","Application","Wiring Harness Part Number","Status / Notes","Male/Header Mate Part Number","Terminal Series","Diagnostic Plug Mate"],"Shared_Engines":["Engine Code","Fuel","Size (cc)","Air Intake","Layout","Notes"],"Vehicle_Diagnostic_Links":["Model Code","Profile ID","Responding module","Support evidence","Verification status"],"Connector_Catalogue":["Connector key","Manufacturer / standard","Housing part number","Family / series","Cavity count","Terminal series","Mating housing","Equivalent","Typical use","Keying / gender","Seal / lock","Evidence / notes","Verification status"],"Cluster_Pinouts":["Cluster part number","Variant","Connector ID","Cavity","Signal","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"],"Sensor_Access_Routes":["Route ID","Instance ID","Route","Connector / access point","Connector location","Electrical / decoder notes","Protocol / PID","Proof","Evidence reference","Verification status"],"Vehicle_Cluster_Links":["Model Code","Cluster part number","Variant","Evidence URL","Verification status"],"Sensor_Instances":["Instance ID","Signal ID","Applicability key","Scope type","Physical location","Sensor part number","Evidence URL","Verification status","Documented complete wire count","Wire count evidence reference"],"Sensor_Catalogue":["Signal ID","Name","Value type","Unit","Classification","Scope"],"Sensor_Wires":["Wire ID","Route ID","Wire function","Connector ID","Cavity","Base colour","Stripe colour","Other endpoint","Shield / pair","Electrical specification","Evidence URL","Verification status","Destination connector ID","Destination cavity","Conductor record type","Shared pin key","Signal type"],"Splice_Connector_Rules":["Wire count","Fallback connector","Selection condition","Harness readiness"],"Route_Connector_Links":["Route ID","Vehicle connector reference","Connector catalogue key","Physical location","Populated cavities","Harness readiness","Evidence reference","Verification status"],"Platform_References":["Reference ID","Module / route","Connector","Cavity","Signal","Electrical / decoder notes","Evidence URL","Verification status","Shared pin key","Signal type"],"Sensor_Pinouts":["Sensor part number","Hardware variant","Connector ID","Cavity","Signal","Direction","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"],"Diagnostic_Port_Pinouts":["Diagnostic connector key","Hardware variant","Connector ID","Cavity","Signal","Direction","Electrical specification","Evidence URL","Verification status","Shared pin key","Signal type"]};
const required=['Vehicles','Signals','Shared_ECUs','Shared_Connectors'];
const auth={authorization:'Basic '+Buffer.from('sofi:dev-fixture').toString('base64')};
async function call({method='GET',headers=auth,tokenOK=true,noProjection=false,unreviewed=false,badHeader=false,pii='',marker='test-20261222-aabbcc',missingPassword=false,capacity=2001,omit='',vehicleRows=1,version='2026-12-22.1',legacyWidths=false}={}) {
 const calls=[], out={headers:{}}, res={setHeader(n,v){out.headers[n]=v},status(n){out.code=n;return this},send(body){out.body=body},end(body){out.body=body}};
 const fetch=async (url, opts) => {
  calls.push(url);
  function payload(data,ok=true){return {ok,json:async()=>data}}
  if(url.startsWith('https://oauth2.googleapis.com/')) {
   const jwt = opts.body.get('assertion').split('.');
   assert.equal(jwt.length,3);
   const p=JSON.parse(Buffer.from(jwt[1],'base64url'));
   assert.equal(p.scope, 'https://www.googleapis.com/auth/spreadsheets.readonly');
   return payload({access_token:'mock'},tokenOK);
  }
  if(url.includes('fields=')) return payload({sheets:['Private','Vehicles','Web_Import_Batch_Log',...(noProjection?[]:['Web_Sync',...Object.keys(cfg).filter(n=>n!==omit).map(n=>'Web_'+n)])].map(title=>({properties:{title,gridProperties:{rowCount:capacity}}}))});
  assert.equal(new URL(url).hostname,'sheets.googleapis.com'); assert.equal(opts.headers.Authorization,'Bearer mock');
  const requested=new URL(url).searchParams.getAll('ranges');
  assert.ok(requested.every(x=>/^'Web_/.test(x))); assert.equal(requested.length, Object.keys(cfg).length+1-(omit?1:0));
  return payload({valueRanges:requested.map((x,i)=>{
    if(!i) return {values:[['SOFI Web Projection','Sync marker','Workbook schema version'],[unreviewed?'pending':'reviewed-v1',marker,version]]};
    const n=x.match(/^'Web_(\w+)'/)[1];
    return {values:[badHeader&&n==='Vehicles'?['Incorrect']:(legacyWidths&&["ECU_Pinouts","Cluster_Pinouts","Platform_References","Sensor_Wires"].includes(n)?cfg[n].slice(0,-2):cfg[n]), ...(n==='Vehicles'?Array.from({length:vehicleRows},(_,i)=>[pii||'TEST-'+(i+1),'Sample']):[])]};
  })});
 };
 const mod={}; new Function('module','require','fetch','process',source)(mod,require,fetch,{env:{...env,SOFI_APP_PASSWORD:missingPassword?'':env.SOFI_APP_PASSWORD}}); await mod.exports({method,headers},res); return {calls,...out};
}
test('unauthorized request never reaches Google',async()=>{const r=await call({headers:{}});assert.equal(r.code,401);assert.equal(r.calls.length,0);assert.match(r.headers['Cache-Control'],/no-store/);});
test('write methods never reach Google',async()=>{const r=await call({method:'POST'});assert.equal(r.code,405);assert.equal(r.calls.length,0);});
test('missing password never reaches Google',async()=>{const r=await call({missingPassword:true});assert.equal(r.code,503);assert.equal(r.calls.length,0);});
test('token errors do not disclose upstream content',async()=>{const r=await call({tokenOK:false});assert.equal(r.code,502);assert.equal(r.calls.length,1);assert.equal(r.body,'Database connection failed');});
test('missing or unreviewed projection does not fall back to raw values',async()=>{const a=await call({noProjection:true}), b=await call({unreviewed:true});assert.equal(a.code,503);assert.equal(b.code,503);assert.equal(a.calls.length,2);});
test('reviewed projection yields only fixed fields and allowed ranges',async()=>{const r=await call();assert.equal(r.code,200);assert.equal(r.body.vehicleCount,1);assert.equal(r.body.workbookSchemaVersion,'2026-12-22.1');assert.equal(r.body.syncMarker,'test-20261222-aabbcc');assert.ok(required.every(n=>r.body.grids[n]));assert.ok(!r.body.grids.Vehicles[0].includes('Location'));assert.ok(!r.body.grids.Private);assert.match(r.headers['Content-Type'],/^application\/json/);});
test('app marker is refreshed and removed on separate requests',async()=>{const before=await call(), after=await call({marker:''});assert.equal(before.body.syncMarker,'test-20261222-aabbcc');assert.equal(after.body.syncMarker,null);});
test('bad header and private values never deliver a payload',async()=>{for(const data of [{badHeader:true},{pii:'name@example.com'},{pii:'1A234567890123456'},{pii:'Plate: ABC123'},{marker:'private text'}]) assert.equal((await call(data)).code,502);});

test('reports missing optional tables and fails closed at a 2002 row sheet',async()=>{const r=await call({omit:'Sensor_Wires'});assert.equal(r.code,200);assert.deepEqual(r.body.missingProjectionTables,['Sensor_Wires']);const tooLarge=await call({capacity:2002});assert.equal(tooLarge.code,502);assert.equal(tooLarge.calls.length,2);});
test('formula errors fail closed',async()=>{assert.equal((await call({pii:'#REF!'})).code,502);});

test('permits exactly 2,000 data rows and rejects oversize returned data',async()=>{const full=await call({vehicleRows:2000});assert.equal(full.code,200);assert.equal(full.body.vehicleCount,2000);assert.equal((await call({vehicleRows:2001})).code,502);});

test('serves reviewed ECU candidates and research schema but never requests private import batch logs', async () => {const r=await call(); assert.equal(r.code,200); assert.deepEqual(r.body.grids.Vehicle_ECU_Candidates[0],cfg.Vehicle_ECU_Candidates); assert.deepEqual(r.body.grids.Vehicle_Research_Details[0],cfg.Vehicle_Research_Details); assert.ok(!r.calls.some(url=>url.includes('Import_Batch_Log'))); assert.equal(r.body.grids.Import_Batch_Log,undefined);});

test('legacy marker accepts legacy widths but new marker requires pin classifications',async()=>{const old=await call({legacyWidths:true});assert.equal(old.code,200);assert.ok(!old.body.grids.ECU_Pinouts[0].includes('Shared pin key'));const bad=await call({legacyWidths:true,version:'2026-12-23.1'});assert.equal(bad.code,502);const good=await call({version:'2026-12-23.1'});assert.equal(good.code,200);for(const n of ["ECU_Pinouts","Cluster_Pinouts","Platform_References","Sensor_Wires","Sensor_Pinouts","Diagnostic_Port_Pinouts"]) assert.deepEqual(good.body.grids[n][0].slice(-2),['Shared pin key','Signal type']);});

