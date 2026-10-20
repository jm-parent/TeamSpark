export type Step = { id: string; label: string; state: 'todo' | 'running' | 'done' | 'error'; log: string[]; startedAt?: number; endedAt?: number };
export type FileInfo = { name: string; size: number; kind: 'md' | 'logo' | 'video' | 'image' };

export type JobView = {
  id: string;
  title: string;
  status: 'queued' | 'running' | 'done' | 'error';
  durationMs?: number;
  steps: Step[];
  log: string[];
  usage?: {
    calls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    tokensComplete: boolean;
    aiu: { value: number | null; complete: boolean };
    apiEstimate: { eur: number | null; complete: boolean; missingModels: string[] };
  };
  error?: string;
  result?: {
    slug: string;
    partial?: boolean;
    projectMd: string;
    files: FileInfo[];
    extras: { name: string; size: number }[];
    shareCopy?: string;
    omitted: string[];
    warnings: string[];
    videoSeconds?: number;
  };
};
