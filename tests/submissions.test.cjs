const test=require('node:test'), assert=require('node:assert/strict');
const {generateKeyPairSync}=require('node:crypto');
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const origin='https://example.vercel.app';
const env={VERCEL_ENV:'preview',SOFI_INTAKE_ENABLED:'true',SOFI_APP_PASSWORD:'fixture',SOFI_INTAKE_ORIGIN:origin,SOFI_INTAKE_SHEET_ID:'fake-intake-sheet',GOOGLE_SHEET_ID:'fake-master-sheet',SOFI_INTAKE_SERVICE_ACCOUNT_JSON:JSON.stringify({client_email:'writer@example.test',private_key:privateKey.export({format:'pem',type:'pkcs8'})}),GOOGLE_SERVICE_ACCOUNT_JSON:'{"client_email":"reader@example.test"}',SOFI_INTAKE_EVIDENCE_HOSTS:'example.org'};
const good={schema:'sofi-submission-v1',year:2020,make:'SOFI Fixture',model:'Synthetic training vehicle',modelCode:'TRAINING01',observations:[{route:'ECU_HARNESS',signal:'Sample temperature',status:'UNKNOWN'}]};
const source=require('node:fs').readFileSync(require('node:path').resolve(__dirname,'../api/submissions.js'),'utf8');
async function run(opts={}){
 const calls=[],result={headers:{}};
 const fetch=async (url,request)=>{
  calls.push({url,request});
  if(calls.length===1)return {ok:true,json:async()=>({access_token:'test'})};
  return {ok:!opts.writeFails,json:async()=>({updates:{updatedRows:opts.noRow?0:1}})};
 };
 const mod={};new Function('module','require','process','fetch',source)(mod,require,{env:{...env,...opts.env}},fetch);
 const req={method:opts.method??'POST',headers:{authorization:'Basic '+Buffer.from('sofi:fixture').toString('base64'),'content-type':'application/json',origin,...opts.headers},body:opts.body??good};
 await mod.exports(req,{setHeader:(k,v)=>{result.headers[k]=v},status(n){result.code=n;return this;},json(o){result.body=o;return this;}});
 return {result,calls};
}
test('protected Preview only, wrong auth and cross-origin fail without writing',async()=>{
 for(const [opts,code] of [[{env:{VERCEL_ENV:'production'}},503],[{env:{SOFI_INTAKE_ENABLED:'false'}},503],[{headers:{authorization:''}},401],[{headers:{origin:'https://untrusted.example'}},403],[{method:'GET'},405],[{headers:{'content-type':'multipart/form-data'}},415],[{headers:{'content-length':'24577'}},413]]){const {result,calls}=await run(opts);assert.equal(result.code,code);assert.equal(calls.length,0);}
});
test('rejects private keys, text, VIN, plate, private links and unlisted evidence hosts',async()=>{
 for(const body of [{...good,vin:'fake'}, {...good,modelCode:'1AB23456789012345'}, {...good,modelCode:'ABC123'}, {...good,model:'name@example.com'}, {...good,observations:[{...good.observations[0],status:'VERIFIED'}]}, {...good,observations:[{...good.observations[0],evidenceUrl:'https://example.org/source?customer=123'}]}, {...good,observations:[{...good.observations[0],evidenceUrl:'https://drive.google.com/file/d/private'}]}]){const {result,calls}=await run({body});assert.equal(result.code,400);assert.equal(calls.length,0);}
});
test('refuses the master workbook and master reader credentials',async()=>{
 for(const overrides of [{SOFI_INTAKE_SHEET_ID:env.GOOGLE_SHEET_ID},{SOFI_INTAKE_SERVICE_ACCOUNT_JSON:env.GOOGLE_SERVICE_ACCOUNT_JSON}]){const {result,calls}=await run({env:overrides});assert.equal(result.code,503);assert.equal(calls.length,0);}
});
test('writes only sanitized RAW row and returns confirmed pending receipt',async()=>{
 const payload={...good,ecuPartNumber:'89661-12345',observations:[{...good.observations[0],status:'REFERENCE',evidenceUrl:'https://example.org/technical-manual'}]};
 const {result,calls}=await run({body:payload});
 assert.equal(result.code,201);assert.equal(calls.length,2);assert.match(result.headers['Cache-Control'],/no-store/);
 const request=new URL(calls[1].url);assert.match(request.pathname,/fake-intake-sheet/);assert.equal(request.searchParams.get('valueInputOption'),'RAW');
 const [[receipt,,status,body]]=JSON.parse(calls[1].request.body).values;
 assert.equal(receipt,result.body.receiptId);assert.equal(status,'pending_review');assert.deepEqual(JSON.parse(body),payload);
});
test('does not return a receipt for failed or unconfirmed append',async()=>{
 for(const opts of [{writeFails:true},{noRow:true}]){const {result}=await run(opts);assert.equal(result.code,503);assert.equal(result.body.receiptId,undefined);}
});
