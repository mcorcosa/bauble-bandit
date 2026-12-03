# Facebook SDK 8 ad surface — implementation reference inspection

Inspected10November2026 by Interstitial Ads Manager, chat01a1c6ad-9698-7963-86af-dcf055ddac10. This is read-only inspection of Meta's public JavaScript distribution, not hosted execution or a policy-compliance certification.

## Primary source and identity

- Exact source: [Meta's fbinstant8.0 JavaScript](https://connect.facebook.net/en_US/fbinstant.8.0.js), matching the project's current injected SDK URL.
- Downloaded public response:577,703 bytes; SHA256 `2DD7D519EF1134C6A50C5301249AF82AC35C1BC7AB2C7F98C4EF682D3E2170B8`.
- Ephemeral local copy used for inspection: `local-inputs/temporary-reference/penguin-pop-party-fbinstant8-reference.js`. It was not executed, modified or added to the repository. Re-download the URL for future verification; the hash identifies this inspection, not an immutable version guarantee.
- The SDK reference returned429 through browser research; ads-monetization and linked implementation pages were inaccessible. A direct HTTPS download of the public script succeeded. No login, dashboard access, credentials or player data were used.

## Observed JavaScript contract

The distribution contains the `fbinstant/releases/8.0/ads.8.0` module. Its public ad methods include `getInterstitialAdAsync(placementID)` and `getRewardedVideoAsync(placementID)`, producing ad instances with `loadAsync()` and `showAsync()`. The interstitial method obtains a host instance using the `getinterstitialadasync` message and the INTERSTITIAL type.

For SDK8, `showAsync()` validates PLAYING state, applies the SDK's own ad limiter, invokes the host `showadasync` operation, propagates rejection, and marks the relevant ad type shown on successful resolution. This inspection establishes the JavaScript success/failure operation shape. It does not establish the host's real display timing or a full-video-watched event.

No public `getRewardedInterstitialAsync` property occurs in this downloaded distribution. Internal supported-message restriction lists mention a similarly named host message, which is not evidence that a callable SDK8 public method exists. Do not infer JavaScript support from the separate Meta Unity plugin API.

## Application interpretation and limits

- Keep ordinary interstitial success distinct from rewarded-video completion. An ordinary resolved `showAsync()` may be named SDK-success/shown-return; do not label it verified full-video completion.
- User-authorized five-move re-entry assistance follows an SDK-successful interstitial operation; every failed/cancelled/unavailable/no-fill/unverified operation grants no new benefit. The implementation must not manufacture success on rejection or award a reward for a merely attempted request. Existing rewarded Hint/Continue use their own successful rewarded outcome.
- Distinguish exposure protection from benefit eligibility. A displayed/interrupted or ambiguous attempted show can conservatively suppress another nearby ad without earning a benefit. Preparation failure with no displayed surface is not proven exposure.
- Use a separately configured owned interstitial placement. Do not reuse a rewarded-video placement or invent an identifier. Missing capability/placement should leave gameplay functional and grant no ad benefit.
- Exact current Meta permission for ordinary-interstitial-associated re-entry assistance, numerical policy limits, real placement ownership, close/skip behavior and hosted lifecycle ordering remain external validation gates. This local source inspection does not certify them. Never promise a fixed ad duration or a completion-dependent advertising reward without a supported verified contract.

No SDK upgrade, configuration value, game implementation, ad display, upload or release was performed for this reference inspection.
