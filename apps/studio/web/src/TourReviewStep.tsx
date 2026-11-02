import { useEffect, useRef, useState } from 'react';
import { Button } from '@sparks/ui/Button';
import { Input } from '@sparks/ui/Input';
import { Textarea } from '@sparks/ui/Textarea';
import BlurPicker from './BlurPicker';
import { blurImage } from './blurImage';
import type { Draft } from './draft';
import Err from './Err';
import { fetchTourMarkdown, fetchTourShot, getTour, shotUrl, type TourView } from './tourApi';
import { hostOf, type TourAnalysis } from './tourFlow';
import {
  MAX_SHOTS,
  addBlur,
  defaultEdits,
  initialShots,
  maskableInputs,
  removeBlur,
  reviewRequest,
  selected,
  setCaption,
  setLabel,
  toggleMasked,
  toggleRemoved,
  toggleShot,
  type Edits,
  type ReviewMeta,
  type ShotEdit,
} from './tourReview';

type Props = {
  draft: Draft;
  update: (patch: Partial<Draft>) => void;
  analysis?: TourAnalysis;
  onShots: (items: { file: File; caption: string }[]) => void;
};

// Les zones de flou visent les images non floutées : l’état validé reste donc en mémoire, jamais dans le brouillon.
type Saved = { edits: Edits; meta: ReviewMeta; shots: ShotEdit[] };
const saved = new Map<string, Saved>();

