import { createRoot } from 'react-dom/client';
import { StrictMode } from 'react';
import '@sparks/ui/sparks.css';
import { RouterProvider } from 'react-router';
import { router } from './routes.tsx';
import { NotifyProvider } from './notify.tsx';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NotifyProvider>
      <RouterProvider router={router} />
    </NotifyProvider>
  </StrictMode>,
);
