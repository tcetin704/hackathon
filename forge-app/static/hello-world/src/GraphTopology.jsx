import {usePanelTranslation} from './PanelLanguage';
import React from 'react';

export default function GraphTopology({ graph, input }) {
  const panelT=usePanelTranslation();
  return (
    <section className="panel">
      <h2>{panelT("V2 — Graph-derived topology")}</h2>

      <p>
        {panelT(graph.nodes.length)}{panelT(" nodes · ")}{panelT(graph.links.length)}{panelT(" links")}</p>

      {panelT(input.scenarios.map((scenario) => (
        <div className="topology-world" key={scenario.id}>
          <h3>{panelT(scenario.name)}</h3>
          <p>{panelT(scenario.paths.length)}{panelT(" generated routes")}</p>

          {panelT(scenario.paths.map((path) => (
            <div className="topology-route" key={path.id}>
              <div className="route-flow">
                {panelT(path.name.split('→').map((node, index) => (
                  <React.Fragment key={index}>
                    {panelT(index > 0 && <span>→</span>)}
                    <span className="network-node">
                      {panelT(node.trim())}
                    </span>
                  </React.Fragment>
                )))}
              </div>

              <p>{panelT("Physical resources: ")}{
                  panelT(path.resourceIds.filter(
                    id => !id.startsWith('node:') &&
                          !id.startsWith('link:')
                  ).join(', '))
                }
              </p>
            </div>
          )))}
        </div>
      )))}
    </section>
  );
}
