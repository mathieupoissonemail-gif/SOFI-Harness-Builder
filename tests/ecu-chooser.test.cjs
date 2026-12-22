'use strict';
const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const a=require('../sofi-linked.js');
function db(rows=[],details=[]){return a.parse({Vehicle_ECU_Candidates:[['Vehicle key','Candidate ECU','Evidence','Status'],...rows],Vehicle_Research_Details:[['Vehicle key','Field','Value','Evidence','Status'],...details],Sensor_Instances:[['Instance ID','Signal ID','Applicability key','Scope type'],['BR-P','s','BR9A5M9','exact variant']],Sensor_Access_Routes:[['Route ID','Instance ID','Route'],['D','BR-P','DIAGNOSTIC_PORT'],['C','BR-P','DASHBOARD_CLUSTER'],['S','BR-P','DIRECT_SENSOR']]});}
test('two Subaru ECU candidates do not auto select; exact keys and research details',()=>{
 const d=db([['BR9A5M9','22765AA120','Reference','Candidate'],['BR9A5M9','22765AB030','Reference','Candidate'],['BR9A5M90','22611AA999','Label','Verified on vehicle']],[['BR9A5M9','ECU location','Check passenger footwell','Reference','Candidate']]);
 const o=a.ecuOptions(d,'BR9A5M9','Unknown'); assert.equal(o.auto,'');assert.deepEqual(o.candidates.map(x=>x.part),['22765AA120','22765AB030']);assert.equal(o.details.length,1);assert.equal(a.ecuOptions(d,'BR9A5M90','Unknown').auto,'22611AA999');
 for(const ecu of ['','22765AA120','22765AB030'])assert.deepEqual(a.vehicle(d,{code:'BR9A5M9',ecu}).signals[0].routes.map(x=>x.route.Route),['DIAGNOSTIC_PORT','DASHBOARD_CLUSTER','DIRECT_SENSOR']);
});
test('verified single needs evidence; Hilux legacy part remains candidate',()=>{
 assert.equal(a.ecuOptions(db(),'Y-KZN130W-GKPQT','89661-3D100').candidates[0].verified,false);
 assert.equal(a.ecuOptions(db([['TEST','ECU-01','Unknown','Verified on vehicle']]),'TEST','Unknown').auto,'');
 assert.equal(a.ecuOptions(db([['TEST','ECU-01','OEM manual page 4','Exact-variant documented']]),'TEST','Unknown').auto,'ECU-01');
});
test('none and unknown remain separate',()=>{
 assert.equal(a.ecuOptions(db(),'KP61','No ECU (carbureted)').noEcu,false);
 assert.equal(a.ecuOptions(db([['KP61','No engine ECU','Factory workshop manual','Exact-variant documented']]),'KP61','Unknown').noEcu,true);
 assert.equal(a.ecuOptions(db(),'MA61','Unknown').noEcu,false);
 assert.deepEqual(a.ecuOptions(db(),'MA61','Unknown').candidates,[]);
});
test('inline scripts parse; dialog menu stays separate from harness; chooser change is wired',()=>{
 const s=fs.readFileSync(path.join(__dirname,'../index.html'),'utf8');for(const x of s.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))if(x[1].trim())new Function(x[1]);
 assert.match(s,/<dialog id="researchDialog"[\s\S]*id="linkedResearch"[\s\S]*<\/dialog>/);
 assert.match(s,/id="btnVehicleResearch"/);assert.match(s,/Choose ECU…/);assert.match(s,/ECU unknown/);assert.match(s,/confirmed\(loc.Status\)/);assert.match(s,/showEcu\(r\);/);
});
