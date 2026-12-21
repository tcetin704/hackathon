import React,{useState,useEffect} from 'react';
import RiskWorkspace from './RiskWorkspace';
import HistoricalDemo from './HistoricalDemo';
import JuryDemo from './JuryDemo';
import abilene from '../../../src/historical-data/abilene.json';
import geant from '../../../src/historical-data/geant.json';
import './HistoricalDemo.css';

export default function DemoWorkspace(props){
  const [mode,setMode]=useState('quick'),[detailed,setDetailed]=useState(false);
  useEffect(()=>{if(props.jiraReviewSignal){setMode('quick');setDetailed(true)}},[props.jiraReviewSignal]);
  const tr=props.lang==='tr',t=(en,tt)=>tr?tt:en;
  return <>
    {mode==='quick'&&!detailed&&props.siteMode==='SETUP_REQUIRED'&&<button type="button" className="rw-secondary" onClick={props.onNavigateActions}>{t('Set up a live Jira demo','Canlı Jira demosunu kur')}</button>}
    {mode==='quick'&&!detailed&&props.siteMode==='CONFIGURED'&&<button type="button" className="rw-secondary" onClick={()=>setDetailed(true)}>{t("Open current Jira issue analysis","Mevcut Jira bileti analizini aç")}</button>}
    {mode==='quick'&&!detailed&&<JuryDemo lang={props.lang} onExplore={()=>setDetailed(true)} onActions={props.onNavigateActions} onValidation={props.onNavigateValidation} onHistorical={setMode} onPlanner={props.onNavigatePlanner}/>}
    {mode==='quick'&&detailed&&<button type="button" className="rw-secondary" onClick={()=>setDetailed(false)}>{t('← Back to guided Quick Demo','← Rehberli Hızlı Demo')}</button>}
    <div hidden={mode!=='quick'||!detailed}><RiskWorkspace {...props}/></div>
    <section className="hd-source-picker" aria-label={t('Demo data source','Demo veri kaynağı')}>
      <h2>{t('Explore another network','Başka bir ağ modelini keşfedin')}</h2>
      <p className="hd-note">{t('Start with Quick Demo, then try the same risk engine on historical network data.','Hızlı Demo ile başlayın, ardından aynı risk motorunu tarihsel ağ verileriyle deneyin.')}</p>
      <div className="hd-source-grid" role="group" aria-label={t('Network datasets','Ağ veri setleri')}>
        {[['quick',t('Quick Demo','Hızlı Demo'),t('Small synthetic example: learn how the problem works.','Küçük sentetik örnek: problemi öğrenin.'),'5 / 6'],['abilene','Abilene',t('Historical US research network (2004).','ABD tarihsel araştırma ağı (2004).'),'12 / 15'],['geant','GÉANT',t('Historical international research network (2005).','Uluslararası tarihsel araştırma ağı (2005).'),'22 / 36']].map(([id,name,label,counts])=>
          <button type="button" key={id} className="hd-source-button" aria-pressed={mode===id} onClick={()=>{setMode(id);if(id==='quick')setDetailed(false)}}>
            <strong>{name}</strong><span>{label}</span><small>{counts} {t('nodes / links','düğüm / bağlantı')}</small><small>{id==='quick'?t('Synthetic','Sentetik'):t('Historical topology · simulated maintenance','Tarihsel topoloji · simüle bakım')}</small>
          </button>)}
      </div>
    </section>
    {mode!=='quick'&&<HistoricalDemo key={mode} dataset={mode==='abilene'?abilene:geant} lang={props.lang}/>}
  </>;
}
