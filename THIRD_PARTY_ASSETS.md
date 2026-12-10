# Third-party game assets

## Quaternius Universal Animation Library

- The Nexus characters use original model geometry based on the supplied concept sheet and the Quaternius humanoid skeleton.
- The bundled GLBs use in-place clips for Martheous's locomotion, jump, roll, attack and interaction, and the residents' idle, talking and acknowledgement motions. [Library 1 Standard](https://quaternius.com/packs/universalanimationlibrary.html) · [Library 2 Standard](https://quaternius.com/packs/universalanimationlibrary2.html)
- The animations and skeleton are [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). [Bundled license](third-party-licenses/Quaternius-Universal-Animation-Library-LICENSE.txt)

To rebuild the seven character GLBs, extract the two Standard packs and use the in-place GLBs under `Unreal-Godot`.

```powershell
node tools/build-nexus-characters.mjs "path/to/UAL1_Standard.glb" "path/to/UAL2_Standard.glb"
```

## Kenney — Animated Characters 3

- The earlier prototype FBX and skin remain in the asset folder.
- Source: [Kenney's Animated Characters 3 release](https://kenney-assets.itch.io/animated-characters-3); downloaded from [Kenney's OpenGameArt upload](https://opengameart.org/content/animated-characters-3).
- License: [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/). Attribution is not required.
- Bundled license: [`third-party-licenses/Kenney-Animated-Characters-3-LICENSE.txt`](third-party-licenses/Kenney-Animated-Characters-3-LICENSE.txt)
