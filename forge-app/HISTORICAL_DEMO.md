# Historical network demo (research / hackathon)

Risk overview has three data sources: **Quick Demo** (synthetic topology), **Abilene** and **GÉANT** (historical real-world SNDlib topologies and scaled static demand matrices). No remote service, account, or setup is needed after installation. These demos run locally and never write Jira data.

The normalized numerical records in `src/historical-data` are extracted from the public SNDlib native network files (NODES, LINKS, DEMANDS; ID, endpoints, coordinates and numerical capacities/demands). Source: SNDlib, Poznan University of Technology. See [network catalogue](https://sndlib.put.poznan.pl/networks.overview.action), [Abilene](https://sndlib.put.poznan.pl/abilene.overview.action) (Yin Zhang, University of Texas), [GÉANT](https://sndlib.put.poznan.pl/geant.overview.action) (Steve Uhlig, Telekom Laboratories / TU Berlin). The historical data and attribution are distinct from the CutWitness code. Confirm applicable dataset distribution/use rights before any commercial release.

- Abilene (2004): 12 nodes, 15 links, 132 directed demands; published pre-installed capacities.
- GÉANT (2005): 22 nodes, 36 links, 462 directed demands; each link receives one published 40,000 Mbps module as a modeling assumption, not evidence of installed capacity.
- Both matrices are scaled historical peak-demand data, not live traffic. Only one selected source-destination demand is simulated at once. No shared-risk evidence, concurrent demand routing, background reservations, telemetry, actual loss history, production or maintenance approval.
- Maintenance jobs are deliberately hypothetical, not historical events. Default scenario overlaps two 60-minute jobs beginning at +0/+15 minutes on the source node's two incident links. In either network the default demand yields a modeled 45-minute disconnection. The native optimizer delays J2 from +15 to +60 (45-minute shift) and rechecks 0 outage and 0 shortfall. Different demand, maintenance links, time settings or window end can return no feasible plan.
- The source selector preserves the existing synthetic Quick Demo and configured Jira analysis. Historical demos remain independent of all site binding and write paths.

From forge-app (Node 24):
```
node scripts/historical-demo-regression.mjs
node scripts/judge-experience-regression.mjs
node scripts/digital-twin-regression.mjs
node scripts/panel-localization-regression.mjs
```

To verify in Jira: Risk overview → Abilene / GÉANT → confirm 45 modeled outage minutes → Find verified plan → confirm 0 modeled at-risk minutes and 45-minute delay. At latest finish +90 minutes the default two-job example has no feasible plan within the search limits; a cutoff of +60 is already violated by J2. Switch demand and links, adjust the timeline, and toggle TR/EN. Quick Demo must still work as before.

The source figures in the Validation tab are separate offline benchmarks and are not claimed as results of a new interactive demo run.
