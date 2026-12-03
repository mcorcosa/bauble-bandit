# Penguin Pop Party Facebook texture-fetch hotfix

Date: 2026-11-12
Agent/chat: `01a1bd79-a9b4-7772-b417-ad25f8650550`
Project source root: Rowshift repository root
Status: source and local verification complete

## Outcome and changed files

[src/main.ts](../../src/main.ts) sets Pixi's `preferWorkers: false` before renderer initialization on Facebook. Textures use document-context fetch and retain `createImageBitmap` when supported. The [focused regression](../../tests/facebook-texture-fetch.test.ts) exercises the worker 403, successful document fetch and rejection before decode when document fetch returns 403.

## Decisions and assumptions

The user authorized committing and pushing this scoped hotfix on main. No new project decision was recorded. The diagnostic was based on `d6856374862f6f10adb60f3f2b192994bc2b370b` plus the startup change.

## Verification

- `npm test -- tests/facebook-texture-fetch.test.ts` passed (1 test).
- One `npm run build:facebook -- --outDir <fresh temporary directory>` passed, including TypeScript. Rewarded hint, interstitial and leaderboard identifiers were unset, with no Vite dotenv files present.
- The local diagnostic ZIP `penguin-pop-party-facebook-document-fetch-d685637-2026-11-12.zip` matched SHA-256 `52740914d7f9ae046ed7b5d1288576b6984cfa20237f6cdcc9a7cb7cdf0fe7b5`. All 73 archive files matched the isolated build by path and SHA-256, including `assets/index-DVUNsEEj.js`, with no extra or missing files.
- Reported result from the primary PM, recorded in the workspace handoff `2026-11-12-rowshift-facebook-document-fetch-diagnostic.md`: hosted Version 3, bundle `29603782359310985`, used this ZIP and reached the playable board with textures rendered. Hosted verification was reported by the PM. This work ran local checks only.

## Risks, questions and next action

The underlying Meta access rule behind the worker 403 remains unknown. Hosted evidence covers startup to the playable board. Ads and Friends remain outside that evidence.

## Documentation and delivery

This in-repository handoff records the source and verification. Release ZIPs remain local. The project manager owns workspace reporting and any Meta actions.
