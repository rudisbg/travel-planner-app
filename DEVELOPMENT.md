# Working on the code

Electron, React and TypeScript, with SQLite through Node's own `node:sqlite`. Needs Node 22.16 or newer.

| Command | What it does |
| --- | --- |
| `npm ci` | Installs what the project needs |
| `npm run dev` | Opens the app and reloads it as the code changes. It uses separate trip data |
| `npm run typecheck`, `npm test` | Checks the code |
| `npm run test:app` | Builds the app and clicks through it |
| `node tests/app/update.mjs` | Checks that an installed copy updates itself. The build runs it on Windows |
| `npm run installer` | Makes the Windows installer in `dist/`. Run it on Windows |

- `src/shared`: dates, costs, comparing stays, transport, the one-sentence reader and the calendar file. No Electron in here.
- `src/main`: storage, backup, the AI folder, finding places and exchange rates. All saved data passes the checks in `src/shared/validate.ts`.
- `src/renderer`: the screens. The map is in `src/renderer/src/map`, with its colours in `style.ts`, and the Transport tab in `src/renderer/src/transport`. Colours, lettering and button shapes are in `src/renderer/src/theme.css`, one block for each look and colour. Classic is laid out in `app.css`; the Map look adds `map-look.css` and the screens in `src/renderer/src/maplook`.

The app uses these services, all free and without an account:

| Service | For |
| --- | --- |
| [OpenFreeMap](https://openfreemap.org) | The map. Roads, railways and ferries in its tiles are also what `src/main/tracks.ts` follows to draw how a trip goes |
| [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles/) | Height lines |
| [Photon](https://photon.komoot.io) | Finding a place by name. Cities over 30,000 people are in `src/main/cities.txt`, so they need no internet |
| Google Maps | Only opened when somebody pastes a short link, to see which place it is about |
| [Frankfurter](https://frankfurter.dev) | Exchange rates of central banks, twice a day |

The icon is `build/icon.ico`, with a simpler drawing for the small sizes. `build/icon.png` is the large one on its own.

Trips are saved in `%APPDATA%\Travel planner\data`. They are never part of this repository. When an update changes how
trips are saved, it first puts a copy in the `before-update` folder there. The last three copies are kept, and what was removed
in the app is deleted for good after 30 days.

## Publishing a version

1. Raise `version` in `package.json`.
2. Say what changed in one sentence at the top of `CHANGELOG.md`. A test fails without it. The app shows it after the
   update, and the release page shows it too. The build also puts what the file says about older versions on their pages.
3. Merge to `main`. The build makes the release, and installed copies find it within a few hours, or at once with
   **Check for a new version** in Settings.
