# MED-03 frontend

Use the single setup and startup workflow in the repository-root [README](../README.md). Production serves the compiled React app and API together at `http://127.0.0.1:8002/`. For development only, run `python -m engine.api` at the repository root and `npm.cmd start` in frontend. The development proxy forwards /api and /health from localhost:3000 to 127.0.0.1:8000.

If the API is unavailable, browser-local file inspection remains available and an explicit engine error is shown. No PDF, cloud, database, sample lookup, or static analysis fallback is enabled.
