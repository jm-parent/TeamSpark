import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { installBase } from './base';
import './styles.css';

installBase();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
