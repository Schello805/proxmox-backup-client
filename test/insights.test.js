const test=require('node:test');
const assert=require('node:assert/strict');
const {sample,forecast,statistics,checkLine}=require('../lib/insights');
test('Drive-Vergleich erkennt Dubletten und getrennte Zähler',()=>{
 const v={};
 for(const text of ['<5>NOTICE: Bilder: Duplicate directory found in destination - ignoring',"<5>NOTICE: Google drive root 'backup': 174 files missing",'Drive: 282691 matching files','Drive: 174 differences found'])checkLine(v,text);
 assert.deepEqual(v,{duplicates:1,matching:282691,missing:174,differences:174});
});
test('Prognose benötigt sieben Messtage und verwirft veraltete Messungen',()=>{
 let data={};
 for(let i=1;i<=7;i++){
  const r={checkedAt:'2026-10-0'+i+'T00:00:00Z',total:100,used:i*10,usedPercent:i*10};
  data={...r,samples:sample(data,r)};
  if(i<7)assert.equal(forecast(data,90),null);
 }
 assert.equal(forecast(data,90),2);
 assert.equal(forecast({...data,stale:true},90),null);
 assert.equal(sample(data,{...data,total:200}).length,1);
 assert.equal(sample(data,data).length,7);
});
test('Prüfläufe verfälschen die Sicherungsdauer nicht',()=>{
 assert.deepEqual(statistics([{verificationOnly:true,status:'success',durationSeconds:5},{status:'success',durationSeconds:60},{status:'failed'}]),{runs:2,successes:1,average:60});
});
test('Externe PBS-Beobachtung bleibt explizit und akzeptiert nur Gruppen',()=>{
 const fixture=require('./strategy-fixture.cjs')();
 const {normalize}=require('../lib/strategy');
 Object.assign(fixture.data.plans[0],{implementation:'external',executor:'PVE',pbs_group:'ct/119'});
 assert.equal(normalize(fixture).document.data.plans[0].pbs_group,'ct/119');
 fixture.data.plans[0].pbs_group='../119';
 assert.throws(()=>normalize(fixture),/PBS-Gruppe/);
});
