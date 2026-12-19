import React from 'react';

export default function GraphTopology({ graph, input }) {
  return (
    <section className="panel">
      <h2>V2 — Graph-derived topology</h2>

      <p>
        {graph.nodes.length} nodes · {graph.links.length} links
      </p>

      {input.scenarios.map((scenario) => (
        <div className="topology-world" key={scenario.id}>
          <h3>{scenario.name}</h3>
          <p>{scenario.paths.length} generated routes</p>

          {scenario.paths.map((path) => (
            <div className="topology-route" key={path.id}>
              <div className="route-flow">
                {path.name.split('→').map((node, index) => (
                  <React.Fragment key={index}>
                    {index > 0 && <span>→</span>}
                    <span className="network-node">
                      {node.trim()}
                    </span>
                  </React.Fragment>
                ))}
              </div>

              <p>
                Physical resources: {
                  path.resourceIds.filter(
                    id => !id.startsWith('node:') &&
                          !id.startsWith('link:')
                  ).join(', ')
                }
              </p>
            </div>
          ))}
        </div>
      ))}
    </section>
  );
}