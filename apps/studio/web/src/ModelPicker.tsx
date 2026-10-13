import { useEffect, useState } from 'react';

export type ModelOption = { id: string; name: string; level: number; eurPerMillion: number; minDuration: number };
export type ModelsInfo = {
  models: ModelOption[];
  default: string;
  estimate: { tokensPer20s: number; logoFactor: number; analysisTokens: number; spread: number };
  engine?: 'copilot' | 'foundry';
};

const eur = (n: number, digits = 2) => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

export function useModels() {
  const [info, setInfo] = useState<ModelsInfo>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    fetch('/api/models')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setInfo)
      .catch(() => setFailed(true));
  }, []);
  return { info, failed };
}

type Params = { duration: number; logoAi?: boolean; analysis?: boolean };

export const modelId = (info: ModelsInfo | undefined, model: string) => (info?.models.some((m) => m.id === model) ? model : info?.default ?? '');
export const minDurationFor = (info: ModelsInfo | undefined, model: string) => info?.models.find((m) => m.id === modelId(info, model))?.minDuration ?? 20;

// Même formule que server/pricing.mjs (estimateEur), alimentée par les constantes du serveur.
export function estimate(info: ModelsInfo | undefined, model: string, { duration, logoAi, analysis }: Params) {
  const price = info?.models.find((m) => m.id === modelId(info, model))?.eurPerMillion;
  if (!info || price === undefined) return undefined;
  const e = info.estimate;
  const tokens = e.tokensPer20s * (duration / 20) * (logoAi ? e.logoFactor : 1) + (analysis ? e.analysisTokens : 0);
  const cost = (tokens / 1_000_000) * price;
  return { tokens, low: cost * (1 - e.spread), high: cost * (1 + e.spread) };
}

const COST_LABELS = ['Faible', 'Moyen', 'Élevé'];

export function ModelPicker({ info, failed, value, onChange }: { info?: ModelsInfo; failed: boolean; value: string; onChange: (v: string) => void }) {
  if (failed) return <p className="note">Liste des modèles indisponible : le modèle par défaut du serveur sera utilisé.</p>;
  if (!info) return <p className="note">Chargement des modèles…</p>;
  if (info.engine === 'foundry') return <p className="note">Modèle de l'équipe (Foundry) actif : réglage dans « Paramètres ».</p>;
  return (
    <fieldset className="model-picker">
      <legend>Coût de la génération</legend>
      <div className="choices" role="radiogroup" aria-label="Coût de la génération" data-sparky="model">
        {info.models.map((m) => (
          <label key={m.id} className="choice">
            <input type="radio" name="model" value={m.id} checked={modelId(info, value) === m.id} onChange={() => onChange(m.id)} />
            <span className="price" aria-hidden="true">{'💲'.repeat(m.level)}</span>
            {COST_LABELS[m.level - 1] ?? m.name}
          </label>
        ))}
      </div>
      {minDurationFor(info, value) > 20 && <small>Ce choix impose une vidéo d'au moins {minDurationFor(info, value)} s.</small>}
    </fieldset>
  );
}

export function CostEstimate({ info, model, label, ...params }: Params & { info?: ModelsInfo; model: string; label?: string }) {
  const est = estimate(info, model, params);
  if (!info) return null;
  if (!est) return <p className="note">Choisissez un modèle tarifé pour obtenir une estimation du coût.</p>;
  const mTokens = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(est.tokens / 1_000_000);
  return (
    <p className="note cost" role="status">
      {label ?? 'Coût estimé'} : environ {mTokens} M tokens, soit <strong>{eur(est.low, 1)} à {eur(est.high, 1)}</strong>{' '}
      <span>(indicatif, ± {Math.round(info.estimate.spread * 100)} %)</span>
    </p>
  );
}
