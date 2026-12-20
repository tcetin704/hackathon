import { runAdvancedDemo } from './advanced-engine.mjs';
import inventory from './engine/fixtures/netbox-inventory-demo.json';
import capacity from './engine/fixtures/capacity-demo-input.json';
import costs from './engine/fixtures/evidence-cost-demo-profile.json';

export function analyzeAdvancedDemo(req) {
  return runAdvancedDemo(req?.payload, { inventory, capacity, costs });
}
