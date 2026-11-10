import { uiMode } from "./uiMode";

const entry =
  uiMode() === "classic" ? import("./classic/mount") : import("./mount");
entry.then(({ mount }) => mount(document.getElementById("root")!));
