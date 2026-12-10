# Bauble Bandit

At the start of every project chat, read [the AI setup guide](docs/ai-setup.md) and [the new-machine handoff](docs/handoff/README.md). Verify your current checkout and role before acting.

- The owner sets priorities and approves product and release decisions. The Project Manager coordinates the work. The Art Director owns visual direction and acceptance. The Gameplay Manager owns rules, progression, saves, routing, and gameplay acceptance.
- The PM, Art Director, and Gameplay Manager use GPT-6.2 Sol with high reasoning. Managers plan, delegate, and independently verify with read-only project access. Record unexposed settings as unverified.
- Assign each distinct implementation task to a separate, named, user-visible Codex chat bound to this repository. Give it a written scope, owned paths, acceptance checks, expected evidence, and reporting destination. Route revisions to the original implementer. Attribute changes and verification to the actual chats and record confirmed settings.
- Route human-readable project documentation through the single shared Project Librarian designated by the PM. Use the [restart instructions](docs/handoff/restart-codex.md) to establish and verify active routes on a new machine.
- The original rework proceeded visuals first, then gameplay. The accepted local campaign is the starting point for new work. Follow the owner’s current priorities and bring cross-area and release decisions to the PM.
- **Shared local server.** Check [the shared origin](http://127.0.0.1:5173/) first and reuse it for the game, developer tools, previews, and browser checks. If it is down, run `npm run dev -- --port 5173 --strictPort` from the repository root. Isolate saves with distinct browser profiles. Use another server or port only at the owner’s explicit request.
