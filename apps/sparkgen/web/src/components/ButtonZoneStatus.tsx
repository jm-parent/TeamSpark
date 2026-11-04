import { Button } from '@sparks/ui/Button';
import type { Choix } from '../api.ts';

// Indique si les boutons d'une scène interactive pourront être détectés sur la maquette.
export function ButtonZoneStatus({
  choix,
  hasPreview,
  canDetect,
  detecting,
  onDetect,
}: {
  choix: Choix[];
  hasPreview: boolean;
  canDetect: boolean;
  detecting: boolean;
  onDetect: () => void;
}) {
  const sansZone = choix.filter((c) => !c.zone).map((c) => c.libelle);
  const detectable = choix.length > 0 && sansZone.length === 0;

  return (
    <section className="zone-status" aria-live="polite">
      {!hasPreview ? (
        <p className="muted small m-0">Boutons : générez la maquette pour vérifier leur détection.</p>
      ) : detectable ? (
        <p className="zone-status-ok m-0">Boutons détectables : les {choix.length} boutons sont placés sur la maquette.</p>
      ) : (
        <div className="zone-status-warn flex flex-col gap-1">
          <p className="m-0">Boutons non détectés : {sansZone.join(', ')}.</p>
          <p className="muted small m-0">Placez-les en mode édition.</p>
        </div>
      )}
      {hasPreview && (
        <Button appearance="secondary" disabled={!canDetect} onClick={onDetect}>
          {detecting ? 'Détection…' : 'Détecter à nouveau'}
        </Button>
      )}
    </section>
  );
}
