import "@fontsource/orbitron/latin-400.css";
import "@fontsource/orbitron/latin-700.css";
import "@fontsource/rajdhani/latin-500.css";
import "@fontsource/rajdhani/latin-700.css";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { openBackend } from "./backend";
import "./style.css";

const backend = await openBackend();
createRoot(document.getElementById("app")!).render(<App backend={backend} start={await backend.start()} />);
