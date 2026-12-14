# X-Mas Bandit

Slide rows and columns around a 6×6 board to collect baubles before your moves run out. Earn coins on first clears and spend them on boosters. Cat Wardrobe is temporarily paused during CrazyGames preparation.

## Run locally

Use the [shared local game](http://127.0.0.1:5173/). If the server is down, use Node.js 24.11.1 and npm 11.6.2 and run these commands from the repository root.

```sh
npm ci
npm run dev -- --port 5173 --strictPort
```

A fresh browser profile starts at Level 1 of the 200-level local campaign. Progress is saved in that browser at that origin.

Start with the [new-machine handoff](docs/handoff/README.md) for setup, production builds, winning replays, known test failures, and how to restart the Codex team.
