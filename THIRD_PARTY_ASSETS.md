# Third-party game assets

## Quaternius Universal Animation Library

- The Nexus characters use original model geometry based on the supplied concept sheet and the Quaternius humanoid skeleton.
- The bundled GLBs use in-place clips for Martheous's locomotion, alternate idle, jump, roll, attack, and interaction. Residents use regular, carrying, or formal walks, multiple idles, and talking or acknowledgement clips. [Library 1 Standard](https://quaternius.com/packs/universalanimationlibrary.html) · [Library 2 Standard](https://quaternius.com/packs/universalanimationlibrary2.html)
- The animations and skeleton are [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). [Bundled license](third-party-licenses/Quaternius-Universal-Animation-Library-LICENSE.txt)

To rebuild the seven character GLBs, extract the two Standard packs and use the in-place GLBs under `Unreal-Godot`.

```powershell
node tools/build-nexus-characters.mjs "path/to/UAL1_Standard.glb" "path/to/UAL2_Standard.glb"
```

Append `martheous` to rebuild only the player.

## Title artwork and sound

- The title art uses the supplied character turnaround as a reference and was generated with the built-in ImageGen tool. The project file is [`public/assets/title/martheous-over-nexus.png`](public/assets/title/martheous-over-nexus.png).
- Rebuild the original synthesized footstep, prism, and combat WAVs with `node tools/build-tyron-audio.mjs`.
- The six village greetings use Windows David and Zira speech synthesis. With those desktop voices installed, rebuild them after the other sounds with `cscript.exe //nologo //E:JScript tools/build-village-voices.js`.

### Title artwork prompt

> Use case: stylized-concept. Asset type: full-bleed landscape title screen art for Tyron. The attached turnaround sheet is a character design reference. Paint an original wide 16:9 anime fantasy key art scene of Martheous overlooking the Walled Village of Nexus at sunrise. Martheous occupies the right third, from upper thighs up in three-quarter view; her athletic frame, warm brown skin, amber eyes, black tied locs with gold beads, burgundy mantle, cream sleeves, navy embroidered tabard, Timeblade and violet essence vial follow the reference. In the middle distance, a luminous violet prism rises over warm stone walls and clay roofs, with a blue-green mountain valley beyond. Tiny golden motes drift in the air. Cinematic golden rim light, crisp painted silhouettes, blue-violet distant haze, restrained antique gold detailing. Keep the left third mostly quiet and darker with atmospheric hillside and sky so pale title and controls can be overlaid. Landscape, no lettering, logos, panels, or watermark.

## Kenney — Animated Characters 3

- The earlier prototype FBX and skin remain in the asset folder.
- Source: [Kenney's Animated Characters 3 release](https://kenney-assets.itch.io/animated-characters-3); downloaded from [Kenney's OpenGameArt upload](https://opengameart.org/content/animated-characters-3).
- License: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required.
- Bundled license: [`third-party-licenses/Kenney-Animated-Characters-3-LICENSE.txt`](third-party-licenses/Kenney-Animated-Characters-3-LICENSE.txt)
