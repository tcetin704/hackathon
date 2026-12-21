import React,{useMemo,useState} from 'react';
import {defaultHistoricalInputs,analyzeHistoricalDemo,optimizeHistoricalDemo} from '../../../src/historical-demo.mjs';
import './HistoricalDemo.css';
import {nodeCity,nodeLabel,historicalJobLabel,formatMoney} from './demo-labels.mjs';

const H=240,grid=Array.from({length:13},(_,i)=>i*15);
const english={FEASIBLE_IN_ALL_MODELED_WORLDS:'No risk in model',RISK_IN_MODELED_WORLDS:'Risk in model',INSUFFICIENT_EVIDENCE:'Insufficient evidence',FEASIBLE_PLAN:'Verified plan found',NO_CHANGE_NEEDED:'No change needed',BASELINE_INFEASIBLE:'Baseline cannot carry demand',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'No plan within search limits',SEARCH_LIMIT_REACHED:'Search limit reached',INSUFFICIENT_MODEL:'Insufficient model',WINDOW_CONSTRAINT_VIOLATION:'Existing jobs exceed window',FEASIBLE_IN_MODEL:'Capacity sufficient',NO_ROUTE_IN_MODEL:'No route',CAPACITY_SHORTFALL_IN_MODEL:'Capacity shortfall'};
const turkish={FEASIBLE_IN_ALL_MODELED_WORLDS:'Modelde risk yok',RISK_IN_MODELED_WORLDS:'Modelde risk var',INSUFFICIENT_EVIDENCE:'Yetersiz kanıt',FEASIBLE_PLAN:'Doğrulanmış plan bulundu',NO_CHANGE_NEEDED:'Değişiklik gerekmiyor',BASELINE_INFEASIBLE:'Başlangıç ağı talebi karşılayamıyor',NO_FEASIBLE_PLAN_WITHIN_BOUNDS:'Arama sınırları içinde uygun plan yok',SEARCH_LIMIT_REACHED:'Arama sınırına ulaşıldı',INSUFFICIENT_MODEL:'Model yetersiz',WINDOW_CONSTRAINT_VIOLATION:'Mevcut işler bakım penceresini aşıyor',FEASIBLE_IN_MODEL:'Kapasite yeterli',NO_ROUTE_IN_MODEL:'Rota yok',CAPACITY_SHORTFALL_IN_MODEL:'Kapasite açığı'};
function Topology({dataset,jobs,minute,source,target,t,lang}){
  const failed=new Set(jobs.filter(j=>j.startMin<=minute&&minute<j.startMin+j.durationMin).flatMap(j=>j.affectedResourceIds.map(r=>r.slice(5))));
  const w=640,h=440,cx=w/2,cy=h/2;
  const positions=new Map(dataset.nodes.map((n,i)=>{const a=2*Math.PI*i/dataset.nodes.length-Math.PI/2;return[n.id,[cx+252*Math.cos(a),cy+179*Math.sin(a)]]}));
  return <div className="hd-topology">
    <svg viewBox={'0 0 '+w+' '+h} role="img" aria-label={t('Historical topology schematic; red dashed links are under maintenance.','Tarihsel topoloji şeması; kırmızı kesikli bağlantılar bakımda.')} >
      {dataset.links.map(l=>{const [x1,y1]=positions.get(l.from),[x2,y2]=positions.get(l.to),off=failed.has(l.id);return <line key={l.id} x1={x1} y1={y1} x2={x2} y2={y2} stroke={off?'#c93745':'#8da9bd'} strokeWidth={off?4:1.8} strokeDasharray={off?'7 5':undefined}><title>{nodeLabel(l.from,lang)} ↔ {nodeLabel(l.to,lang)} · {l.capacityMbps} Mbps</title></line>})}
      {dataset.nodes.map(n=>{const [x,y]=positions.get(n.id),endpoint=n.id===source||n.id===target;return <g key={n.id}><circle cx={x} cy={y} r={endpoint?10:6} fill={n.id===source?'#087b68':n.id===target?'#7c47a7':'#284b66'} stroke="white" strokeWidth="2"/><text x={x} y={y+(y<cy?-13:21)} textAnchor="middle" fill="#172b4d" fontSize="10" fontWeight={endpoint?700:500}>{nodeCity(n.id,lang)}</text><title>{nodeLabel(n.id,lang)}</title></g>})}
    </svg>
    <div className="hd-legend"><span><i style={{background:'#087b68'}}/>{t('Source','Kaynak')}</span><span><i style={{background:'#7c47a7'}}/>{t('Destination','Hedef')}</span><span><i style={{background:'#c93745'}}/>{t('Link under maintenance','Bakımdaki bağlantı')}</span><span><i style={{background:'#8da9bd'}}/>{t('Other links','Diğer bağlantılar')}</span></div>
  </div>;
}
export default function HistoricalDemo({dataset,lang='en'}){
  const tr=lang==='tr',t=(en,tt)=>tr?tt:en,fmt=n=>n==null?'—':n.toLocaleString(tr?'tr-TR':'en-US'),status=s=>(tr?turkish:english)[s]??s;
  const [inputs,setInputs]=useState(()=>defaultHistoricalInputs(dataset));
  const [demandFilter,setDemandFilter]=useState('');
  const [cutoff,setCutoff]=useState('240'),[search,setSearch]=useState(null),[view,setView]=useState('current'),[minute,setMinute]=useState(15);
  const computed=useMemo(()=>{try{return {model:analyzeHistoricalDemo(dataset,{...inputs,demandMbps:inputs.demandMbps===''?NaN:Number(inputs.demandMbps)})}}catch(e){return {error:e.message}}},[dataset,inputs]);
  const model=computed.model;
  const cutoffValid=/^\d+$/.test(cutoff)&&Number(cutoff)>=1&&Number(cutoff)<=H;
  const clear=()=>{setSearch(null);setView('current')};
  const update=(patch)=>{setInputs(old=>({...old,...patch}));clear()};
  const changeDemand=id=>{setInputs(defaultHistoricalInputs(dataset,id));clear();setMinute(15)};
  const reset=()=>{setDemandFilter('');setInputs(defaultHistoricalInputs(dataset));setCutoff('240');clear();setMinute(15)};
  const runOptimization=()=>{try{const next=optimizeHistoricalDemo(model,Number(cutoff));setSearch(next);setView(next.revised?'proposed':'current')}catch(e){setSearch({error:e.message});setView('current')}};
  const report=view==='proposed'&&search?.revised?search.revised.report:model?.current;
  const jobs=view==='proposed'&&search?.revised?search.revised.jobs:model?.graph.jobs;
  const scenario=report?.scenarios[0],interval=scenario?.intervals.find(i=>i.startMin<=minute&&minute<i.endMin);
  const original=model?.current.scenarios[0],after=search?.revised?.report.scenarios[0];
  const risk=s=>s.outageMin+s.shortfallMin;
  const linkLabel=id=>{const l=dataset.links.find(x=>x.id===id);return l?nodeLabel(l.from,lang)+' ↔ '+nodeLabel(l.to,lang):id};
  const jobLabel=id=>{const index=Number(id.slice(1))-1;return historicalJobLabel(id,lang)+' · '+linkLabel(inputs.links[index])};
  const query=demandFilter.trim().toLocaleLowerCase(lang==='tr'?'tr-TR':'en-US');
  const filtered=dataset.demands.filter(d=>d.demandMbps>0&&(d.id===inputs.demandId||!query||(nodeLabel(d.from,lang)+' '+nodeLabel(d.to,lang)).toLocaleLowerCase(lang==='tr'?'tr-TR':'en-US').includes(query)));

  return <section className="hd-demo">
    <div className="hd-hero">
      <div className="hd-heading"><div><h2>{dataset.name} · {dataset.year}</h2><p>{t('Historical real network benchmark · simulated maintenance','Tarihsel gerçek ağ veri seti · simüle edilmiş bakım')}</p></div><span className="hd-readonly">{t('Read only','Salt okunur')}</span></div>
      <p>{dataset.name.toLowerCase()==='abilene'?t('A historical US academic research backbone. Use this smaller network to see how maintenance on two links can isolate a service.','ABD akademik araştırma omurgasının tarihsel modeli. İki bağlantının bakımının bir hizmeti nasıl ayırabildiğini bu küçük ağda inceleyin.'):t('A historical international research and education backbone. Use its larger topology to compare the same maintenance-risk method on more links and traffic pairs.','Uluslararası araştırma ve eğitim omurgasının tarihsel modeli. Daha fazla bağlantı ve trafik çifti üzerinde aynı bakım-risk yöntemini deneyin.')}</p>
      <div className="hd-stats"><div><small>{t('Nodes','Düğüm')}</small><strong>{dataset.nodes.length}</strong></div><div><small>{t('Links','Bağlantı')}</small><strong>{dataset.links.length}</strong></div><div><small>{t('Published traffic demands','Yayımlanmış trafik talepleri')}</small><strong>{dataset.demands.length}</strong></div></div>
      <p className="hd-note">{t('Source: SNDlib historical topology and scaled static traffic matrix. Demand is evaluated one source–destination pair at a time, not simultaneous traffic. Maintenance jobs, timing, and delay costs are simulated.','Kaynak: SNDlib tarihsel topolojisi ve ölçeklenmiş statik trafik matrisi. Trafik talepleri kaynak–hedef çifti başına ayrı değerlendirilir; eş zamanlı trafik değildir. Bakım işleri, zamanları ve gecikme maliyetleri simüle edilir.')}</p>
      <p className="hd-note">{dataset.capacityBasis==='ONE_PUBLISHED_MODULE'?t('Capacity model: one published 40,000 Mbps module per link (assumption, not installed capacity).','Kapasite modeli: bağlantı başına yayımlanmış bir adet 40.000 Mbps modül (varsayım; kurulu kapasite değil).'):t('Capacity model: published pre-installed link capacity.','Kapasite modeli: veri setindeki yayımlanmış önceden kurulu bağlantı kapasitesi.')}{' '}<a href={dataset.source} target="_blank" rel="noreferrer">{t('Dataset source','Veri seti kaynağı')}</a></p>
    </div>
    <div className="hd-card">
      <div className="hd-heading"><h3>{t('1. Choose service and maintenance','1. Hizmeti ve bakımı seçin')}</h3><button type="button" className="hd-secondary" onClick={reset}>{t('Reset demo','Demoyu sıfırla')}</button></div>
      <div className="hd-selected"><b>{nodeLabel(model?.demand.from??dataset.demands.find(d=>d.id===inputs.demandId)?.from,lang)} → {nodeLabel(model?.demand.to??dataset.demands.find(d=>d.id===inputs.demandId)?.to,lang)}</b><span>{fmt(Number(inputs.demandMbps))} Mbps</span>{inputs.links.map((id,i)=><small key={id}>{historicalJobLabel("J"+(i+1),lang)}: {linkLabel(id)} · +{inputs.starts[i]} {t("min","dk")}</small>)}</div><details><summary>{t("Change traffic or maintenance settings","Trafik veya bakım ayarlarını değiştir")}</summary><div className="hd-fields"><label>{t("Search city or device ID","Şehir veya cihaz kimliği ara")}<input type="search" value={demandFilter} onChange={e=>setDemandFilter(e.target.value)} placeholder={t("City or ID","Şehir veya kimlik")}/></label></div><div className="hd-fields"><label>{t('Source → destination (historical traffic pair)','Kaynak → hedef (tarihsel trafik çifti)')}<select value={inputs.demandId} onChange={e=>changeDemand(e.target.value)}>{filtered.map(d=><option value={d.id} key={d.id}>{nodeLabel(d.from,lang)} → {nodeLabel(d.to,lang)} · {fmt(d.demandMbps)} Mbps</option>)}</select></label><label>{t('Simulated demand (Mbps)','Simülasyon talebi (Mbps)')}<input type="number" min="1" max="1000000000" value={inputs.demandMbps} onChange={e=>update({demandMbps:e.target.value})}/></label></div>
      <p className="hd-note">{t('Two hypothetical one-hour jobs, 15-minute start increments, up to 90 minutes delay per job. The initial example intentionally overlaps both source links.','İki varsayımsal bir saatlik iş, 15 dakikalık başlangıç adımları, iş başına en fazla 90 dakika gecikme. İlk örnekte iki kaynak bağlantısının bakımı bilinçli olarak çakışır.')}</p>
      {[0,1].map(i=><div key={i} className="hd-fields hd-job"><b>{historicalJobLabel("J"+(i+1),lang)}</b><label>{t('Affected link','Etkilenen bağlantı')}<select value={inputs.links[i]} onChange={e=>update({links:inputs.links.map((l,j)=>i===j?e.target.value:l)})}>{dataset.links.map(l=><option key={l.id} value={l.id} disabled={l.id===inputs.links[1-i]}>{nodeLabel(l.from,lang)} ↔ {nodeLabel(l.to,lang)}</option>)}</select></label><label>{t('Start (min)','Başlangıç (dk)')}<select value={inputs.starts[i]} onChange={e=>update({starts:inputs.starts.map((n,j)=>i===j?Number(e.target.value):n)})}>{grid.map(n=><option key={n} value={n}>+{n}</option>)}</select></label></div>)}
      </details>{computed.error&&<p role="alert" className="hd-alert">{t('Invalid scenario. Select distinct links, valid times and positive demand.','Geçersiz senaryo. Farklı bağlantılar, geçerli zamanlar ve pozitif trafik talebi seçin.')}</p>}
    </div>
    {model&&<div className="hd-card">
      <h3>{t('2. Understand the modeled impact','2. Modellenen etkiyi anlayın')}</h3>
      <div className={'hd-status '+(report.status==='FEASIBLE_IN_ALL_MODELED_WORLDS'?'ok':'risk')}>{status(report.status)}{!report.baselineFeasible&&' · '+t('Baseline cannot meet demand','Başlangıç ağı talebi karşılayamıyor')}</div>
      <p className="hd-note">{view==='proposed'?t('Showing the verified schedule, including these risk cards.','Doğrulanmış plan gösteriliyor; risk kartları da bu plana aittir.'):t('Showing the current schedule.','Mevcut plan gösteriliyor.')}</p>
      <div className="hd-stats"><div><small>{t('Service disconnected (min)','Hizmet kesintisi (dk)')}</small><strong>{fmt(scenario.outageMin)}</strong></div><div><small>{t('Insufficient bandwidth (min)','Yetersiz bant genişliği (dk)')}</small><strong>{fmt(scenario.shortfallMin)}</strong></div><div><small>{t('Baseline capacity (Mbps)','Başlangıç kapasitesi (Mbps)')}</small><strong>{fmt(scenario.baseline.maxDeliverableMbps)}</strong></div></div>
      {after&&<div className="hd-comparison"><div><small>{t('Current plan · risk','Mevcut plan · risk')}</small><strong>{fmt(risk(original))} {t('min','dk')}</strong></div><div><small>{t('Verified plan · risk','Doğrulanmış plan · risk')}</small><strong>{fmt(risk(after))} {t('min','dk')}</strong></div></div>}
      <div className="hd-heading"><h4>{t('Topology and timeline','Topoloji ve zaman çizelgesi')}</h4><div className="hd-toggle" role="group" aria-label={t('Schedule view','Takvim görünümü')}><button type="button" aria-pressed={view==='current'} onClick={()=>setView('current')}>{t('Current','Mevcut')}</button><button type="button" aria-pressed={view==='proposed'} disabled={!search?.revised} onClick={()=>setView('proposed')}>{t('Verified plan','Doğrulanmış plan')}</button></div></div>
      <Topology dataset={dataset} jobs={jobs} minute={minute} source={model.demand.from} target={model.demand.to} t={t} lang={lang}/>
      <div className="hd-timeline">{jobs.map(j=><div className="hd-track" key={j.id}><b title={jobLabel(j.id)}>{historicalJobLabel(j.id,lang)}</b><div><span className="hd-jobbar" style={{left:(100*j.startMin/H)+'%',width:(100*j.durationMin/H)+'%'}}>{j.startMin}–{j.startMin+j.durationMin}</span><i style={{left:(100*minute/H)+'%'}}/></div></div>)}
        <div className="hd-track"><b>{t('Risk','Risk')}</b><div>{scenario.intervals.map(i=><button type="button" key={i.startMin} aria-label={i.startMin+'–'+i.endMin+' · '+status(i.status)} title={i.startMin+'–'+i.endMin+' · '+status(i.status)} className={'hd-segment '+(i.status==='FEASIBLE_IN_MODEL'?'ok':i.status==='NO_ROUTE_IN_MODEL'?'risk':'warn')} style={{left:(100*i.startMin/H)+'%',width:(100*(i.endMin-i.startMin)/H)+'%'}} onClick={()=>setMinute(i.startMin)}/>)}<i style={{left:(100*minute/H)+'%'}}/></div></div>
      </div>
      <label className="hd-slider">{t('Inspect minute','Dakikayı incele')}: +{minute}<input type="range" min="0" max="239" value={minute} onChange={e=>setMinute(Number(e.target.value))}/></label>
      <div className={'hd-status '+(interval.status==='FEASIBLE_IN_MODEL'?'ok':'risk')}><strong>{status(interval.status)}</strong> · {fmt(interval.maxDeliverableMbps)} / {fmt(Number(inputs.demandMbps))} Mbps</div>
      <p>{t('Active jobs','Aktif işler')}: <b>{interval.activeJobIds.map(jobLabel).join('; ')||t('None','Yok')}</b>{interval.witnessJobIds.length>0&&<> · {t('Minimum outage witness','En küçük kesinti nedeni')}: <b>{interval.witnessJobIds.map(jobLabel).join(' + ')}</b></>}</p>
      {interval.status==='CAPACITY_SHORTFALL_IN_MODEL'&&<p>{t('Capacity bottleneck links','Kapasite darboğazı bağlantıları')}: {interval.bottleneckLinkIds.map(id=>linkLabel(id.replace(/^link:/,''))).join(', ')||'—'}</p>}
    </div>}
    {model&&<div className="hd-card">
      <h3>{t('3. Find a verified maintenance plan','3. Doğrulanmış bakım planı bul')}</h3>
      <div className="hd-fields"><label>{t('Latest finish (min from simulation start)','En geç bitiş (simülasyon başlangıcından itibaren dk)')}<input type="number" min="1" max="240" value={cutoff} onChange={e=>{setCutoff(e.target.value);clear()}}/></label><button type="button" disabled={!cutoffValid} onClick={runOptimization}>{t('Find verified plan','Doğrulanmış plan bul')}</button></div>
      {search?.error&&<p role="alert" className="hd-alert">{t('Optimization failed. No proposal displayed.','Optimizasyon başarısız. Öneri gösterilmiyor.')}</p>}
      {search?.search&&<div className={'hd-status '+(search.revised?'ok':'risk')} role="status"><strong>{status(search.search.searchStatus)}</strong><p>{fmt(search.search.candidatesChecked)} {t('schedules checked','takvim kontrol edildi')}</p>
        {after&&<><p><b>{t('Modeled at-risk minutes','Modellenen riskli süre')}: {risk(original)} → {risk(after)}</b></p>{search.search.plan.moves.map(m=><p key={m.jobId}>{jobLabel(m.jobId)}: +{m.oldStartMin} → +{m.newStartMin} {t('min','dk')} ({t('delay','gecikme')} {m.delayMin} {t('min','dk')})</p>)}<p>{t('Total delay','Toplam gecikme')}: {search.search.plan.totalDelayMin} {t('min','dk')} · {t('Illustrative cost','Örnek maliyet')}: {formatMoney(search.search.plan.totalDelayCost,lang)}</p></>}
      </div>}
      <p className="hd-note">{t('Model checks connectivity and capacity for a single service. Historical inputs are treated as complete only within the mathematical model, with no shared-physical-risk evidence or background reservations. This is not live network safety, SLA assurance or maintenance approval; no Jira writes.','Model tek bir hizmet için bağlantı ve kapasiteyi kontrol eder. Tarihsel girdiler yalnızca matematiksel model içinde tam kabul edilir; ortak fiziksel risk kanıtı veya arka plan rezervasyonu yoktur. Canlı ağ güvenliği, SLA garantisi ya da bakım onayı değildir; Jira kaydı değişmez.')}</p>
    </div>}
  </section>;
}
