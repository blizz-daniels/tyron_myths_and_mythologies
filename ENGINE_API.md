# Engine API

## `FixedStepLoop`

Calls `onSimulate` at a configured fixed interval and `onRender` with interpolation alpha. It clamps a frame delta to prevent a large browser-inactivity catch-up.

## `EcsWorld`

`createEntity`, `destroyEntity`, `add`, `get`, `remove`, and `query` provide a data-only entity registry. Entity IDs are numeric and stable for the session.

## `InputManager`

Normalizes the initial keyboard/mouse action map, tracks held/edge-triggered actions, and clears input on focus loss. Input is not processed through the DOM HUD.

## `SaveRepository`

Wraps IndexedDB local stores for a versioned player snapshot and game settings. It intentionally has no backend dependency.
