// Static AICO agent registry. Each entry pairs an agent with the AgentDB
// namespace it owns and a small role descriptor. The dashboard reads counts
// from these namespaces to compute per-agent activity.

export const AGENTS = [
  { id: 'ceo',        name: 'CEO Agent',         layer: 'executive', namespace: 'aico:ceo',     role: 'Captures human vision into structured goals + OKRs' },
  { id: 'cto',        name: 'CTO Agent',         layer: 'executive', namespace: 'aico:cto',     role: 'Architecture + ticket fan-out to delivery layer' },
  { id: 'product',    name: 'Product Agent',     layer: 'executive', namespace: 'aico:pm',      role: 'User spec + Gherkin acceptance criteria' },
  { id: 'business',   name: 'Business Agent',    layer: 'executive', namespace: 'aico:biz',     role: 'Cost / ROI / risk; go/no-go gate' },
  { id: 'frontend',   name: 'Frontend Agent',    layer: 'delivery',  namespace: 'aico:fe',      role: 'UI components, routes, state' },
  { id: 'backend',    name: 'Backend Agent',     layer: 'delivery',  namespace: 'aico:be',      role: 'API endpoints, data models, migrations' },
  { id: 'uiux',       name: 'UI/UX Agent',       layer: 'delivery',  namespace: 'aico:ux',      role: 'Wireframes, design tokens, a11y' },
  { id: 'qa',         name: 'QA Agent',          layer: 'delivery',  namespace: 'aico:qa',      role: 'Test runs + acceptance verdict (the gate)' },
  { id: 'security',   name: 'Security Agent',    layer: 'ops',       namespace: 'aico:sec',     role: 'AIDefence + CVE; ships only if clean/warn' },
  { id: 'devops',     name: 'DevOps Agent',      layer: 'ops',       namespace: 'aico:devops',  role: 'Git + PR + CI watch (bounded)' },
  { id: 'deployment', name: 'Deployment Agent',  layer: 'ops',       namespace: 'aico:deploy',  role: 'Production deploy, gated by approval' },
];

export function agentById(id) {
  return AGENTS.find(a => a.id === id);
}
