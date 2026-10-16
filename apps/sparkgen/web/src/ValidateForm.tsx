import { useState, type FormEvent } from 'react';
import type { Options } from './api.ts';

type Props = {
  options: Options;
  disabled: boolean;
  onValidate: (options: Options) => void;
};

export function ValidateForm({ options, disabled, onValidate }: Props) {
  const [ton, setTon] = useState(options.ton);
  const [langue, setLangue] = useState(options.langue);
  const [logo, setLogo] = useState(options.logo);
  const [imageUsage, setImageUsage] = useState(options.imageUsage);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    onValidate({ ton: ton.trim(), langue: langue.trim(), logo: logo.trim(), imageUsage });
  };

  return (
    <form className="panel validate" onSubmit={submit}>
      <h2>Valider le storyboard</h2>
      <div className="grid">
        <label>
          Ton
          <input type="text" value={ton} disabled={disabled} onChange={(e) => setTon(e.target.value)} />
        </label>
        <label>
          Langue
          <input type="text" value={langue} disabled={disabled} onChange={(e) => setLangue(e.target.value)} />
        </label>
        <label>
          Logo
          <input type="text" value={logo} disabled={disabled} onChange={(e) => setLogo(e.target.value)} />
        </label>
        <label>
          Part des images (%) : {imageUsage}
          <input
            type="range"
            min={0}
            max={100}
            step={1}
            value={imageUsage}
            disabled={disabled}
            onChange={(e) => setImageUsage(Number(e.target.value))}
          />
        </label>
      </div>
      <button type="submit" disabled={disabled}>
        Valider
      </button>
    </form>
  );
}
