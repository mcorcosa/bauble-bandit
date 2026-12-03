# Bauble Bandit AI setup

## Workspace and authority

Use the owner’s local Bauble Bandit checkout. Confirm its Git remote, branch or commit, and Codex sidebar project before dispatching. See the [new-machine handoff](handoff/README.md) for the source history and [restart instructions](handoff/restart-codex.md) for the active roster. Old checkout locations, workspace bindings, and Codex chat IDs are migration provenance.

- **Owner** sets product priorities and constraints, resolves escalations, and authorizes release actions.
- **Project Manager (PM)** sequences assignments, manages dependencies, independently verifies cross-area changes, and reports acceptance and open decisions to the owner.
- **Art Director** plans visual work, assigns it to a named implementer, and independently checks readability, interaction presentation, and asset provenance.
- **Gameplay Manager** plans and delegates mechanics, progression, persistence, HUD behavior, and routing. Independently replays and checks the resulting game. Coordinate shared HUD and device acceptance with Art.
- **Implementer** makes code, test, asset, or configuration changes within the assigned paths and supplies verification for review.
- **Project Librarian** maintains human-readable project documentation, verifies it against source and decisions, and reports the changed paths and evidence.

Managers use **GPT-6.2 Sol with high reasoning** and keep project access read-only. They can inspect files, run existing checks, and playtest for independent acceptance. Use GPT-6.2 Sol for implementation and select the reasoning effort for the assignment. Record the actual chat name, ID, model and reasoning when exposed. Mark unexposed settings unverified. A requested setting and a verified setting are distinct records.

## Assignment and acceptance

1. The PM sends implementation requests to the relevant area manager. That manager opens a named, user-visible implementation chat for each distinct assignment. Verify project binding, direct access, and messaging. Escalate an unavailable route to the PM.
2. Before edits, record the goal, baseline commit, workspace or branch, owned paths, constraints, acceptance checks, evidence format, and reporting destination. Resolve overlapping ownership before parallel work.
3. The implementer reports changed paths, checks and results, evidence, and blockers. The manager runs independent checks and reports the outcome and attribution to the PM and owner. Route corrections to the original implementer in its existing chat.
4. The PM designates one shared Librarian, verifies its project binding and direct messaging, and records the route in the active roster. Reuse it for documentation, decision records, and acceptance summaries. Supply the decision owner, evidence, scope, and owned paths. Escalate an unavailable Librarian route to the PM.

This workflow adapts the Penguins Rework coordination guides. Those guides drew on Getaway Total Accident’s `AGENTS.md` and `docs/ai-setup.md` at commit `8705deda3dafa5b123c99abce09055bdd9438af6`.
