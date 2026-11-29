# Vietnam Community League - Tournament Overlay
A rework of [vcl-tournament-overlay-tosu](https://github.com/vncommunityleague/vcl-tournament-overlay-tosu), using [Z-Engine](https://www.npmjs.com/package/@fukutotojido/z-engine) as the `tosu` WebSocket value-change listener, built for **tosu** + **OBS Browser Source (OBS 31+ / CEF 127+)**.

## Setup
- Install [tosu](https://github.com/tosuapp/tosu/releases/latest)
- Download the latest release (or build `dist/`) and extract it into `tosu`'s `static/` folder:
```
static/
└── vcl-overlay/
    ├── assets/
    ├── check.svg
    ├── countdown.html
    ├── data.json
    ├── ending.html
    ├── index.html
    ├── teams.json
    ├── theme.css
    ├── vcl.svg
    └── winner.html
```
- Update `data.json` (generated via `bun run fetch-pool`) and `teams.json` (`public/teams.json` / `src/data/teams.json` for team rosters).

## OBS Browser Source Usage
### Main Match / Mappool Scene (`index.html`)
- **URL**: `http://127.0.0.1:24050/vcl-overlay/` *(include trailing `/`)*
- **Width**: `1920`
- **Height**: `1368`
- **OBS Stream Crop**: Crop **`288` px from the bottom** on your stream output transform so only the top `1920x1080` overlay renders on stream, while **Right-click → Interact** in OBS gives you access to the `#debug` control panel at `y = 1080..1368`.
- **Mappool & Match Controls (in OBS Interact)**:
  - **Toggle Mappool**: Show/hide the mappool overlay (also cancels any pending `!mp map` 10s auto-switch timer).
  - **Left Click** a beatmap card: Pick the map for the next turn side (`First Pick` or alternating balance).
  - **Shift + Click** or **Ctrl + Click** a beatmap card: Clear pick (or clear switch-managed ban/swap slot).
  - **Undo Pick / `Ctrl + Z`**: Undo the last pick action.
  - **First Pick (`Team Left` / `Team Right`)**, **Auto Pick**, **Auto Switch** (auto-switches on `ipcState`, `!mp start`, `!mp abort`, and 10s after `!mp map <id>`), **Format Mode** (`Auto`, `Force 1v1`, `Force 2v2`), and **Map Switch** dropdowns (Main ban -> EX swap).

### Secondary Scenes
- **Countdown**: `http://127.0.0.1:24050/vcl-overlay/countdown.html?m=6&s=0&bg=1` (supports `?m`/`?minutes`, `?s`/`?seconds`, `?bg=1`)
- **Ending**: `http://127.0.0.1:24050/vcl-overlay/ending.html?bg=1`
- **Winner**: `http://127.0.0.1:24050/vcl-overlay/winner.html?bg=1`

## Customization
- **Overlay Background**: Replace `assets/background.png` (note: if `assets/bg.webm` exists, the looping `<video>` covers `background.png`; remove `bg.webm` to use `background.png` only).
- **Colors & Borders**: Edit `:root` variables (`--color-custom-*`, `--spacing-custom-border`) in `theme.css` (served at `dist/theme.css`) and refresh the OBS Browser Source.

## Development & Scripts
```sh
bun install
bun dev          # Local Vite dev server (http://localhost:5173)
bun run build    # Build production bundle into dist/
bun test         # Run unit tests (bun:test)
bun run lint     # Run Biome linter across src, tests, and scripts
bun run typecheck
bun run fetch-pool
```
