/* Read-only linked catalogue. References never enable harness actions. */
(function(root,factory){const api=factory();if(typeof module==='object') module.exports=api;else root.SofiLinked=api;})(globalThis,()=>{
const t=v=>String(v??'').trim();
const known=v=>!!t(v)&&!/^(unknown|none|not available|n\/a)(?:$|[\s(])/i.test(t(v));
const confirmed=v=>/^(documented exact variant|verified \(on car\)|on.car verified|exact variant documented|exact-variant documented|verified on vehicle)$/i.test(t(v));
function table(g,key){const h=(g||[]).findIndex(r=>r.includes(key));return h<0?[]:g.slice(h+1).filter(r=>known(r[g[h].indexOf(key)])).map(r=>Object.fromEntries(g[h].map((k,i)=>[k,t(r[i])])));}
const keys={Vehicle_ECU_Candidates:'Vehicle key',Vehicle_Research_Details:'Vehicle key',Sensor_Catalogue:'Signal ID',Sensor_Instances:'Instance ID',Sensor_Access_Routes:'Route ID',Sensor_Wires:'Wire ID',Connector_Catalogue:'Connector key',Route_Connector_Links:'Route ID',Splice_Connector_Rules:'Wire count',Diagnostic_Profiles:'Profile ID',Diagnostic_Parameters:'Profile ID',Vehicle_Diagnostic_Links:'Model Code',ECU_Pinouts:'ECU part number',Cluster_Pinouts:'Cluster part number',Vehicle_Cluster_Links:'Model Code',Platform_References:'Reference ID',Sensor_Pinouts:'Sensor part number',Diagnostic_Port_Pinouts:'Diagnostic connector key',Shared_ECUs:'ECU Part Number',Shared_Engines:'Engine Code'};
const parse=g=>Object.fromEntries(Object.entries(keys).map(([n,k])=>{
 const h=(g[n]||[]).find(r=>r.includes(k))||[];
 return [n,table(g[n],n==='Cluster_Pinouts'&&h.includes('Shared pin key')?'Shared pin key':k)];
}));
const sharedTables=['ECU_Pinouts','Sensor_Pinouts','Diagnostic_Port_Pinouts','Cluster_Pinouts','Platform_References'];
const rawTypes=new Set(['analog','pulse','switch','digital','can','communication','diagnostic','power','return']);
const cache=new WeakMap();
function sharedIndex(db){
 if(cache.has(db))return cache.get(db);
 const index=new Map();
 for(const name of sharedTables)for(const r of db[name]||[]){
  const key=t(r['Shared pin key']);if(!known(key))continue;
  if(index.has(key))index.set(key,null);else index.set(key,{table:name,row:r});
 }
 cache.set(db,index);return index;
}
function resolveWire(db,w,route,instance,car,links=[]){
 const type=t(w['Signal type']),key=t(w['Shared pin key']);
 if(type.toLowerCase()!=='inherited')return w;
 const raw={...w,'Local signal type':type,'Signal type':'Unknown','Shared pin status':'Unresolved shared pin link'};
 const match=sharedIndex(db).get(key);if(!match)return raw;
 const {table,row:r}=match;
 const sharedConnector=t(r['Connector ID']||r.Connector);
 if(!known(sharedConnector)||!known(w['Connector ID'])||sharedConnector!==t(w['Connector ID'])||t(r.Cavity)!==t(w.Cavity)||t(r.Signal)!==t(w['Wire function']))return raw;
 const inherited=t(r['Signal type']).toLowerCase();
 if(!rawTypes.has(inherited))return {...raw,'Shared pin status':'Source signal type unknown'};
 const family=t(route.Route),ecu=t(car.ecu),code=t(car.code);
 let applicable=false;
 if(table==='ECU_Pinouts')applicable=family==='ECU_HARNESS'&&known(ecu)&&r['ECU part number']===ecu;
 if(table==='Sensor_Pinouts')applicable=family==='DIRECT_SENSOR'&&known(instance['Sensor part number'])&&r['Sensor part number']===instance['Sensor part number'];
 if(table==='Diagnostic_Port_Pinouts')applicable=family==='DIAGNOSTIC_PORT'&&links.some(x=>x.link['Connector catalogue key']===r['Diagnostic connector key']&&confirmed(x.link['Verification status']));
 if(table==='Cluster_Pinouts')applicable=family==='DASHBOARD_CLUSTER'&&(db.Vehicle_Cluster_Links||[]).some(link=>link['Model Code']===code&&known(link['Cluster part number'])&&link['Cluster part number']===r['Cluster part number']&&link.Variant===r.Variant&&confirmed(link['Verification status']));
 const exact=applicable&&confirmed(r['Verification status'])&&known(r['Evidence URL'])&&confirmed(w['Verification status']);
 // A platform reference or any non-exact link can inform display, but can never inherit exact electrical readiness.
 return {...w,'Local signal type':type,'Signal type':inherited,'Shared pin source':table,'Shared pin status':r['Verification status']||'Unknown','Wire source status':w['Verification status'],'Verification status':exact?w['Verification status']:'Reference only; inherited type is not an exact electrical route'};
}
function ecuOptions(db,code,listed){
 const records=(db.Vehicle_ECU_Candidates||[]).filter(r=>r['Vehicle key']===code);
 const details=(db.Vehicle_Research_Details||[]).filter(r=>r['Vehicle key']===code);
 const none=v=>/^(?:none\b|no (?:engine )?ecu\b|not fitted\b)/i.test(t(v));
 const noEcu=records.some(r=>none(r['Candidate ECU'])&&confirmed(r.Status)&&known(r.Evidence));
 const map=new Map();
 for(const row of records){
   const part=t(row['Candidate ECU']);
   if(!known(part)||none(part)||!/^[A-Z0-9][A-Z0-9 -]{2,29}$/i.test(part))continue;
   const verified=confirmed(row.Status)&&known(row.Evidence);
   if(!map.has(part)||verified)map.set(part,{part,verified,status:row.Status,evidence:row.Evidence});
 }
 if(!records.length&&known(listed)&&!none(listed)&&/^[A-Z0-9][A-Z0-9 -]{2,29}$/i.test(listed))map.set(listed,{part:listed,verified:false,status:'Catalogue listing; verify on vehicle'});
 const candidates=[...map.values()];
 return {candidates,noEcu:noEcu&&!candidates.length,details,auto:candidates.length===1&&candidates[0].verified?candidates[0].part:''};
}
function belongs(i,code,ecu){
 const key=i['Applicability key'],scope=i['Scope type'];
 if(scope==='Legacy group'){
 const aliases={MA61:'MA61 / 1982 Celica Supra 5M-GE',KP61:'KP61 / 1984 Starlet 4K-C','BR9 (JDM Spec)':'Subaru Outback BR9 (JDM Spec)'};
 return key===code||key===aliases[code]||(['Y-KZN130W-GKPQT','KZN130G-GJPGT','KZN130G-GKPGT','KZN130W-GJPQT'].includes(code)&&key==='89661-3D100 / KZN130 Auto Group')||(known(ecu)&&key===ecu);
 }
 return /^(exact variant|vehicle|vehicle variant|variant|model code|vehicle research candidate)$/i.test(scope)&&key===code;
}
function proposal(route,wires,links,rules,instance={}){
 if(/safety.critical|prohibited|do not tap/i.test(Object.values(route).join(' ')))return 'No tap proposal: restricted circuit.';
 const documented=wires.some(w=>known(w['Wire function'])&&confirmed(w['Verification status']));
 const housings=links.filter(l=>known(l.info?.['Housing part number']));
 const mate=housings.some(l=>known(l.info['Mating housing'])&&confirmed(l.info['Verification status'])&&confirmed(l.link['Verification status']));
 if(documented&&mate)return 'T-harness design candidate. Verify fit and protected read-only taps before use.';
 if(documented&&housings.length)return 'Connector design research: verify the compatible mate. No build approval.';
 if(documented){
 const direct=route.Route==='DIRECT_SENSOR';
 const count=t(direct&&instance['Documented complete wire count']),status=t(instance['Verification status']);
 const rule=/^[1-9]\d*$/.test(count)&&confirmed(status)&&known(instance['Wire count evidence reference'])&&rules.find(r=>r['Wire count']===count);
 return rule?'Splice design candidate: '+rule['Fallback connector']+' branch capacity only. Individual taps still require approval.':'Splice design candidate. Complete sensor wire count unknown or no matching rule; no plug size recommended.';
 }
 return housings.length?'Connector design research only. Verify wiring before any tap.':'Wiring and connector unverified. No tap proposal.';
}
function vehicle(db,car){
 const code=t(car.code),ecu=t(car.ecu),researchDetails=(db.Vehicle_Research_Details||[]).filter(r=>r['Vehicle key']===code);
 const chosen=db.Sensor_Instances.filter(i=>belongs(i,code,ecu));
 const groups=new Map();
 for(const i of chosen){
 const key=i['Scope type']==='Legacy group'?'legacy:'+i['Signal ID']:i['Instance ID'];
 const s=groups.get(key)||{instance:i,definition:db.Sensor_Catalogue.find(d=>d['Signal ID']===i['Signal ID']),routes:[]};
 for(const route of db.Sensor_Access_Routes.filter(r=>r['Instance ID']===i['Instance ID'])){
 const links=db.Route_Connector_Links.filter(l=>l['Route ID']===route['Route ID']).map(link=>({link,info:db.Connector_Catalogue.find(c=>c['Connector key']===link['Connector catalogue key'])}));
 const wires=db.Sensor_Wires.filter(w=>w['Route ID']===route['Route ID']).map(w=>resolveWire(db,w,route,i,car,links));
 if(!s.routes.some(x=>x.route['Route ID']===route['Route ID']))s.routes.push({route,wires,links,proposal:proposal(route,wires,links,db.Splice_Connector_Rules,i)});
 }
 groups.set(key,s);
 }
 const diagnostics=db.Vehicle_Diagnostic_Links.filter(l=>l['Model Code']===code).map(link=>({link,profile:db.Diagnostic_Profiles.find(p=>p['Profile ID']===link['Profile ID']),parameters:db.Diagnostic_Parameters.filter(p=>p['Profile ID']===link['Profile ID'])}));
 const cluster=db.Vehicle_Cluster_Links.filter(l=>l['Model Code']===code).map(link=>({link,pins:db.Cluster_Pinouts.filter(p=>known(link['Cluster part number'])&&p['Cluster part number']===link['Cluster part number']&&p.Variant===link.Variant)}));
 const sensorParts=new Set(chosen.map(i=>i['Sensor part number']).filter(known));
 const diagnosticKeys=new Set([...groups.values()].flatMap(s=>s.routes.filter(q=>q.route.Route==='DIAGNOSTIC_PORT').flatMap(q=>q.links.map(l=>l.link['Connector catalogue key']))).filter(known));
 const sensorPins=(db.Sensor_Pinouts||[]).filter(r=>sensorParts.has(r['Sensor part number']));
 const diagnosticPins=(db.Diagnostic_Port_Pinouts||[]).filter(r=>diagnosticKeys.has(r['Diagnostic connector key']));
 return {researchDetails,signals:[...groups.values()],diagnostics,cluster,sensorPins,diagnosticPins,ecu:db.Shared_ECUs.find(e=>known(ecu)&&e['ECU Part Number']===ecu),engine:db.Shared_Engines.find(e=>e['Engine Code']===car.engine),ecuPins:db.ECU_Pinouts.filter(e=>known(ecu)&&e['ECU part number']===ecu),references:db.Platform_References.filter(r=>r['Model Code']===code || (r['Reference ID']==='BR9_REFERENCE_JDM_2010' && ['BR9A569','BR9 (JDM Spec)'].includes(code)))};
}
function render(node,v){
 node.replaceChildren();
 const el=(tag,value,parent)=>{const x=document.createElement(tag);if(value)x.textContent=value;parent.append(x);return x;};
 const details=(parent,title)=>{const d=el('details',null,parent);el('summary',title,d);return d;};
 const row=(parent,data)=>{if(!data)return;const dl=el('dl',null,parent);for(const [k,x] of Object.entries(data)){el('dt',k,dl);const dd=el('dd',null,dl);try{const u=new URL(x);if(!['https:','http:'].includes(u.protocol))throw Error();const a=el('a','Open evidence',dd);a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';}catch{dd.textContent=x||'Unknown';}}};
 el('h2','Vehicle research & access routes',node);
 el('p','Documentation and design candidates only. This does not approve a tap, vehicle write or tuning.',node);
 if(v.ecu)row(details(node,'ECU details'),v.ecu);
 if(v.researchDetails.length){const d=details(node,'Vehicle-specific research');for(const x of v.researchDetails)row(d,Object.fromEntries(Object.entries(x).filter(([k])=>k!=='Vehicle key')));}
 if(v.engine)row(details(node,'Engine details'),v.engine);
 for(const s of v.signals){const d=details(node,s.definition?.Name||s.instance['Signal ID']);row(d,s.definition);row(d,s.instance);
 for(const r of s.routes){const rd=details(d,r.route.Route||'Unknown route');row(rd,r.route);el('p',r.proposal,rd);for(const l of r.links){row(rd,l.link);row(rd,l.info);}for(const w of r.wires)row(rd,w);}
 if(!s.routes.length)el('p','No documented access route.',d);
 }
 if(!v.signals.length)el('p','No linked sensor records for this variant. The legacy view still applies.',node);
 for(const x of v.diagnostics){const d=details(node,'Diagnostic candidates: '+x.link['Profile ID']);row(d,x.profile);row(d,x.link);for(const p of x.parameters)row(d,p);}
 for(const x of v.cluster){const d=details(node,'Dashboard cluster documentation');row(d,x.link);for(const p of x.pins)row(d,p);}
 if(v.ecuPins.length){const d=details(node,'ECU pinout references (not tap approval)');for(const p of v.ecuPins)row(d,p);}
 if(v.sensorPins?.length){const d=details(node,'Shared sensor-part pinouts (match installed part; not tap approval)');for(const p of v.sensorPins)row(d,p);}
 if(v.diagnosticPins?.length){const d=details(node,'Shared diagnostic port physical pins (protocol separate)');for(const p of v.diagnosticPins)row(d,p);}
 if(v.references.length){const d=details(node,'Platform references (not verified for this variant)');for(const p of v.references)row(d,p);}
}
return {parse,vehicle,proposal,render,ecuOptions,confirmed,resolveWire,sharedIndex};
});
