# Testing

Run `npm.cmd test` for Vitest unit tests and `npm.cmd run build` for strict type checking plus a production bundle.

Current automated coverage verifies ECS lifecycle querying, 8/16-bit height conversion endpoints, negative chunk coordinate calculation, and deterministic random sequences. Browser gameplay testing still needs a supported local browser connection in this environment; perform the manual controls listed in the README before accepting a gameplay milestone.

Manual smoke test: begin a new journey; capture the camera; walk, sprint, jump and dodge across terrain; interact with the guide; walk through the eastern gate; kill the scrap-creature; press `P`; reload with Continue and confirm position/resources restore.
