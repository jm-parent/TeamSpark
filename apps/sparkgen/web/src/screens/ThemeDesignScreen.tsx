import { validateTheme, type Theme } from '../api.ts';
import { ThemeForm } from '../components/ThemeForm.tsx';

// Écran entre le script validé et la timeline : aucune maquette n'est générée tant que le design n'est pas validé.
export function ThemeDesignScreen({ jobId, theme, onValidated }: { jobId: string; theme: Theme; onValidated: () => void }) {
  return (
    <section className="panel theme-design">
      <h2>Définir le design</h2>
      <p className="muted">
        Ce thème guide la génération de toutes les maquettes. Importez des captures, un PDF ou un PPTX pour en extraire les couleurs
        et le style, puis validez pour passer à la timeline.
      </p>
      <ThemeForm
        jobId={jobId}
        theme={theme}
        submitLabel="Valider le design"
        onSubmitted={async () => {
          await validateTheme(jobId);
          onValidated();
        }}
      />
    </section>
  );
}
