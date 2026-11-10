import { useEffect, useState, type ReactNode } from 'react';
import { MODELS, type ModelId } from '../models';

export type EtapeChoix = 'upload' | 'style' | 'consigne';

// Choix validés : seuls ces valeurs alimentent le panneau et la génération.
// slug à null = pas de style (la génération se fait sans direction artistique).
export interface Choix {
  image?: File;
  // Image d'une génération rouverte depuis l'historique : servie par l'API, pas de fichier local.
  imageSrc?: string;
  style?: { slug: string | null; name: string; icone?: string };
  prompt?: string;
  model?: ModelId;
}

interface Props {
  choix: Choix;
  onEdit?: (etape: EtapeChoix) => void;
  generation?: { busy: boolean; onGenerate: () => void };
}

export function ChoixPanel({ choix, onEdit, generation }: Props) {
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!choix.image) {
      setImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(choix.image);
    setImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [choix.image]);

  const thumb = imageUrl ?? choix.imageSrc;
  const modelName = choix.model ? MODELS.find((m) => m.id === choix.model)?.name : undefined;
  const consigneValidee = choix.prompt !== undefined;
  const manquants: string[] = [];
  if (!choix.image) manquants.push('une image');
  if (!choix.style) manquants.push('un style');
  if (!consigneValidee || !choix.model) manquants.push('la consigne et le modèle');
  const complet = manquants.length === 0;

  return (
    <aside className="choix-panel" aria-label="Vos choix">
      <h2>Vos choix</h2>
      <ul className="choix-list">
        <Emplacement
          titre="Image"
          rempli={Boolean(thumb)}
          detail={choix.image?.name ?? 'Image source'}
          apercu={thumb && <img src={thumb} alt="" className="choix-thumb" />}
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('upload'))}
        />
        <Emplacement
          titre="Style"
          rempli={Boolean(choix.style)}
          detail={choix.style?.name}
          apercu={
            choix.style?.icone && (
              <span className="choix-thumb choix-glyph" aria-hidden="true">
                {choix.style.icone}
              </span>
            )
          }
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('style'))}
        />
        <Emplacement
          titre="Consigne"
          rempli={consigneValidee}
          detail={choix.prompt?.trim() || 'Aucune consigne'}
          vide="À rédiger"
          onEdit={onEdit && (() => onEdit('consigne'))}
        />
        <Emplacement
          titre="Modèle"
          rempli={Boolean(choix.model)}
          detail={modelName}
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('consigne'))}
        />
      </ul>

      {generation && (
        <div className="choix-footer">
          {!complet && <p className="hint">Il reste à valider : {manquants.join(', ')}.</p>}
          <button
            type="button"
            className="primary generate"
            disabled={!complet || generation.busy}
            onClick={generation.onGenerate}
          >
            {generation.busy ? 'Lancement…' : 'Générer'}
          </button>
        </div>
      )}
    </aside>
  );
}

interface EmplacementProps {
  titre: string;
  rempli: boolean;
  detail?: string;
  apercu?: ReactNode;
  vide: string;
  onEdit?: () => void;
}

// La clé distincte entre vide et rempli remonte l'élément : l'animation d'entrée se joue à chaque validation.
function Emplacement({ titre, rempli, detail, apercu, vide, onEdit }: EmplacementProps) {
  if (!rempli) {
    return (
      <li key="vide" className="choix-slot">
        <strong>{titre}</strong>
        <span className="muted">{vide}</span>
      </li>
    );
  }

  const contenu = (
    <>
      {apercu}
      <span className="choix-texte">
        <strong>{titre}</strong>
        {detail && <span className="choix-detail">{detail}</span>}
      </span>
    </>
  );

  return (
    <li key="rempli" className="choix-card">
      {onEdit ? (
        <button type="button" onClick={onEdit} title={`Modifier : ${titre}`}>
          {contenu}
        </button>
      ) : (
        <div>{contenu}</div>
      )}
    </li>
  );
}

