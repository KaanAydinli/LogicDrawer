/**
 * Live 4-bit counter in the landing page hero: the real simulator in embedded mode, loaded with
 * the sample counter circuit. Visitors can drag the parts and flip the input bits.
 */
import { CircuitBoard } from "../models/CircuitBoard";
import { setupCanvasPolyfills } from "../utils/canvasPolyfills";
import { whenCanvasFontsReady } from "../ui/canvasText";

async function mountDemo(canvas: HTMLCanvasElement): Promise<void> {
  setupCanvasPolyfills();
  const board = new CircuitBoard(canvas, null, { embedded: true });

  const response = await fetch("/Counter.json");
  if (!response.ok) throw new Error(`Counter.json: HTTP ${response.status}`);
  board.importCircuit(await response.text());
  board.fitToContent();

  // Re-frame when the layout changes; the board resizes its canvas on window resize first.
  window.addEventListener("resize", () => board.fitToContent());
  whenCanvasFontsReady().then(() => board.draw());

  canvas.closest(".demo")?.classList.add("ready");
}

const canvas = document.getElementById("demo-canvas");
if (canvas instanceof HTMLCanvasElement) {
  mountDemo(canvas).catch(error => {
    console.error("Landing demo failed to load:", error);
    canvas.closest(".demo")?.classList.add("failed");
  });
}
