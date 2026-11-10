// Deux interfaces coexistent : « Classic Magellan » (design Sparks d'avant la refonte) et « React Bits ».
// Une seule est chargée par page, pour que leurs feuilles de style ne se mélangent pas : changer de mode recharge.
export type UiMode = "classic" | "bits";

const UI_KEY = "wake.ui";

export const UI_LABEL: Record<UiMode, string> = {
  classic: "Classic Magellan",
  bits: "React Bits",
};

export const uiMode = (): UiMode =>
  localStorage.getItem(UI_KEY) === "classic" ? "classic" : "bits";

export const otherMode = (mode: UiMode): UiMode =>
  mode === "classic" ? "bits" : "classic";

export function switchUi(mode: UiMode) {
  localStorage.setItem(UI_KEY, mode);
  window.location.reload();
}
