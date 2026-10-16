import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@sparks/ui/sparks.css';
import './styles.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
