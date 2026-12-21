import {usePanelTranslation} from './PanelLanguage';
import React,{useState,useEffect,useRef} from 'react';
import {invoke} from '@forge/bridge';
const descriptions={COMMENT:'Save the analysis on the current Jira issue.',SHIFT:'Preview the old and new maintenance times before applying.',LINK:'Connect the related maintenance ticket to this issue.',JSM:'Create a verification request for missing physical-route evidence.',CONFLUENCE:'Publish a risk report under the configured Confluence report page.',ASSETS:'Read the configured inventory schema and object type.'};
const names={COMMENT:'Add analysis comment',SHIFT:'Move maintenance window',LINK:'Link conflicting maintenance',JSM:'Request evidence verification',CONFLUENCE:'Publish risk report',ASSETS:'Inspect Assets inventory'};
export default function QuickJiraActions({siteMode,onAction,revisionSignal}){
  const panelT=usePanelTranslation();
  const [plan,setPlan]=useState(null),[selected,setSelected]=useState(''),[confirmed,setConfirmed]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');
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
      setMessage((r.auditStatus?'Audit: '+r.auditStatus+' · ':'')+(r.kind==='JSM'?'Request '+r.requestKey+(r.linked?' created and linked.':' created; link not verified.'):r.kind==='CONFLUENCE'?'Verified page ID: '+r.pageId:r.kind==='ASSETS'?'Assets check: '+r.status:'Jira action confirmed.')+' Prepare a fresh plan for another action.');
    }catch(e){setError(e.message+' Check destination before retrying.')}finally{onAction?.();setBusy(false)}
  }
  if(siteMode!=='CONFIGURED')return null;
  return <section className="panel cw-advanced"><div className="pu-heading"><h2>{panelT("Review and execute Jira actions")}</h2><span className="pu-kicker" style={{color:"#17677d"}}>{panelT("Development sandbox only.")}</span></div><p>{panelT("Prepare a fresh plan from saved Jira records. These are sandbox-only actions; schedule changes use the server's connectivity proposal, not the capacity simulation.")}</p>
    <button type="button" disabled={busy} onClick={prepare}>{panelT(busy?'Working…':'Prepare current actions')}</button>
    {panelT(plan&&<div><p><b>{panelT(plan.issueKey)} · {panelT(plan.status)}</b>{panelT(" · Revision ")}{panelT(plan.revision)}</p><p>{panelT(plan.writesEnabled?'Development sandbox only.':'Writes disabled; read-only checks only.')}</p>
      {panelT(plan.actions.map(a=><label key={a.id} className={"pu-action-card "+(selected===a.id?"selected ":"")+(!a.enabled?"disabled":"")}><input type="radio" name="quick-configured-action" checked={selected===a.id} disabled={busy||!a.enabled} onChange={()=>{setSelected(a.id);setConfirmed(false)}}/> <div><b>{panelT(names[a.kind]||a.kind)}</b> · {panelT(a.target)}<small style={{display:"block",marginTop:4}}>{panelT(descriptions[a.kind]??"")}</small>{panelT(!a.enabled?' (disabled)':'')}{panelT(a.kind==='SHIFT'&&<span style={{display:'block',fontSize:12}}>{panelT(a.oldStart)} – {panelT(a.oldEnd)} → {panelT(a.newStart)} – {panelT(a.newEnd)}</span>)}</div></label>))}
      <label style={{display:'block',margin:'12px 0'}}><input type="checkbox" checked={confirmed} disabled={!action?.enabled||busy} onChange={e=>setConfirmed(e.target.checked)}/>{panelT(" I confirm this specific sandbox action.")}</label>
      <button type="button" disabled={!action?.enabled||!confirmed||busy} onClick={execute}>{panelT("Execute confirmed action")}</button></div>)}
    {panelT(message&&<p role="status" className="pu-result good">{panelT(message)}</p>)}{panelT(error&&<p role="alert" className="warning">{panelT(error)}</p>)}
  </section>
}

