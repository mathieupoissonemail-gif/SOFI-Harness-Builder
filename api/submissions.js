'use strict';
const {createHash,timingSafeEqual,sign,randomUUID}=require('node:crypto');
const limit=24576;
const top=['schema','year','make','model','modelCode','market','engineCode','gearboxCode','ecuPartNumber','observations'];
const fields=['route','signal','status','evidenceUrl'];
const routes=new Set(['ECU_HARNESS','DIAGNOSTIC_PORT','DASHBOARD_CLUSTER','DIRECT_SENSOR','OTHER_MODULE']);
const statuses=new Set(['UNKNOWN','REFERENCE','OBSERVED']);
const privateText=/\b(?:VIN|rego|registration|plate|chassis|telephone|phone|email|address|owner)\b|[a-z0-9.!%+-]+@[a-z0-9.-]+\.[a-z]{2,}|\b[A-Z]{3}\d{3}\b|\b[A-HJ-NPR-Z0-9]{17}\b|\b(?:\d[ .-]?){8,}\b/i;
function fail(code) {const e=new Error('invalid');e.code=code;throw e;}
function text(x, max=60) {
  if(typeof x!=='string'||!x.trim()||x!==x.trim()||x.length>max||!/^[A-Za-z0-9][A-Za-z0-9 ./_()-]*$/.test(x)||privateText.test(x)) fail(400);
  return x;
}
function technicalCode(x,max=24) {const v=text(x,max);if(!/^[A-Za-z0-9][A-Za-z0-9-]*$/.test(v))fail(400);return v;}
function exactKeys(v,allowed){if(!v||Object.getPrototypeOf(v)!==Object.prototype||Object.keys(v).some(k=>!allowed.includes(k)))fail(400);}
function validate(v,allowedHosts) {
  exactKeys(v,top);
  if(v.schema!=='sofi-submission-v1'||!Number.isInteger(v.year)||v.year<1886||v.year>new Date().getUTCFullYear()+2||
    !Array.isArray(v.observations)||v.observations.length<1||v.observations.length>30)fail(400);
  const data={schema:v.schema,year:v.year,make:text(v.make,30),model:text(v.model,48)};
  for(const k of ['modelCode','market','engineCode','gearboxCode','ecuPartNumber']){
    if(v[k]!==undefined&&v[k]!==''){
      if(k==='ecuPartNumber'&&typeof v[k]==='string'&&/^\d{5}-?\d{5}$/.test(v[k]))data[k]=v[k];
      else data[k]=technicalCode(v[k]);
    }
  }
  data.observations=v.observations.map(o=>{
    exactKeys(o,fields);
    if(!routes.has(o.route)||!statuses.has(o.status))fail(400);
    const item={route:o.route,signal:text(o.signal,80),status:o.status};
    if(o.evidenceUrl!==undefined&&o.evidenceUrl!==''){
      let url;
      if(typeof o.evidenceUrl!=='string'||o.evidenceUrl.length>512)fail(400);
      try{url=new URL(o.evidenceUrl);}catch{fail(400);}
      if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||!allowedHosts.has(url.hostname))fail(400);
      let path;try{path=decodeURIComponent(url.pathname);}catch{fail(400);}
      if(privateText.test(path)||!/^[/A-Za-z0-9._()-]+$/.test(path))fail(400);
      item.evidenceUrl=url.toString();
    }
    return item;
  });
  return data;
}
async function read(req) {
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type']||''))fail(415);
  const size=Number(req.headers['content-length']);
  if(Number.isFinite(size)&&size>limit)fail(413);
  let s='';
  if(req.body!==undefined) {
    if(typeof req.body==='string')s=req.body;
    else if(Buffer.isBuffer(req.body))s=req.body.toString('utf8');
    else s=JSON.stringify(req.body);
    if(typeof s!=='string')fail(400);
    if(Buffer.byteLength(s)>limit)fail(413);
  } else {
    const chunks=[];let bytes=0;
    for await(const chunk of req){const b=Buffer.from(chunk);bytes+=b.length;if(bytes>limit)fail(413);chunks.push(b);}
    s=Buffer.concat(chunks).toString('utf8');
  }
  try{return JSON.parse(s);}catch{fail(400);}
}
const hash=s=>createHash('sha256').update(s).digest();
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
async function append(env, credentials, row) {
  const audience='https://oauth2.googleapis.com/token';
  const now=Math.floor(Date.now()/1000);
  const jwt=enc({alg:'RS256',typ:'JWT'})+'.'+enc({
    iss:credentials.client_email,scope:'https://www.googleapis.com/auth/spreadsheets',aud:audience,iat:now,exp:now+300
  });
  const assertion=jwt+'.'+sign('RSA-SHA256',Buffer.from(jwt),credentials.private_key).toString('base64url');
  const tokenResponse=await fetch(audience,{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
  if(!tokenResponse.ok)fail(503);
  const {access_token}=await tokenResponse.json();
  if(typeof access_token!=='string'||!access_token)fail(503);
  const range=encodeURIComponent('Intake!A:D');
  const response=await fetch('https://sheets.googleapis.com/v4/spreadsheets/'+env.SOFI_INTAKE_SHEET_ID+'/values/'+range+':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',{method:'POST',redirect:'error',signal:AbortSignal.timeout(7000),headers:{Authorization:'Bearer '+access_token,'Content-Type':'application/json'},body:JSON.stringify({values:[row]})});
  if(!response.ok)fail(503);
  const result=await response.json();
  if(result?.updates?.updatedRows!==1)fail(503);
}
module.exports=async (req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  const error=(status,error)=>res.status(status).json({error});
  if(req.method!=='POST'){res.setHeader('Allow','POST');return error(405,'method_not_allowed');}
  const env=process.env;
  if(env.VERCEL_ENV!=='preview'||env.SOFI_INTAKE_ENABLED!=='true'||!env.SOFI_APP_PASSWORD)return error(503,'intake_unavailable');
  const auth=typeof req.headers?.authorization==='string'?req.headers.authorization:'';
  const expected='Basic '+Buffer.from('sofi:'+env.SOFI_APP_PASSWORD).toString('base64');
  if(!timingSafeEqual(hash(auth),hash(expected))){res.setHeader('WWW-Authenticate','Basic realm="SOFI"');return error(401,'authorization_required');}
  if(!env.SOFI_INTAKE_ORIGIN||req.headers.origin!==env.SOFI_INTAKE_ORIGIN)return error(403,'origin_not_allowed');
  try{
    if(!env.GOOGLE_SHEET_ID||!/^[\w-]{10,100}$/.test(env.SOFI_INTAKE_SHEET_ID??'')||env.SOFI_INTAKE_SHEET_ID===env.GOOGLE_SHEET_ID)fail(503);
    const credentials=JSON.parse(env.SOFI_INTAKE_SERVICE_ACCOUNT_JSON??'{}');
    const master=JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON??'{}');
    if(!master.client_email||!credentials.client_email||credentials.client_email===master.client_email||!credentials.private_key)fail(503);
    const allowedHosts=new Set((env.SOFI_INTAKE_EVIDENCE_HOSTS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean));
    const payload=validate(await read(req),allowedHosts);
    const receiptId=randomUUID();
    await append(env,credentials,[receiptId,new Date().toISOString(),'pending_review',JSON.stringify(payload)]);
    return res.status(201).json({receiptId,status:'pending_review'});
  } catch(e) {
    const codes={400:'invalid_submission',413:'submission_too_large',415:'json_required',503:'intake_unavailable'};
    const status=Object.prototype.hasOwnProperty.call(codes,e?.code)?Number(e.code):503;
    return error(status,codes[status]);
  }
};
