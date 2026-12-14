# X-Mas Bandit AI setup

## Workspace and authority

Use the owner’s local checkout and its existing **Bauble Bandit** Codex project binding. Confirm its Git remote, branch or commit, and Codex sidebar project before dispatching. See the [new-machine handoff](handoff/README.md) for the source history and [restart instructions](handoff/restart-codex.md) for the active roster. Old checkout locations, workspace bindings, and Codex chat IDs are migration provenance.

- **Owner** sets product priorities and constraints, resolves escalations, and authorizes release actions.
- **Project Manager (PM)** sequences assignments, manages dependencies, independently verifies cross-area changes, and reports acceptance and open decisions to the owner.
- **Art Director** plans visual work, assigns it to a named implementer, and independently checks readability, interaction presentation, and asset provenance.
- **Sound Manager** proposes ambience and effects for owner approval.
- **Gameplay Manager** plans and delegates mechanics, progression, persistence, HUD behavior, and routing. Independently replays and checks the resulting game. Coordinate shared HUD and device acceptance with Art.
- **Implementer** makes code, test, asset, or configuration changes within the assigned paths and supplies verification for review.
- **Project Librarian** maintains human-readable project documentation, verifies it against source and decisions, and reports the changed paths and evidence.

The **Art Director and Sound Manager** default to **GPT-6.1 Sol with high reasoning**. The **PM and Gameplay Manager** default to **GPT-6.2 Sol with high reasoning**. Specify the role default on creation when supported and honor the owner’s overrides. Managers keep project access read-only. They can inspect files, run existing checks, and playtest for independent acceptance. Use GPT-6.2 Sol for implementation and select the reasoning effort for the assignment. Record the actual chat name, ID, model and reasoning when exposed. Mark unexposed settings unverified and distinguish creation requests from confirmed settings.

## Assignment and acceptance

1. The PM sends implementation requests to the relevant area manager. The area manager defines each distinct assignment before opening a chat. Combine related changes that one implementation owner can deliver and one shared acceptance check can verify. Use one brief, one named, user-visible worker chat, and one independent manager review for that assignment. Split changes that need different owners or checks or should ship independently. Verify project binding, direct access, and messaging. Escalate an unavailable route to the PM.
2. Before edits, record the goal, baseline commit, workspace or branch, owned paths, constraints, acceptance checks, evidence format, one assigning manager to report to, the authorized reporting route, and one expected check-in time. Resolve overlapping ownership before parallel work.
3. The owner authorizes workers to report completion to the assigning manager. Keep the report compact. State what changed, where to inspect it, the check run and its result, and a direct evidence reference such as a diff, capture, or replay. State any unresolved assumptions or issues. Report a blocker immediately through the same route. If direct delivery is unavailable, leave the report in the assigned chat.
4. The manager checks once if the agreed time passes in silence and agrees a new check-in if work continues. On delivery, start independent verification at the referenced artifact. Open worker history only to answer a specific question the report and evidence leave unanswered. Report the verified outcome and attribution to the PM and owner. Route corrections to the original implementer in its existing chat.
5. The PM designates one shared Librarian, verifies its project binding and direct messaging, and records the route in the active roster. Reuse it for documentation, decision records, and acceptance summaries. Supply the decision owner, evidence, scope, and owned paths. Escalate an unavailable Librarian route to the PM.

This workflow adapts the Penguins Rework coordination guides. Those guides drew on Getaway Total Accident’s `AGENTS.md` and `docs/ai-setup.md` at commit `8705deda3dafa5b123c99abce09055bdd9438af6`.
