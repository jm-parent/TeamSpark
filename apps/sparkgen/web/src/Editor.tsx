import { useEffect, useRef, useState } from 'react';
import {
  errorLines,
  regenerateScene,
  saveStoryboard,
  validateStoryboard,
  type Options,
  type Scene,
  type Storyboard,
} from './api.ts';
import {
  createScene,
  LIMITS,
  moveScene,
  storyboardErrors,
  totalDuration,
} from './editor.ts';
import { DurationBar } from './DurationBar.tsx';
import { SceneCard } from './SceneCard.tsx';
import { ValidateForm } from './ValidateForm.tsx';

// Délai d'auto-sauvegarde des brouillons après la dernière modification.
const AUTOSAVE_DELAY_MS = 800;

type SaveState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; lines: string[] };

type Props = {
  jobId: string;
  initial: Storyboard;
  onValidated: () => void;
};

export function Editor({ jobId, initial, onValidated }: Props) {
  const [storyboard, setStoryboard] = useState<Storyboard>(initial);
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [actionLines, setActionLines] = useState<string[]>([]);

  // `latest` est la version la plus récente (lue par les timers et les gestionnaires) ; `lastSaved` évite les PUT inutiles.
  const latest = useRef(initial);
  const lastSaved = useRef(JSON.stringify(initial));
  const timer = useRef<number | undefined>(undefined);
  // Sauvegardes sérialisées : un PUT ne part qu'après la fin du précédent.
  const queue = useRef<Promise<void>>(Promise.resolve());

  const locked = storyboard.status === 'validated';
  const busy = validating || regenerating !== null;
  const errors = storyboardErrors(storyboard.scenes);
  const total = totalDuration(storyboard.scenes);

  const cancelTimer = () => window.clearTimeout(timer.current);

  const doSave = async (sb: Storyboard): Promise<boolean> => {
    const json = JSON.stringify(sb);
    if (json === lastSaved.current) return true;
    setSave({ kind: 'saving' });
    try {
      await saveStoryboard(jobId, sb);
      lastSaved.current = json;
      setSave({ kind: 'saved' });
      return true;
    } catch (e) {
      setSave({ kind: 'error', lines: errorLines(e) });
      return false;
    }
  };

  const enqueue = (sb: Storyboard): Promise<boolean> => {
    const step = queue.current.then(() => doSave(sb));
    queue.current = step.then(() => undefined);
    return step;
  };

  // Une modification invalide n'est jamais envoyée au serveur.
  const saveNow = (): Promise<boolean> => {
    cancelTimer();
    if (storyboardErrors(latest.current.scenes).length > 0) return Promise.resolve(false);
    return enqueue(latest.current);
  };

  const commit = (next: Storyboard) => {
    latest.current = next;
    setStoryboard(next);
    cancelTimer();
    timer.current = window.setTimeout(() => void saveNow(), AUTOSAVE_DELAY_MS);
  };

  const setScenes = (scenes: Scene[]) => commit({ ...latest.current, scenes });

  const updateScene = (index: number, patch: Partial<Scene>) =>
    setScenes(latest.current.scenes.map((s, i) => (i === index ? { ...s, ...patch } : s)));

  const addScene = () => setScenes([...latest.current.scenes, createScene(latest.current.scenes)]);

  const removeScene = (index: number) => setScenes(latest.current.scenes.filter((_, i) => i !== index));

  const moveSceneAt = (index: number, to: number) => {
    if (to < 0 || to >= latest.current.scenes.length) return;
    setScenes(moveScene(latest.current.scenes, index, to));
  };

  const regenerate = async (index: number, instruction: string) => {
    const sceneId = latest.current.scenes[index].id;
    setActionLines([]);
    if (storyboardErrors(latest.current.scenes).length > 0) {
      setActionLines(['Corrigez les règles signalées avant de régénérer la scène.']);
      return;
    }
    setRegenerating(sceneId);
    try {
      if (!(await saveNow())) {
        setActionLines(['Enregistrement impossible : régénération annulée.']);
        return;
      }
      const { storyboard: next } = await regenerateScene(jobId, sceneId, instruction);
      latest.current = next;
      lastSaved.current = JSON.stringify(next);
      setStoryboard(next);
      setSave({ kind: 'saved' });
    } catch (e) {
      setActionLines(errorLines(e));
    } finally {
      setRegenerating(null);
    }
  };

  const validate = async (options: Options) => {
    setActionLines([]);
    setValidating(true);
    try {
      if (!(await saveNow())) {
        setActionLines(['Enregistrement impossible : validation annulée.']);
        return;
      }
      const { storyboard: next } = await validateStoryboard(jobId, options);
      latest.current = next;
      lastSaved.current = JSON.stringify(next);
      setStoryboard(next);
      onValidated();
    } catch (e) {
      setActionLines(errorLines(e));
    } finally {
      setValidating(false);
    }
  };

  // Enregistre les modifications en attente quand l'onglet est masqué ou que l'éditeur se ferme.
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void saveNow();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void saveNow();
    };
    // Le composant est remonté par `key` à chaque job : saveNow ne dépend que de refs et de jobId stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusText = (() => {
    if (locked) return 'Storyboard validé : lecture seule.';
    switch (save.kind) {
      case 'saving':
        return 'Enregistrement…';
      case 'saved':
        return 'Brouillon enregistré.';
      default:
        return '';
    }
  })();

  return (
    <section className="editor">
      <div className="toolbar">
        <h2>Storyboard</h2>
        <DurationBar total={total} max={LIMITS.totalMax} />
        <span className="muted" role="status">{statusText}</span>
      </div>

      {!locked && errors.length > 0 && (
        <div className="alert" role="alert">
          <p>Modifications non enregistrées tant que ces règles ne sont pas respectées :</p>
          <ul>
            {errors.map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}
      {save.kind === 'error' && (
        <div className="alert" role="alert">
          <p>Erreur d'enregistrement :</p>
          <ul>
            {save.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}
      {actionLines.length > 0 && (
        <div className="alert" role="alert">
          <ul>
            {actionLines.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      <ol className="scenes">
        {storyboard.scenes.map((scene, i) => (
          <li key={scene.id}>
            <SceneCard
              scene={scene}
              index={i}
              count={storyboard.scenes.length}
              readOnly={locked || busy}
              regenerating={regenerating === scene.id}
              errors={errors.filter((e) => e.startsWith(`Scène ${i + 1} `))}
              onChange={(patch) => updateScene(i, patch)}
              onMove={(to) => moveSceneAt(i, to)}
              onRemove={() => removeScene(i)}
              onRegenerate={(instruction) => void regenerate(i, instruction)}
            />
          </li>
        ))}
      </ol>

      {!locked && (
        <div className="actions">
          <button type="button" className="secondary" onClick={addScene} disabled={busy}>
            Ajouter une scène
          </button>
        </div>
      )}

      {locked ? (
        <p className="muted">Le rendu utilise les options validées ci-dessous.</p>
      ) : (
        <ValidateForm
          options={storyboard.options}
          disabled={errors.length > 0 || busy}
          onValidate={validate}
        />
      )}
    </section>
  );
}
