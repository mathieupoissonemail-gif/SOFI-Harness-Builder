const assert=require('node:assert/strict'),test=require('node:test'),L=require('../sofi-linked.js');
test('stable shared pin keys inherit type without promoting a reference',()=>{
 const w={'Shared pin key':'ECU:one','Wire function':'Temp','Connector ID':'A','Cavity':'1','Signal type':'Inherited','Verification status':'Exact-variant documented','Evidence URL':'source'};
 const row={'Shared pin key':'ECU:one','ECU part number':'ECU1','Connector ID':'A','Cavity':'1',Signal:'Temp','Signal type':'analog','Verification status':'Exact-variant documented','Evidence URL':'source'};
 const route={Route:'ECU_HARNESS'},car={ecu:'ECU1',code:'V1'};
 assert.equal(L.resolveWire({ECU_Pinouts:[row]},w,route,{},car)['Signal type'],'analog');
 assert.ok(!L.confirmed(L.resolveWire({ECU_Pinouts:[{...row,'Verification status':'Reference only'}]},w,route,{},car)['Verification status']));
 assert.ok(!L.confirmed(L.resolveWire({ECU_Pinouts:[row]},w,route,{},{...car,ecu:'ECU2'})['Verification status']));
 assert.ok(!L.confirmed(L.resolveWire({ECU_Pinouts:[row]},{...w,'Verification status':'Reference only'},route,{},car)['Verification status']));
 assert.equal(L.resolveWire({ECU_Pinouts:[row,row]},w,route,{},car)['Signal type'],'Unknown');
 assert.equal(L.resolveWire({ECU_Pinouts:[{...row,Cavity:'2'}]},w,route,{},car)['Signal type'],'Unknown');
});
test('legacy platform reference inheritance is never an exact conductor',()=>{
 const w={'Shared pin key':'REF:one','Wire function':'CAN network','Connector ID':'DLC','Cavity':'6 / 14','Signal type':'Inherited','Verification status':'Reference only'};
 const row={'Shared pin key':'REF:one',Connector:'DLC',Cavity:'6 / 14',Signal:'CAN network','Signal type':'can','Verification status':'Reference only'};
 const result=L.resolveWire({Platform_References:[row]},w,{Route:'DIAGNOSTIC_PORT'},{},{code:'V1'});
 assert.equal(result['Signal type'],'can');
 assert.ok(!L.confirmed(result['Verification status']));
});
