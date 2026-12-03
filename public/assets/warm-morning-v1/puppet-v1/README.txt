Animated companion v1. The original ../companion.png is preserved unchanged and remains the static fallback.
The 1024px transparent parts atlas was reconstructed from that original; hidden overlaps were regenerated.
Runtime: CompanionRig.ts defines frames, dimensions and pivots; CompanionPuppet.ts owns the bounded display objects.
Motion uses the PlaySession clock only: greeting wave, breathing, blinking, speech with companion messages, cheering for existing combo/break reactions and level-ups. Reduced motion keeps the puppet still.
Rebuilding the HUD uses session-owned timing. Texture frames are released on art teardown without destroying the shared atlas source.
