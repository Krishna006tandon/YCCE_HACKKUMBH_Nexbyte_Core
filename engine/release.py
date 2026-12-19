"""Serve the reviewed React production bundle and local API on one loopback origin."""
import os
from pathlib import Path

from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from engine.api import app

default = Path(__file__).resolve().parents[1] / "frontend" / "build"
build = Path(os.environ.get("MED03_BUILD_DIR") or default).resolve()
if not all((build / name).is_file() for name in ("index.html", "asset-manifest.json")):
    raise RuntimeError("Build the dashboard with npm run build in frontend before starting the release")

app.mount("/static", StaticFiles(directory=build / "static"), name="dashboard-assets")


@app.get("/", include_in_schema=False)
def dashboard():
    return FileResponse(build / "index.html")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8002, access_log=False)
