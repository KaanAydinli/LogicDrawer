# LogicDrawer

![A 4-bit up counter in the LogicDrawer editor](public/images/LogicDrawerImg.png)

Design and simulate digital logic circuits in the browser. Try it at [logicdrawer.app](https://logicdrawer.app/).

## Features

- Drag-and-drop canvas with live simulation and multi-bit wires
- Gates, multiplexers, adders, subtractors, decoders, D latches and flip-flops, clocks, switches, buttons and displays
- Truth tables and Karnaugh maps generated from the circuit
- Verilog import, JSON save and load, PNG screenshots
- AI assistant (Claude) that builds and explains circuits from a description
- Detection of hand-drawn circuits from a photo (YOLO)
- Accounts for saving and sharing circuits

## Run locally

Needs Node.js 20+ and MongoDB. Hand-drawn circuit detection also needs Python 3.

```bash
git clone https://github.com/KaanAydinli/LogicDrawer.git
cd LogicDrawer
npm install
(cd server && npm install)
cp .env.example server/.env   # set MONGODB_URI, ANTHROPIC_API_KEY, JWT_SECRET
npm run dev:all               # frontend on :4000, backend on :3000
```

For detection, set up the Python environment once:

```bash
cd server
python3 -m venv venv
venv/bin/pip install -r requirements.txt
```

The AI assistant uses Claude Haiku 5.5 by default; set `CLAUDE_MODEL` in `server/.env` to use another model.

## Project layout

| Path         | Contents                                              |
| ------------ | ----------------------------------------------------- |
| `src/`       | Editor: canvas, components, simulation, AI agent loop |
| `server/`    | Express API, MongoDB models, Claude routes, detection |
| `index.html` | Landing page (`compare/` and `stats/` share its CSS)  |
| `logic/`     | Editor page                                           |
| `tests/`     | Vitest tests                                          |

## License

Apache License 2.0. See [LICENSE](LICENSE).
