import React,{useState} from 'react';
import RiskWorkspace from './RiskWorkspace';
import HistoricalDemo from './HistoricalDemo';
import abilene from '../../../src/historical-data/abilene.json';
import geant from '../../../src/historical-data/geant.json';
import './HistoricalDemo.css';

export default function DemoWorkspace(props){
  const [mode,setMode]=useState('quick');
  const tr=props.lang==='tr',t=(en,tt)=>tr?tt:en;
  return <>
    <section className="hd-source-picker" aria-label={t('Demo data source','Demo veri kaynağı')}>
      <h2>{t('Choose a demo data source','Demo veri kaynağını seçin')}</h2>
      <div className="hd-source-grid" role="group" aria-label={t('Network datasets','Ağ veri setleri')}>
        {[['quick','Quick Demo',t('Synthetic topology','Sentetik topoloji'),'5 / 6'],['abilene','Abilene',t('Historical real-world topology','Tarihsel gerçek ağ topolojisi'),'12 / 15'],['geant','GÉANT',t('Historical real-world topology','Tarihsel gerçek ağ topolojisi'),'22 / 36']].map(([id,name,label,counts])=>
          <button type="button" key={id} className="hd-source-button" aria-pressed={mode===id} onClick={()=>setMode(id)}>
            <strong>{name}</strong><span>{label}</span><small>{counts} {t('nodes / links','düğüm / bağlantı')}</small>
          </button>)}
      </div>
    </section>
    <div hidden={mode!=='quick'}><RiskWorkspace {...props}/></div>
    {mode!=='quick'&&<HistoricalDemo key={mode} dataset={mode==='abilene'?abilene:geant} lang={props.lang}/>}
  </>;
}
