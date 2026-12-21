import assert from 'node:assert/strict';
import {translatePanelText as translate} from '../static/hello-world/src/panel-localization.mjs';
const labels=[
 ['Review and execute Jira actions','Jira işlemlerini incele ve uygula'],
 ['Jira issue details','Jira bilet detayları'],
 ['Prepare current actions','Mevcut işlemleri hazırla'],
 ['Try the 3-minute demo','3 dakikalık demoyu dene'],
 ['Maintenance planner','Bakım planlayıcı'],
 ['Site setup · administrator draft','Site kurulumu · yönetici taslağı'],
 ['V7 · Verification economics','V7 · Doğrulama ekonomisi'],
 ['CONFIRMED_OUTAGE','DOĞRULANAN MODEL KESİNTİSİ'],
 ['CONFIRMED OUTAGE','DOĞRULANAN MODEL KESİNTİSİ'],
 ['Audit: CONFIRMED · Request RSV-1 created and linked. Prepare a fresh plan for another action.','Denetim: DOĞRULANDI · RSV-1 doğrulama talebi oluşturuldu ve bağlandı. Başka işlem için yeni plan hazırlayın.'],
 ['independent: 15 min · shared-ac: 60 min','bağımsız: 15 dk · A-C ortak segment: 60 dk'],
 ['J101 · starts +0 min','J101 · başlangıç +0 dk'],
 ['15 min','15 dk'],
 ['No feasible plan within maintenance and delay limits','Bakım ve gecikme sınırları içinde uygun plan yok']
];
for(const [en,tr] of labels){assert.equal(translate(en,'tr'),tr);assert.equal(translate(en,'en'),en);}
for(const value of ['RSM-1','customfield_10813','ea78bd7fdcab50d72','{"jira":{"projectKey":"RSM"}}',32,null,false])assert.equal(translate(value,'tr'),value);
const object={kind:'SHIFT',id:'RSM-2'};assert.equal(translate(object,'tr'),object);
console.log('PASS: EN/TR display labels, runtime messages, status, IDs, JSON, and non-string data preserved.');
