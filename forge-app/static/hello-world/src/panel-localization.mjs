// UI-only localization. Never use this helper to build a resolver payload or a record identifier.
import translations from './panel-translations.mjs';
const exact=(value)=>Object.hasOwn(translations,value)?translations[value]:undefined;
export function translatePanelText(value,lang='en'){
  if(lang!=='tr'||typeof value!=='string'||!value.trim())return value;
  const lead=value.match(/^\s*/)[0],tail=value.match(/\s*$/)[0],key=value.trim().replace(/\s+/g,' ');
  const direct=exact(key)||(/^[A-Z]+(?: [A-Z]+)+$/.test(key)?exact(key.replace(/ /g,'_')):undefined);
  if(direct)return lead+direct+tail;
  for(const [suffix,localized] of [[' Prepare a fresh plan for another action.',' Başka işlem için yeni plan hazırlayın.'],[' Check destination before retrying.',' Tekrar denemeden önce hedefi kontrol edin.'],[' Graph provenance could not be stored.',' Grafik kaynak bilgisi kaydedilemedi.'],[' Check Jira.',' Jira’yı kontrol edin.']]){
    if(key.endsWith(suffix))return lead+translatePanelText(key.slice(0,-suffix.length),lang)+localized+tail;
  }
  // Only known display templates are localized; inserted record IDs and numbers stay intact.
  const rules=[
    [/^Overlapping maintenance can disconnect the service\. The connectivity model suggests moving (.+) by (\d+) minutes\.$/,'Çakışan bakımlar hizmeti kesebilir. Bağlantı modeli $1 işini $2 dakika kaydırmayı öneriyor.'],
    [/^All modeled jobs must finish by \+(\d+) min\.$/,'Tüm modellenen işler +$1 dakikaya kadar bitmeli.'],
    [/^Enter a whole minute from 1 to (\d+)\.$/,'1 ile $1 arasında tam dakika girin.'],
    [/^(\+?\d+) min$/,'$1 dk'],
    [/^(Cable) (.+)$/,'Kablo $2'],
    [/^(\d+)[–-](\d+) min: (.+)$/,'$1–$2 dk: $3'],
    [/^(J\d+) · starts \+(\d+) min$/,'$1 · başlangıç +$2 dk'],
    [/^Some maintenance resource IDs are not mapped to any modeled service route: (.+)$/,'Bazı bakım kaynakları modellenen hizmet rotalarıyla eşleştirilmedi: $1'],
    [/^Verified (Confluence )?page ID: (.+)$/,'Doğrulanan sayfa kimliği: $2'],
    [/^(?:Verification request|Request) ([A-Z0-9-]+) created and linked\.(.*)$/,'$1 doğrulama talebi oluşturuldu ve bağlandı.$2'],
    [/^(?:Verification request|Request) ([A-Z0-9-]+) created; link not verified\.(.*)$/,'$1 talebi oluşturuldu; bağlantı doğrulanamadı.$2'],
    [/^(Read-only Assets check|Assets check): (.+)$/,'Assets kontrolü: $2'],

  ];
  for(const [rx,replacement] of rules)if(rx.test(key)){
    // Localize the known embedded result/audit text recursively only on the matched pieces.
    const match=key.match(rx);
    if(rx.source.startsWith('^(\\d+)[–-]'))return lead+match[1]+'–'+match[2]+' dk: '+translatePanelText(match[3],lang)+tail;
    if(rx.source.startsWith('^(Read-only'))return lead+'Assets kontrolü: '+translatePanelText(match[2],lang)+tail;
    return lead+key.replace(rx,replacement)+tail;
  }
  if(key.startsWith('Audit: ')){
    const end=key.indexOf(' · ');
    if(end>0)return lead+'Denetim: '+translatePanelText(key.slice(7,end),lang)+' · '+translatePanelText(key.slice(end+3),lang)+tail;
  }
  // Joined scenario summaries from the existing UI, not arbitrary prose.
  if(/^(independent|shared-ac): \d+ min(?: · (?:independent|shared-ac): \d+ min)*$/.test(key))
    return lead+key.split(' · ').map(s=>s.replace(/^(independent|shared-ac): (\d+) min$/,(_,id,n)=>exact(id)+': '+n+' dk')).join(' · ')+tail;
  if(/^[a-z]+: [A-Z_]+(?: · [a-z]+: [A-Z_]+)*$/.test(key))
    return lead+key.split(' · ').map(s=>{const i=s.indexOf(': ');return s.slice(0,i+2)+translatePanelText(s.slice(i+2),lang)}).join(' · ')+tail;
  return value;
}
