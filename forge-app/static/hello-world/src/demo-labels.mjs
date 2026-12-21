// Display-only labels; original IDs remain unchanged in engine and resolver payloads.
const cities={
 ATLAM5:['Atlanta (M5)','Atlanta (M5)'],ATLAng:['Atlanta','Atlanta'],CHINng:['Chicago','Chicago'],DNVRng:['Denver','Denver'],HSTNng:['Houston','Houston'],IPLSng:['Indianapolis','Indianapolis'],KSCYng:['Kansas City','Kansas City'],LOSAng:['Los Angeles','Los Angeles'],NYCMng:['New York','New York'],SNVAng:['Sunnyvale','Sunnyvale'],STTLng:['Seattle','Seattle'],WASHng:['Washington DC','Washington DC'],
 'at1.at':['Vienna','Viyana'],'be1.be':['Brussels','Brüksel'],'ch1.ch':['Geneva area','Cenevre çevresi'],'cz1.cz':['Prague','Prag'],'de1.de':['Frankfurt','Frankfurt'],'es1.es':['Madrid','Madrid'],'fr1.fr':['Paris','Paris'],'gr1.gr':['Athens','Atina'],'hr1.hr':['Zagreb','Zagreb'],'hu1.hu':['Budapest','Budapeşte'],'ie1.ie':['Dublin','Dublin'],'il1.il':['Tel Aviv','Tel Aviv'],'it1.it':['Milan','Milano'],'lu1.lu':['Luxembourg','Lüksemburg'],'nl1.nl':['Amsterdam','Amsterdam'],'ny1.ny':['New York','New York'],'pl1.pl':['Poznań','Poznań'],'pt1.pt':['Lisbon','Lizbon'],'se1.se':['Stockholm','Stockholm'],'si1.si':['Ljubljana','Ljubljana'],'sk1.sk':['Bratislava','Bratislava'],'uk1.uk':['London','Londra']
};
export const nodeCity=(id,lang='en')=>cities[id]?.[lang==='tr'?1:0]??id;
export const nodeLabel=(id,lang='en')=>cities[id]?nodeCity(id,lang)+' ('+id+')':id;
export function maintenanceLabel(job,lang='en'){
  const id=typeof job==='string'?job:job?.id;
  const resource=typeof job==='object'&&job?.affectedResourceIds?.length===1?job.affectedResourceIds[0]:null;
  const route=typeof job==='string'?({J101:'A',J102:'B',J103:'C'}[id]):(/^R-[ABC]$/.test(resource??'')?resource.slice(2):null);
  return route?(lang==='tr'?route+' rotasının bakım işlemi':'Route '+route+' maintenance')+' ('+id+')':id??'—';
}
export const historicalJobLabel=(id,lang='en')=>(lang==='tr'?'Bağlantı bakımı ':'Link maintenance ')+id;
export const formatNumber=(n,lang='en')=>n==null?'—':Number(n).toLocaleString(lang==='tr'?'tr-TR':'en-US');
export const formatMoney=(n,lang='en')=>n==null?'—':new Intl.NumberFormat(lang==='tr'?'tr-TR':'en-US',{style:'currency',currency:'USD'}).format(n);

// UI provenance for the synthetic capacity graph. Base resource bindings distinguish
// directly targeted links from extra dependencies introduced by a hypothesized world.
// This does not change the engine's failure sets or availability calculation.
export function linkMaintenanceEffect(baseLinks,link,activeJobs){
  const base=baseLinks.find(l=>l.id===link.id);
  const original=new Set([...(base?.resourceIds??link.resourceIds),'link:'+link.id]);
  const present=new Set(link.resourceIds);
  const affected=activeJobs.filter(job=>job.affectedResourceIds.some(r=>present.has(r)));
  const direct=affected.filter(job=>job.affectedResourceIds.some(r=>present.has(r)&&original.has(r)));
  const indirect=affected.filter(job=>job.affectedResourceIds.some(r=>present.has(r)&&!original.has(r)));
  const shared=Boolean(base&&link.resourceIds.some(r=>!original.has(r)));
  const sharedTag=shared?link.resourceIds.filter(r=>/^R-[ABC]$/.test(r)).map(r=>r.slice(2)).sort().join('/'):'';
  return {state:direct.length?'direct':indirect.length?'indirect':'ok',direct,indirect,shared,sharedTag};
}
export function effectDescription(effect,lang='en'){
  const tr=lang==='tr',names=jobs=>jobs.map(j=>maintenanceLabel(j,lang)).join(', ');
  const parts=[];
  if(effect.direct.length)parts.push((tr?'Doğrudan bakım: ':'Direct maintenance: ')+names(effect.direct));
  if(effect.indirect.length)parts.push((tr?'Ortak bağımlılıktan etkileniyor: ':'Affected through shared dependency: ')+names(effect.indirect));
  return parts.join(' · ')||(tr?'Aktif bakımdan etkilenmiyor':'Not affected by active maintenance');
}
