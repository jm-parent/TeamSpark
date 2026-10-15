import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { Draft } from './draft';
import { deleteDraftFile, saveDraft, uploadDraftFile } from './draftApi';

type Named = { name: string; file: File };
type Input = {
  enabled: boolean;
  draft: Draft;
  shots: (Named & { caption: string })[];
  logo?: Named;
  tourAnalysis?: unknown;
  sessionId?: string;
  setSessionId: (id: string) => void;
  uploaded: MutableRefObject<Set<string>>; // fichiers déjà présents sur le serveur
  onSaved: () => void;
};

const DELAY_MS = 800;

// Un parcours choisi mais encore vide n'est pas une session à garder.
const hasContent = (d: Draft, shots: number) => !!d.kind && (d.reached.length > 1 || shots > 0 || !!d.repoContext || Object.values(d.fields).some((v) => v.trim()));

// Enregistre la session au fil de la saisie : captures et logo d'abord (envoyés une seule fois), puis l'état du formulaire.
// Les écritures sont sérialisées ; la dernière écriture reflète toujours le dernier état.
export function useDraftSync(input: Input) {
  const latest = useRef(input);
  latest.current = input;
  const idRef = useRef(input.sessionId);
  useEffect(() => void (idRef.current = input.sessionId), [input.sessionId]);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [error, setError] = useState('');

  const run = () => {
    timer.current = undefined;
    chain.current = chain.current
      .then(async () => {
        const o = latest.current;
        if (!o.enabled || !hasContent(o.draft, o.shots.length)) return;
        let id = idRef.current;
        if (!id) {
          id = crypto.randomUUID();
          idRef.current = id;
          o.uploaded.current = new Set();
          o.setSessionId(id);
        }
        setStatus('saving');
        const want = new Map<string, File>(o.shots.map((s) => [s.name, s.file]));
        if (o.logo && o.draft.logoMode === 'upload') want.set(o.logo.name, o.logo.file);
        for (const [name, file] of want) {
          if (o.uploaded.current.has(name)) continue;
          await uploadDraftFile(id, name, file);
          o.uploaded.current.add(name);
        }
        for (const name of [...o.uploaded.current]) {
          if (want.has(name)) continue;
          await deleteDraftFile(id, name);
          o.uploaded.current.delete(name);
        }
        await saveDraft(id, {
          state: {
            draft: o.draft,
            shots: o.shots.map(({ name, caption }) => ({ name, caption })),
            logo: want.has(o.logo?.name ?? '') ? o.logo?.name : undefined,
            tourAnalysis: o.tourAnalysis,
          },
          title: o.draft.fields.title,
          flow: o.draft.kind ?? '',
          step: o.draft.reached.at(-1) ?? '',
        });
        setError('');
        setStatus('saved');
        o.onSaved();
      })
      .catch((e: Error) => {
        setError(e.message);
        setStatus('error');
      });
  };

  useEffect(() => {
    if (!input.enabled || !hasContent(input.draft, input.shots.length)) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(run, DELAY_MS);
  }, [input.enabled, input.draft, input.shots, input.logo, input.tourAnalysis]);

  // Quitter l'écran ou masquer l'onglet n'attend pas la temporisation.
  useEffect(() => {
    const flush = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      run();
    };
    const onHide = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onHide);
    return () => (document.removeEventListener('visibilitychange', onHide), flush());
  }, []);

  return { status, error, cancel: () => (clearTimeout(timer.current), (timer.current = undefined)) };
}
