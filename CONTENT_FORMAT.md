# Content format

Prototype JSON content lives under `content/`. Every definition requires stable `id`, `displayName`, `description`, `version`, and `canonStatus`; accepted statuses are `confirmed`, `provisional`, `placeholder`, and `developer_test`.

The initial files show region and NPC data. Runtime JSON loading and a schema validator are roadmap work, so the current game uses equivalent typed prototype constants for its active world. New canonical content must not be substituted for `developer_test` material without an explicit canon decision.
