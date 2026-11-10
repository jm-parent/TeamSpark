// Interface « Classic Magellan » : le design Sparks d'avant la refonte react-bits, gardé tel quel.
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@sparks/ui/sparks.css";
import { App } from "./App";
import "./styles.css";

export function mount(root: HTMLElement) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
