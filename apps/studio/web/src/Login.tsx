import LoginScreen from '@sparks/ui/LoginScreen';
import { loginUrl } from './base';
import ThemeSwitcher from './Theme';

const FEATURES = ['Fiche project.md', 'Logo et vidéo', 'Connexion sécurisée'];

export default function Login() {
  return (
    <LoginScreen
      app="Studio"
      appHref="#/"
      right={<ThemeSwitcher />}
      title={<>Présentez votre initiative sur <em>TeamSpark</em></>}
      text={<>Décrivez votre projet : Studio génère la fiche <code>project.md</code>, le logo et la vidéo, prêts à rejoindre l'écran d'équipe. La génération utilise votre accès GitHub Copilot.</>}
      loginHref={loginUrl()}
      features={FEATURES}
    />
  );
}