// Monté seulement pendant l'étape : les modifications non validées sont perdues en la quittant ; la validation applique tout d'un coup.
export default function TourReview({ draft, update, analysis, onShots }: Props) {
  const [view, setView] = useState<TourView>();
  const [edits, setEdits] = useState<Edits>();
  const [meta, setMeta] = useState<ReviewMeta>({ title: '', context: '', interpretation: '' });
  const [shots, setShots] = useState<ShotEdit[]>();
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [validating, setValidating] = useState(false);
  const version = useRef(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!draft.tourId) {
      setError('Aucune visite à relire : revenez à l’étape précédente.');
      return;
    }
    const ctl = new AbortController();
    getTour(draft.tourId, ctl.signal)
      .then((v) => {
        if (!v.steps || !v.tour) throw new Error('La visite n’a pas encore été reçue.');
        setView(v);
        const keep = saved.get(v.id);
        if (keep && keep.edits.labels.length === v.steps.length && keep.shots.every((k) => v.tour!.shots.some((s) => s.id === k.id))) {
          setEdits(keep.edits);
          setMeta(keep.meta);
          setShots(keep.shots);
          return;
        }
        setEdits(defaultEdits(v.steps, analysis));
        setMeta({ title: draft.fields.title || hostOf(v.target), context: analysis?.description ?? '', interpretation: analysis?.interpretation ?? '' });
        setShots(initialShots(v.tour.shots.map((s) => s.id), analysis));
      })
      .catch((err: Error) => {
        if (!ctl.signal.aborted) setError(err.message);
      });
    return () => ctl.abort();
  }, [draft.tourId]);

  useEffect(() => {
    if (!view || !edits) return;
    let live = true;
    const timer = setTimeout(() => {
      fetchTourMarkdown(view.id, reviewRequest(edits, meta)).then(
        (md) => live && setPreview(md),
        () => live && setPreview(''),
      );
    }, 400);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [view, edits, meta]);

  // Toute modification après une validation oblige à valider de nouveau.
  const touch = () => {
    version.current++;
    if (draft.tourReviewed) update({ tourReviewed: false });
  };
  const editSteps = (fn: (e: Edits) => Edits) => (touch(), setEdits((e) => e && fn(e)));
  const editShots = (fn: (s: ShotEdit[]) => ShotEdit[]) => (touch(), setShots((s) => s && fn(s)));
  const editMeta = (change: Partial<ReviewMeta>) => (touch(), setMeta((m) => ({ ...m, ...change })));

  async function validate() {
    if (!view || !edits || !shots) return;
    const v = version.current;
    setValidating(true);
    setError('');
    try {
      const markdown = await fetchTourMarkdown(view.id, reviewRequest(edits, meta));
      const files = await Promise.all(
        selected(shots).map(async (s) => ({ file: await blurImage(await fetchTourShot(view.id, s.id), s.blurs), caption: s.caption })),
      );
      if (!mounted.current) return;
      if (version.current !== v) {
        setError('Des modifications ont été faites pendant la validation : validez de nouveau.');
        return;
      }
      update({ repoContext: markdown, tourReviewed: true });
      onShots(files);
      saved.set(view.id, { edits, meta, shots });
    } catch (err) {
      if (mounted.current) setError((err as Error).message);
    } finally {
      if (mounted.current) setValidating(false);
    }
  }

  if (!view || !edits || !shots) {
    return (
      <section className="panel">
        <h2>Revue de la visite</h2>
        {error ? <Err text={error} /> : <p className="hint" role="status">Chargement de la visite…</p>}
      </section>
    );
  }

  const steps = view.steps ?? [];
  const events = view.tour?.events ?? [];
  const count = selected(shots).length;

  return (
    <section className="panel">
      <h2>Revue de la visite</h2>
      <p className="hint">
        Relisez ce qui sera transmis à la génération : renommez ou retirez des étapes, masquez des valeurs saisies, choisissez et floutez les captures.
      </p>

      <label>
        Titre du document
        <Input value={meta.title} maxLength={200} onChange={(e) => editMeta({ title: e.target.value })} />
      </label>
      <label>
        Contexte
        <Textarea rows={2} value={meta.context} maxLength={2000} onChange={(e) => editMeta({ context: e.target.value })} />
      </label>
      <label>
        Interprétation <small>(rédigée par l’IA, modifiable)</small>
        <Textarea rows={3} value={meta.interpretation} maxLength={4000} onChange={(e) => editMeta({ interpretation: e.target.value })} />
      </label>
      <p className="hint">Vérifiez aussi les libellés et l’interprétation : ils peuvent reprendre des valeurs saisies.</p>

      <h3>Étapes observées</h3>
      <ol className="review-steps">
        {steps.map((s, i) => {
          const removed = edits.removedSteps.includes(i);
          return (
            <li key={i} className={removed ? 'removed' : ''}>
              <div className="review-step-head">
                <Input
                  value={edits.labels[i] ?? ''}
                  disabled={removed}
                  maxLength={200}
                  aria-label={`Libellé de l’étape ${i + 1}`}
                  onChange={(e) => editSteps((x) => setLabel(x, i, e.target.value))}
                />
                <button type="button" className="link" onClick={() => editSteps((x) => toggleRemoved(x, i))}>
                  {removed ? 'Rétablir' : 'Retirer'}
                </button>
              </div>
              <small>{s.url}</small>
              {!removed &&
                maskableInputs(s, events).map((m) => (
                  <label key={m.event} className="check">
                    <input type="checkbox" checked={edits.maskedEvents.includes(m.event)} onChange={() => editSteps((x) => toggleMasked(x, m.event))} />
                    Masquer « {m.label} » : {m.value}
                  </label>
                ))}
            </li>
          );
        })}
      </ol>

      <h3>Captures ({count}/{MAX_SHOTS} retenues)</h3>
      <ul className="review-shots">
        {shots.map((s) => (
          <li key={s.id} className={s.checked ? 'on' : ''}>
            <label className="check">
              <input type="checkbox" checked={s.checked} disabled={!s.checked && count >= MAX_SHOTS} onChange={() => editShots((x) => toggleShot(x, s.id))} />
              Capture {s.id}
            </label>
            {s.checked ? (
              <>
                <BlurPicker
                  src={shotUrl(view.id, s.id)}
                  blurs={s.blurs}
                  onAdd={(r) => editShots((x) => addBlur(x, s.id, r))}
                  onRemove={(i) => editShots((x) => removeBlur(x, s.id, i))}
                />
                <small className="hint">Glissez sur l’image pour flouter une zone.</small>
                <Input
                  value={s.caption}
                  maxLength={200}
                  placeholder="Légende (optionnelle)"
                  aria-label={`Légende de la capture ${s.id}`}
                  onChange={(e) => editShots((x) => setCaption(x, s.id, e.target.value))}
                />
              </>
            ) : (
              <img loading="lazy" src={shotUrl(view.id, s.id)} alt="" />
            )}
          </li>
        ))}
      </ul>

      <details>
        <summary>Document transmis à la génération</summary>
        <pre className="review-preview">{preview || 'Aperçu en cours de calcul…'}</pre>
      </details>

      <Button type="button" disabled={validating} onClick={validate}>
        {validating ? 'Validation…' : draft.tourReviewed ? 'Revue validée : revalider' : 'Valider la revue'}
      </Button>
      {draft.tourReviewed && !validating && <p className="hint" role="status">Revue validée : vous pouvez passer à l’étape suivante.</p>}
      <Err text={error} />
    </section>
  );
}