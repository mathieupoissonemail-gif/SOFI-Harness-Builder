/* Local validation only. No network or master workbook writes. */
(function(){
'use strict';
const t=x=>String(x??'').trim();
const rowObjects=(a,header)=>{const i=a.findIndex(r=>r.includes(header));return i<0?[]:a.slice(i+1).filter(r=>r.some(v=>t(v))).map(r=>Object.fromEntries(a[i].map((k,j)=>[k,r[j]??''])));};
const unknown=x=>/\b(?:unknown|unverified|not documented|not confirmed)\b/i.test(t(x));
function validate(obj){
 if(!obj||typeof obj!=='object'||!Array.isArray(obj.vehicles)||!Array.isArray(obj.findings)||!Array.isArray(obj.unknowns)||[obj.vehicles,obj.findings,obj.unknowns].some(a=>a.length>1000))throw Error('Use JSON with vehicles, findings and unknowns arrays (up to 1,000 rows each), or the blank SOFI workbook.');
 if(!obj.vehicles.length||obj.vehicles.some(x=>!x||typeof x!=='object'||Array.isArray(x)||!t(x.modelCode??x['Model Code'])))throw Error('Add a Model Code for each vehicle.');
 if(!obj.findings.length)throw Error('Add at least one documented finding or unknown route.');
 if(obj.findings.some(x=>!x||typeof x!=='object'||Array.isArray(x)||!t(x.Finding??x.finding??x.Name??x.Field??x['Route ID']??x['Instance ID']??x['Candidate ECU']??x.Signal??x['Connector key']??x['Wire ID']??x.recordId)))throw Error('Give each finding a title or record ID.');
 if(obj.unknowns.some(x=>typeof x!=='string'||!t(x)))throw Error('List unknowns as non-empty text.');
 if(/(?<![A-Z0-9])[A-HJ-NPR-Z0-9]{17}(?![A-Z0-9])|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(JSON.stringify(obj)))throw Error('Remove full VINs or email addresses before preparing a package.');
 const sourced=obj.findings.filter(x=>{const e=Object.entries(x).filter(([k])=>/source|evidence|reference/i.test(k)&&!/status/i.test(k));return e.some(([,v])=>t(v)&&!unknown(v));}).length;
 return {vehicles:obj.vehicles.length,findings:obj.findings.length,unknowns:obj.unknowns.length,sourced};
}
function fromWorkbook(wb,X){
 const definitions={Vehicles:'Model Code','4_Report':'Finding',Vehicle_Research_Details:'Field',Vehicle_ECU_Candidates:'Candidate ECU',Sensor_Catalogue:'Signal ID',Sensor_Instances:'Instance ID',Sensor_Access_Routes:'Route ID',Sensor_Wires:'Wire ID',Connector_Catalogue:'Connector key',Route_Connector_Links:'Route ID',Signals:'Signal'};
 const tables=Object.fromEntries(Object.entries(definitions).filter(([n])=>wb.Sheets[n]).map(([n,h])=>[n,rowObjects(X.utils.sheet_to_json(wb.Sheets[n],{header:1,defval:''}),h)]));
 return {vehicles:tables.Vehicles||[],findings:Object.entries(tables).filter(([n])=>n!=='Vehicles').flatMap(([table,rows])=>rows.filter(r=>t(r[definitions[table]])).map(r=>({table,...r,recordId:r[definitions[table]]}))),unknowns:(tables['4_Report']||[]).map(x=>t(x['Unknown / next check'])).filter(Boolean)};
}
function technicalSummary(body){
 const v=body.vehicles[0]||{}, modelCode=t(v['Model Code']??v.modelCode), make=t(v.Make??v.make),model=t(v.Model??v.model);
 const year=Number(v.Years??v.year);
 if(body.vehicles.length!==1||!Number.isInteger(year)||year<1900||!make||!model) return null;
 const routes=new Set(['ECU_HARNESS','DIAGNOSTIC_PORT','DASHBOARD_CLUSTER','DIRECT_SENSOR','OTHER_MODULE']);
 const instance=new Map(body.findings.filter(r=>r.table==='Sensor_Instances'&&r['Applicability key']===modelCode).map(r=>[r['Instance ID'],r]));
 const names=new Map(body.findings.filter(r=>r.table==='Sensor_Catalogue').map(r=>[r['Signal ID'],r.Name]));
 const observations=body.findings.flatMap(r=>{
  const i=instance.get(r['Instance ID']);
  if(r.table&&r.table!=='Sensor_Access_Routes')return [];
  const route=t(r.Route??r.route),signal=t(i&&(names.get(i['Signal ID'])||i['Signal ID'])||r.signal||r.Signal);
  if(!routes.has(route)||!signal||r.table&&!i)return [];
  const supplied=t(r.status);
  return [{route,signal,status:['UNKNOWN','REFERENCE','OBSERVED'].includes(supplied)?supplied:unknown(r['Verification status'])?'UNKNOWN':'REFERENCE'}];
 });
 if(!observations.length||observations.length>30)return null;
 const code=x=>/^[A-Za-z0-9-]{1,32}$/.test(t(x))?t(x):undefined;
 return {schema:'sofi-submission-v1',year,make,model,modelCode:code(modelCode),engineCode:code(v['Engine Code']??v.engineCode),gearboxCode:code(v['Gearbox Code']??v.gearboxCode),ecuPartNumber:code(v['ECU Part Number']??v.ecuPartNumber),observations};
}
if(typeof module==='object')module.exports={validate,fromWorkbook,technicalSummary};
if(typeof document==='undefined')return;
const by=id=>document.getElementById(id);
const ids=['Harness','Research','Submit'];
function show(id,focus=false){for(const n of ids){const active=n===id,tab=by('tab'+n);tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;by('panel'+n).hidden=!active;if(active&&focus)tab.focus();}if(id==='Harness')requestAnimationFrame(()=>window.dispatchEvent(new Event('resize')));}
ids.forEach((id,i)=>{const el=by('tab'+id);el.addEventListener('click',()=>show(id));el.addEventListener('keydown',e=>{const next={ArrowRight:ids[(i+1)%3],ArrowLeft:ids[(i+2)%3],Home:ids[0],End:ids[2]}[e.key];if(next){e.preventDefault();show(next,true);}});});
by('copyResearchPrompt').addEventListener('click',async()=>{const area=by('researchPrompt'),status=by('copyResearchStatus');try{await navigator.clipboard.writeText(area.value);status.textContent='Copied';}catch{area.focus();area.select();status.textContent='Select and copy the prompt manually.';}});
let contribution, revision=0;
by('contributionFile').addEventListener('change',async e=>{
 const check=++revision,file=e.target.files[0],status=by('contributionStatus'),btn=by('exportContribution'),list=by('contributionFindings');
 contribution=null;btn.disabled=true;by('sendContribution').disabled=true;list.replaceChildren();status.textContent='';if(!file)return;
 try{
  if(file.size>2_000_000)throw Error('Choose a file under 2 MB.');
  let body;
  if(/\.json$/i.test(file.name))body=JSON.parse(await file.text());
  else if(/\.xlsx$/i.test(file.name)&&window.XLSX)body=fromWorkbook(XLSX.read(await file.arrayBuffer(),{sheetRows:1002}),XLSX);
  else throw Error('Choose a JSON or XLSX file. If workbook support did not load, try JSON.');
  const total=validate(body);if(check!==revision)return;
  contribution={format:'sofi-vehicle-review-v1',status:'review-required',...body};
  status.textContent=total.vehicles+' vehicle(s), '+total.findings+' finding(s), '+total.unknowns+' unknown(s); '+total.sourced+' finding(s) include a source. Review required. Nothing has been sent.';
  for(const x of [...body.findings.slice(0,5).map(r=>t(r.Finding??r.finding??r.Name??r.Field??r.recordId)),...body.unknowns.slice(0,5).map(r=>'Unknown: '+r)]){if(!x)continue;const item=document.createElement('li');item.textContent=x;list.append(item);}btn.disabled=false;by('sendContribution').disabled=!technicalSummary(body);
 }catch(err){if(check===revision)status.textContent=err instanceof SyntaxError?'The JSON could not be read.':err.message;}
});
by('sendContribution').addEventListener('click',async()=>{
 const body=contribution&&technicalSummary(contribution),btn=by('sendContribution'),status=by('contributionStatus');
 if(!body)return;const active=revision;btn.disabled=true;
 try{
  const res=await fetch('/api/submissions',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify(body)});
  if(active!==revision)return;
  if(res.status!==201)throw Error(res.status===401?'Sign-in is required to submit.':'Online submission unavailable or not accepted.');
  const receipt=await res.json();
  if(active!==revision)return;
  if(receipt.status!=='pending_review'||!receipt.receiptId)throw Error('No review receipt returned.');
  status.textContent='Received for review. Receipt: '+receipt.receiptId+'. The vehicle database has not been updated.';
 }catch(err){if(active===revision){status.textContent=err.message+' Nothing was confirmed received; you can still export your package.';btn.disabled=false;}}
});
by('exportContribution').addEventListener('click',()=>{if(!contribution)return;const blob=new Blob([JSON.stringify(contribution,null,2)],{type:'application/json'}),link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download='SOFI-vehicle-review.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);});
})();
