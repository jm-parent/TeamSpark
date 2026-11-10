import { useEffect, useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { AiMagicIcon, PaintBrush01Icon, PencilEdit02Icon, PlayIcon, QuoteDownIcon } from '@hugeicons/core-free-icons';
import { MODELS, type ModelId } from './models';
import StarBorder from './bits/StarBorder';
import Magnet from './bits/Magnet';

export type EtapeChoix = 'upload' | 'style' | 'consigne';

// Choix validés : seules ces valeurs alimentent le panneau et la génération.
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
  const pret = complet && !generation?.busy;

  return (
    <aside className="choix" aria-label="Vos choix">
      <h2>Vos choix</h2>
      <ul className="choix-list">
        <Emplacement
          titre="Image"
          rempli={Boolean(thumb)}
          detail={choix.image?.name ?? 'Image source'}
          apercu={thumb && <img src={thumb} alt="" className="slot-thumb" />}
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('upload'))}
        />
        <Emplacement
          titre="Style"
          rempli={Boolean(choix.style)}
          detail={choix.style?.name}
          apercu={
            <span className="slot-thumb" aria-hidden="true">
              {choix.style?.icone ?? <HugeiconsIcon icon={PaintBrush01Icon} size={20} />}
            </span>
          }
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('style'))}
        />
        <Emplacement
          titre="Consigne"
          rempli={consigneValidee}
          detail={choix.prompt?.trim() || 'Aucune consigne'}
          apercu={<span className="slot-thumb" aria-hidden="true"><HugeiconsIcon icon={QuoteDownIcon} size={20} /></span>}
          vide="À rédiger"
          onEdit={onEdit && (() => onEdit('consigne'))}
        />
        <Emplacement
          titre="Modèle"
          rempli={Boolean(choix.model)}
          detail={modelName}
          apercu={<span className="slot-thumb" aria-hidden="true"><HugeiconsIcon icon={AiMagicIcon} size={20} /></span>}
          vide="À choisir"
          onEdit={onEdit && (() => onEdit('consigne'))}
        />
      </ul>

      {generation && (
        <div className="choix-foot">
          {!complet && <p>Il reste à valider : {manquants.join(', ')}.</p>}
          <Magnet disabled={!pret} padding={40} magnetStrength={4} wrapperClassName="generate">
            <StarBorder
              as="button"
              className="generate p-0!"
              color="#ffb547"
              backgroundColor={pret ? '#ffb547' : '#2a221c'}
              textColor={pret ? '#1c1206' : 'rgba(239,231,218,0.5)'}
              borderColor="rgba(255,181,71,0.35)"
              radius={14}
              thickness={1.5}
              stars={2}
              sparkle={pret}
              hover="brighten"
              disabled={!pret}
              onClick={generation.onGenerate}
            >
              <span className="generate-inner">
                <HugeiconsIcon icon={PlayIcon} strokeWidth={2.2} />
                {generation.busy ? 'Lancement…' : 'Générer'}
              </span>
            </StarBorder>
          </Magnet>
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
      <li key="vide" className="slot slot-empty">
        <span className="slot-thumb" aria-hidden="true" />
        <span className="slot-text">
          <strong>{titre}</strong>
          <span>{vide}</span>
        </span>
      </li>
    );
  }

  const contenu = (
    <>
      {apercu}
      <span className="slot-text">
        <strong>{titre}</strong>
        {detail && <span>{detail}</span>}
      </span>
    </>
  );

  return (
    <li key="rempli">
      {onEdit ? (
        <button type="button" className="slot slot-full" onClick={onEdit} aria-label={`Modifier : ${titre} (${detail ?? ''})`}>
          {contenu}
          <HugeiconsIcon icon={PencilEdit02Icon} className="slot-edit" aria-hidden="true" />
        </button>
      ) : (
        <div className="slot slot-full">{contenu}</div>
      )}
    </li>
  );
}
