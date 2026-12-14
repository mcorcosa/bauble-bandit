# X-Mas Bandit new-machine handoff

The local standalone campaign has 200 fixed boards. Human difficulty and physical-device testing remain open. [Local replay and save verification](verification.md#11-december-2026-local-verification-through-level-200) · [Project history and decisions](status.md)

On **3 December 2026**, the PM accepted the standalone Levels 1–5 campaign and Cat Wardrobe for local play. The **7 December 2026** standalone publication had 100 fixed boards under the Bauble Bandit title. [Play the 100-level release on GitHub Pages](https://mcorcosa.github.io/bauble-bandit/) · [Published 100-level verification](verification.md#7-december-2026-verification-through-level-100)

Read the [8 December 2026 project report](2026-12-08-project-report.md) for the published campaign history and the changes being prepared.

1. Clone the [Bauble Bandit repository](https://github.com/mcorcosa/bauble-bandit). Record the actual branch and commit with `git rev-parse --abbrev-ref HEAD` and `git rev-parse HEAD`. [Run, build, and reproduce the winning replays](verification.md).
2. Read the [project history and decisions](status.md), [Gameplay Manager report](gameplay.md), and [Art Director report and artwork lineage](art.md). Use the [evidence index](evidence/README.md) to identify the captures and their scope.
3. Open the clone as the Codex project and [rebuild the active roster](restart-codex.md). The historical chat IDs help trace decisions when history is available. The guides and evidence are sufficient to resume without it.

## What moves with the repository

The package carries the playable source, lockfile, required assets, tests, and curated references and verification. Reinstall dependencies and start a new local server. The game stores campaign state in the browser’s IndexedDB for the current origin and profile. A new hostname, port, protocol, browser profile, or machine starts with separate storage. Use a fresh profile for verification. Keep a consistent origin and profile when continuing play on the same machine.

The old browser profiles and their saves, servers and processes, temporary bundles, caches, personal account sign-ins, and platform credentials require their own owner-managed setup. Hosted platform access and release permissions must be restored independently. Historical references to a LAN preview are evidence from the original host. On the new machine, use the URL Vite prints or deliberately configure a new LAN listener for phone tests.

The predecessor is [Penguin Pop Party / Project Rowshift](https://github.com/mcorcosa/penguins). Keep its publication and platform history as provenance. The standalone repository root is the current playable entry.
