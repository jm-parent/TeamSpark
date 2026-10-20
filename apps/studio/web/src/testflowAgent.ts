// Agent TestFlow local (apps/studio/agent) : il exécute les tests Playwright sur la machine de l'utilisateur.
export const AGENT_URL = 'http://127.0.0.1:5199';

export type AgentStatus = 'queued' | 'listing' | 'running' | 'login-required' | 'login-open' | 'uploading' | 'done' | 'failed' | 'cancelled';

export type AgentRun = {
  id: string;
  status: AgentStatus;
  message: string;
  loginUrl: string | null;
  titles: string[];
  log: string;
};

export const AGENT_TERMINAL: AgentStatus[] = ['done', 'failed', 'cancelled'];

async function call<T>(path: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${AGENT_URL}${path}`, { ...init, signal: AbortSignal.timeout(timeoutMs) });
  } catch {
    throw new Error('Agent TestFlow injoignable : lancez-le sur cette machine (npm start dans apps/studio/agent).');
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(body.error || `L’agent a répondu ${res.status}.`);
  return body;
}

export async function agentAvailable(): Promise<boolean> {
  try {
    await call('/health', {}, 2_000);
    return true;
  } catch {
    return false;
  }
}

export async function startAgentRun(input: { tests: { name: string; content: string }[]; baseUrl: string; tourId: string; token: string }): Promise<string> {
  const { runId } = await call<{ runId: string }>('/runs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return runId;
}

export const getAgentRun = (id: string) => call<AgentRun>(`/runs/${encodeURIComponent(id)}`);
export const openAgentLogin = (id: string) => call<AgentRun>(`/runs/${encodeURIComponent(id)}/login`, { method: 'POST' });
export const continueAgentRun = (id: string) => call<AgentRun>(`/runs/${encodeURIComponent(id)}/continue`, { method: 'POST' });
export const cancelAgentRun = (id: string) => call<AgentRun>(`/runs/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(() => undefined);
