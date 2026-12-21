import React from 'react';
import ReactDOM from 'react-dom';
import App from './App';
import CustomPlanner from './CustomPlanner';
import * as forgeBridge from '@forge/bridge';
import './App.css';

function Entry(){
  const [ctx,setCtx]=React.useState(undefined);
  React.useEffect(()=>{let live=true;Promise.resolve().then(()=>forgeBridge.view?.getContext?.()).then(v=>{if(live)setCtx(v??null)}).catch(()=>{if(live)setCtx(null)});return()=>{live=false}},[]);
  if(ctx===undefined)return <main className="dashboard">CutWitness…</main>;
  const opts=ctx?.extension?.modal;
  if(opts?.cutWitnessWidePlanner===true){const lang=opts.lang==='tr'?'tr':'en';const preset=['overlap','capacity','window'].includes(opts.preset)?opts.preset:'overlap';return <main className="dashboard pu-wide-dashboard"><header className="pu-heading"><h1>CutWitness + RouteGuard</h1><button type="button" onClick={()=>forgeBridge.view.close()}>{lang==='tr'?'Kapat':'Close'}</button></header><CustomPlanner lang={lang} initialPreset={preset} initialSnapshot={opts.snapshot}/></main>}
  return <App/>;
}

import '@atlaskit/css-reset';

ReactDOM.render(
  <React.StrictMode>
    <Entry />
  </React.StrictMode>,
  document.getElementById('root')
);

