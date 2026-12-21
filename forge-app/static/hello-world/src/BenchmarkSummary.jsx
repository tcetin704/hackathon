import {usePanelTranslation} from './PanelLanguage';
import React from 'react';
import './RiskWorkspace.css';
const evidence=[
  {name:'Abilene',nodes:12,links:15,demands:132,cases:1716,checks:9240,witness:436,plans:65,timeBefore:19680,timeAfter:18315},
  {name:'GÉANT',nodes:22,links:36,demands:462,cases:6006,checks:32340,witness:84,plans:44,timeBefore:3090,timeAfter:1770}
];
export default function BenchmarkSummary({lang='en'}){
  const panelT=usePanelTranslation();
 const tr=lang==='tr',fmt=n=>n.toLocaleString(tr?'tr-TR':'en-US');
 return <section className="rw-workspace">
 <div className="rw-intro"><div><h2>{panelT(tr?'Motor doğrulama sonuçları':'Engine validation')}</h2><p>{panelT(tr?'Daha önce yürütülmüş çevrimdışı benchmark; mevcut Jira biletinin sonucu değildir.':'Previously executed offline benchmark, not the current Jira issue analysis.')}</p></div></div>
 <div className="rw-results">
 <div className="rw-kpis"><div><small>{panelT(tr?'Test senaryosu':'Test cases')}</small><strong>{panelT(fmt(7722))}</strong></div><div><small>{panelT(tr?'Eşleşen kapasite hesabı':'Matching capacity checks')}</small><strong>{panelT(fmt(41580))}</strong></div><div><small>{panelT(tr?'Doğrulanan öneri':'Verified proposals')}</small><strong>109</strong></div></div>
 {panelT(evidence.map(d=><section className="rw-card" key={d.name}><h3>{panelT(d.name)}</h3><p>{panelT(d.nodes)} {panelT(tr?'düğüm':'nodes')} · {panelT(d.links)} {panelT(tr?'bağlantı':'links')} · {panelT(d.demands)} {panelT(tr?'trafik talebi':'traffic demands')}</p>
 <div className="rw-compare"><div className="rw-bar-row"><span>{panelT(tr?'Başarılı testler':'Successful cases')}</span><div className="rw-bar"><i style={{width:'100%',background:'#14957b'}}/></div><b>{panelT(fmt(d.cases))}</b></div>
 <p>{panelT(fmt(d.checks))} {panelT(tr?'kapasite hesabı ve':'capacity checks and')} {panelT(d.witness)} {panelT(tr?'kesinti nedeni eşleşti.':'outage witnesses matched.')} {panelT(d.plans)} {panelT(tr?'öneri bağımsız algoritmayla doğrulandı.':'proposals independently verified.')}</p></div>
 <h4>{panelT(tr?'Riskli hizmet-dakikaları':'Modeled at-risk service-minutes')}</h4><div className="rw-bar-row"><span>{panelT(tr?'Önce':'Before')}</span><div className="rw-bar"><i style={{width:'100%',background:'#c74445'}}/></div><b>{panelT(fmt(d.timeBefore))}</b></div><div className="rw-bar-row"><span>{panelT(tr?'Sonra':'After')}</span><div className="rw-bar"><i style={{width:100*d.timeAfter/d.timeBefore+'%',background:'#14957b'}}/></div><b>{panelT(fmt(d.timeAfter))}</b></div></section>))}
 <section className="rw-card"><h3>{panelT(tr?'Veriler nereden geliyor?':'Where do these numbers come from?')}</h3><p>{panelT(tr?'SNDlib tarihsel ağ topolojileri ve ölçeklenmiş trafik talep matrisleri. 12 sentetik bakım takvimi ve başlangıç senaryosu. GÉANT için bağlantı başına varsayımsal 40.000 Mbps modül; her talep ayrı incelendi. Gerçek kesinti kayıtları veya eş zamanlı trafik simülasyonu değildir.':'SNDlib historical topologies and scaled traffic matrices; 12 synthetic maintenance schedules plus baseline. GÉANT assumes one 40,000 Mbps module per link; demands evaluated individually. Not observed outages or simultaneous traffic simulation.')}</p><p>{panelT(tr?'Bağımsız kontrol: Dinic maksimum akış algoritması. Kesinti nedenlerinin en küçük kümesi ve öneriler tekrar doğrulandı.':'Independent oracle: Dinic maximum flow; outage witnesses and proposed schedules rechecked.')}</p><a href="https://sndlib.put.poznan.pl/networks.overview.action" target="_blank" rel="noreferrer">SNDlib</a> · <a href="https://github.com/tcetin704/hackathon/blob/feature/capacity-aware-graph/docs/GRAPH-NATIVE-BENCHMARK.md" target="_blank" rel="noreferrer">{panelT(tr?'Tekrarlanabilir test raporu':'Reproducible benchmark report')}</a></section>
 <p className="rw-disclaimer">{panelT(tr?'Bu rakamlar tarihsel model testlerini temsil eder; önlenmiş gerçek kesinti veya üretim ağı garantisi değildir.':'Historical model tests do not represent measured avoided downtime or a production network guarantee.')}</p>
 </div></section>
}

