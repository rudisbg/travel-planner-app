# Travel planner

A Windows app for planning trips. It keeps each trip's bookings, stays, plans and
costs in one place, on your own computer.

## Install it

1. Get the newest `Travel-planner-setup` file from [Releases](https://github.com/rudisbg/travel-planner-app/releases).
2. Double-click it. The app installs and opens by itself.
3. Windows may say "Windows protected your PC", because the app is not signed with a paid certificate.
   Choose **More info**, then **Run anyway**.

After that the app updates itself. It downloads new versions in the background and offers a restart. Your trips stay.

## What it does

- **Trips.** Several at once, each in its own tab. Finished trips move to "Past trips".
- **Overview.** Every day of the trip, nights that still need a stay, and what it costs so far.
- **Calendar.** Add things in one sentence, such as `concert nov 22 20:00`,
  `hotel in Bergen 12-15 june €480 for 8` or `flight from Riga to Oslo jun 12 10:40 €95 each booked`.
- **Group costs.** Enter a total and the number of people. The app works out the price per person and per night.
- **Google Calendar.** Exports a trip as a calendar file that Google Calendar can import.
- **AI chats.** Under Settings, turn on a folder that an AI chat can read and add to. Additions can be undone,
  and changes wait for your approval.
- **Backup.** Under Settings, copies everything to a folder you choose, and brings it back.

Your trips are saved in `%APPDATA%\Travel planner\data`. They are never part of this repository.

## For whoever works on the code

Electron, React and TypeScript, with SQLite through Node's own `node:sqlite`. Needs Node 22.13 or newer.

| Command | What it does |
| --- | --- |
| `npm ci` | Installs what the project needs |
| `npm run dev` | Opens the app and reloads it as the code changes. It uses separate trip data |
| `npm run typecheck`, `npm test` | Checks the code |
| `npm run test:app` | Builds the app and clicks through it |
| `node tests/app/update.mjs` | Checks that an installed copy updates itself. The build runs it on Windows |
| `npm run installer` | Makes the Windows installer in `dist/`. Run it on Windows |

- `src/shared`: dates, costs, the one-sentence reader and the calendar file. No Electron in here.
- `src/main`: storage, backup and the AI folder. All saved data passes the checks in `src/shared/validate.ts`.
- `src/renderer`: the screens. Colours, lettering and button shapes are in `src/renderer/src/theme.css`.

To publish a version, raise `version` in `package.json` on `main`. The build then makes a release with the installer,
and installed copies find it within a few hours, or at once with **Check for a new version** in Settings.

The photographers of the cover photos, their licences and the licence of the National Park typeface are in
[licenses/THIRD-PARTY.md](licenses/THIRD-PARTY.md).
