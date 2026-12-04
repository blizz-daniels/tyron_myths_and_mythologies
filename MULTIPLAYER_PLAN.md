# Multiplayer plan

The shipped prototype is single-player and offline-first. Its reusable simulation math and stable shared snapshot types avoid DOM dependencies, but no network protocol or server simulation is implemented.

Before multiplayer begins, define shared input commands, tick snapshots, entity/network identities, ability and inventory requests, combat events, and region interest rules. A Node/TypeScript/Colyseus authoritative simulation should validate movement, combat, abilities, item ownership, economy, and persistent progression. PHP remains an HTTP account/admin service; it must not become the real-time authority.
