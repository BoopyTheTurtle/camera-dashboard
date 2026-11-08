from fastapi import FastAPI

from camdash_api import __version__
from camdash_api.http import health


def create_app() -> FastAPI:
    """Build the FastAPI app. Adapters are wired here, never inside domain code."""
    app = FastAPI(title="Camera Dashboard API", version=__version__)
    app.include_router(health.router)
    return app


app = create_app()
