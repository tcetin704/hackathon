import {usePanelTranslation,PanelLanguageContext} from './PanelLanguage';
import React,{useState,useEffect,useRef,useContext} from 'react';
import {invoke} from '@forge/bridge';
const descriptions={COMMENT:'Save the analysis on the current Jira issue.',SHIFT:'Preview the old and new maintenance times before applying.',LINK:'Connect the related maintenance ticket to this issue.',JSM:'Create a verification request for missing physical-route evidence.',CONFLUENCE:'Publish a risk report under the configured Confluence report page.',ASSETS:'Read the configured inventory schema and object type.'};
const names={COMMENT:'Add analysis comment',SHIFT:'Move maintenance window',LINK:'Link conflicting maintenance',JSM:'Request evidence verification',CONFLUENCE:'Publish risk report',ASSETS:'Inspect Assets inventory'};
export default function QuickJiraActions({siteMode,onAction,revisionSignal}){
  const panelT=usePanelTranslation();
  const lang=useContext(PanelLanguageContext),t=(en,tr)=>lang==='tr'?tr:en;
  const [plan,setPlan]=useState(null),[selected,setSelected]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState(''),[receipts,setReceipts]=useState([]);
  const generation=useRef(0);
  useEffect(()=>{generation.current++;setPlan(null);setSelected('');setConfirmed(false)},[siteMode,revisionSignal]);
  async function prepare(){
    const id=++generation.current;setBusy(true);setError('');setMessage('');setPlan(null);setSelected('');setConfirmed(false);
    try{
      const draft=await invoke('loadSiteConfigDraft');
      if(!draft?.ok||!draft.draft?.revision)throw Error(draft?.error?.message||'No saved site configuration.');
      const r=await invoke('prepareConfiguredJiraAction',{expectedRevision:draft.draft.revision});
      if(!r?.ok||!r.actionPlan)throw Error(r?.error?.message||'Could not prepare actions.');
      if(id===generation.current)setPlan(r.actionPlan);
    }catch(e){setError(e.message)}finally{setBusy(false)}
  }
  const action=plan?.actions.find(a=>a.id===selected);
  async function execute(){
    if(!action?.enabled||!confirmed||busy)return;
    const payload={expectedRevision:plan.revision,fingerprint:plan.fingerprint,actionId:action.id,confirmed:true};
    setBusy(true);setError('');setMessage('');setPlan(null);setSelected('');setConfirmed(false);
    try{
      const r=await invoke('executeConfiguredJiraAction',payload);
      if(!r?.ok)throw Error(r?.error?.message||'Action outcome uncertain. Check destination before retrying.');
      setReceipts(prev=>[...prev,{kind:r.kind,target:r.requestKey??r.pageId??action.target,status:r.auditStatus??'confirmed',linked:r.linked}]);
      setMessage((r.auditStatus?'Audit: '+r.auditStatus+' · ':'')+(r.kind==='JSM'?'Request '+r.requestKey+(r.linked?' created and linked.':' created; link not verified.'):r.kind==='CONFLUENCE'?'Verified page ID: '+r.pageId:r.kind==='ASSETS'?'Assets check: '+r.status:'Jira action confirmed.')+' Prepare a fresh plan for another action.');
    }catch(e){setError(e.message+' Check destination before retrying.')}finally{onAction?.();setBusy(false)}
  }
  if(siteMode!=='CONFIGURED')return null;
  return <section className="panel cw-advanced"><div className="pu-heading"><h2>{panelT("Review and execute Jira actions")}</h2><span className="pu-kicker" style={{color:"#17677d"}}>{panelT("Development sandbox only.")}</span></div><p>{panelT("Prepare a fresh plan from saved Jira records. These are sandbox-only actions; schedule changes use the server's connectivity proposal, not the capacity simulation.")}</p>
    <p className="jd-note">{t('Synthetic Jira cost inputs are USD per minute. Review previously entered demo amounts before using this version.','Sentetik Jira maliyet girdileri USD/dk kabul edilir. Bu sürümü kullanmadan önce eski örnek tutarları gözden geçirin.')}</p><div className="pu-flow"><span>{t('1. Recheck saved risk','1. Kayıtlı riski kontrol et')}</span><span>{t('2. Request evidence','2. Kanıt iste')}</span><span>{t('3. Publish report','3. Rapor yayımla')}</span></div><button type="button" disabled={busy} onClick={prepare}>{panelT(busy?'Working…':'Prepare current actions')}</button>
    {panelT(plan&&<div><p><b>{panelT(plan.issueKey)} · {panelT(plan.status)}</b>{panelT(" · Revision ")}{panelT(plan.revision)}</p><p>{panelT(plan.writesEnabled?'Development sandbox only.':'Writes disabled; read-only checks only.')}</p>
      {plan.riskSummary&&<div className="pu-panel"><h3>{t('Fresh Jira risk summary','Güncel Jira risk özeti')}</h3><div className="pu-kpis"><div><small>{t('Worst modeled outage (min)','En kötü modellenen kesinti (dk)')}</small><b>{plan.riskSummary.worstOutageMin}</b></div><div><small>{t('Proposed shift (min)','Önerilen erteleme (dk)')}</small><b>{plan.riskSummary.shift?.delayMin??'—'}</b></div><div><small>{t('Modeled shift cost','Örnek erteleme maliyeti')}</small><b>{plan.riskSummary.shift?.delayCost==null?'—':plan.riskSummary.shift.delayCost+' '+plan.currency}</b></div></div>{plan.riskSummary.question&&<p>{t('Evidence to verify: ','Doğrulanacak kanıt: ')}{panelT(plan.riskSummary.question.question)}</p>}<p>{t('This is the server connectivity model, not the local capacity or financial plan.','Bu sunucudaki bağlantı modelidir; yerel kapasite veya maliyet planı değildir.')}</p><p><b>Rovo / MCP:</b> {t('Ask CutWitness Risk Assistant: Why should maintenance be rescheduled for ','CutWitness Risk Assistant’a sor: Şu bakım neden ertelenmeli: ')}{plan.issueKey}?</p></div>}{panelT([...plan.actions].sort((a,b)=>({JSM:0,CONFLUENCE:1,ASSETS:2,COMMENT:3,LINK:4,SHIFT:5}[a.kind]??6)-({JSM:0,CONFLUENCE:1,ASSETS:2,COMMENT:3,LINK:4,SHIFT:5}[b.kind]??6)).map(a=><label key={a.id} className={"pu-action-card "+(selected===a.id?"selected ":"")+(!a.enabled?"disabled":"")}><input type="radio" name="quick-configured-action" checked={selected===a.id} disabled={busy||!a.enabled} onChange={()=>{setSelected(a.id);setConfirmed(false)}}/> <div><b>{panelT(names[a.kind]||a.kind)}</b> · {panelT(a.target)}<small style={{display:"block",marginTop:4}}>{panelT(descriptions[a.kind]??"")}</small>{panelT(!a.enabled?' (disabled)':'')}{panelT(a.kind==='SHIFT'&&<span style={{display:'block',fontSize:12}}>{panelT(a.oldStart)} – {panelT(a.oldEnd)} → {panelT(a.newStart)} – {panelT(a.newEnd)}</span>)}</div></label>))}
      <label style={{display:'block',margin:'12px 0'}}><input type="checkbox" checked={confirmed} disabled={!action?.enabled||busy} onChange={e=>setConfirmed(e.target.checked)}/>{panelT(" I confirm this specific sandbox action.")}</label>
      <button type="button" disabled={!action?.enabled||!confirmed||busy} onClick={execute}>{panelT("Execute confirmed action")}</button></div>)}
    {receipts.length>0&&<div className="pu-panel"><h3>{t('Completed in this session','Bu oturumda tamamlanan işlemler')}</h3>{receipts.map((r,i)=><p key={i}>{panelT(names[r.kind]??r.kind)} · {r.target} · {panelT(r.status)}{r.linked===false?' · '+t('Link not verified','Bağlantı doğrulanmadı'):''}</p>)}<small>{t('Prepare a fresh plan before each new action.','Her yeni işlemden önce yeni plan hazırlayın.')}</small></div>}{panelT(message&&<p role="status" className="pu-result good">{panelT(message)}</p>)}{panelT(error&&<p role="alert" className="warning">{panelT(error)}</p>)}
  </section>
}

