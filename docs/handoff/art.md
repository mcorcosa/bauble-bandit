# Art Director handoff

The accepted production look is a soft 3D coral cat with a spare bauble, a warm cream board, a deep teal tree, and nine matte baubles with lighter markings in their own hues. The Art Director independently accepted the integrated campaign HUD and Cat Wardrobe. [Art Director reports](codex://threads/01a23b57-93d7-7f72-893b-8bb103e21940) · [Visual implementation](codex://threads/01a23b86-49b9-79b3-89d4-25cf4679b728)

## Lineage

The owner selected **Bauble Bandit** from several Christmas-cat themes. Loose sliding pieces replaced the earlier [hanging ornament grid](../art/concepts/superseded-hanging-tree-grid.png). The [cream, teal, and coral palette](../art/concepts/palette-cream-teal-coral.png) and [Caught in the act layout](../art/concepts/selected-layout-caught-in-the-act.png) converged into the [approved cream-board reference](../art/references/approved-cream-board.png). The representative alternate [The peek](../art/concepts/alternate-layout-the-peek.png) remained exploratory.

The original signed candidate had muted satin baubles with prominent ivory patterns. [Painted clay](../art/concepts/superseded-painted-clay.png) and [two-tone clay](../art/concepts/alternate-two-tone-clay.png) informed the later [approved tonal treatment](../art/references/approved-tonal-baubles.png). The later approved update matched the loose ornament under the cat’s paw to the red board piece. The owner explicitly declined the [hand-inked Christmas storybook exploration](../art/concepts/declined-hand-inked.png) and retained the soft 3D production look. [Runtime art and ImageGen provenance](../art/provenance.md)

## Brand title update — 13 December 2026

The current North Pole ribbon masters read **X-Mas Bandit**. Use the horizontal master for wide covers and banners and the square master for icons. The Art Director checked the title in the local loading screen, board, and menu. [Current logo masters and verification](../art/provenance.md#current-north-pole-ribbon-masters--13-december-2026)

## Brand approval — 12 December 2026

The owner approved both original North Pole ribbon variants with the Busted tabby and bauble. The horizontal approval used a two-line cream title on folded teal, and the square approval used a one-line ribbon below the paw. [Original approval and fingerprints](../art/provenance.md#approved-north-pole-ribbon-logos--12-december-2026)

## Acceptance evidence

- **Original production sign-off.** A repeat Vite 8.2.2 build yielded the same 78-file manifest. The Art Director reviewed desktop 1440×900, portrait 390×680, and touch-emulated 320×568, including both drag axes, Menu → Resume, and Sound. Typecheck and 60 targeted tests passed. The PM independently checked all 78 bundle files and the 162 source entries before gameplay dispatch.
- **Tonal art.** The updated painter and the matching cat sprite were verified on the existing LAN preview. The build and 107 focused tests passed. Fresh 390 and 320 px loads fit. The earlier live resize to 320 px clipped the top row until reload. That defect was superseded by the campaign stencil fix.
- **Wardrobe and integrated HUD.** At 320 px the red bow sits under the chin, clear of the muzzle and paw bauble. Preview left the saved outfit and menu-cat pixels intact. Equipping only changed the bow region. The actual routed Pixi view passed the Level 5 gate, Preview, Buy, Equip, return, and reload. The Level 1 cue matched the swipe instruction, the three L5 targets and move count remained legible, and both live resize directions left all 36 cells visible. The final integrated Art review passed 21 focused tests.

- **Campaign result portraits, 12 December 2026.** The original Caught in the Lights art worker generated and compressed the two transparent 320×320 WebPs. The Art Director accepted them at 320×568 and 1024×768. The win asset is 22,100 bytes and the loss asset is 19,288 bytes. Local prompts and provenance are in `scratch/bauble-3d/result-cat-art/prompts.json` and `provenance.json` in the same directory. The four viewport captures are under `acceptance/` there. [Win portrait](../../public/assets/bauble-bandit/caught-lights/results/win.webp) · [Loss portrait](../../public/assets/bauble-bandit/caught-lights/results/loss.webp)

The slight tree-topper overlap with the menu wordmark is non-blocking polish. Physical-phone behavior and rotation still need direct evidence. [Evidence index](evidence/README.md)
