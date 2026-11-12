from fastapi import FastAPI

from camdash_api import __version__
from camdash_api.adapters.livekit_tokens import LiveKitTokenIssuer
from camdash_api.config import Settings, get_settings
from camdash_api.domain.join_tokens import IssueJoinToken
from camdash_api.http import dev_tokens, health


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the FastAPI app. Adapters are wired here, never inside domain code."""
    settings = settings or get_settings()
    app = FastAPI(title="Camera Dashboard API", version=__version__)
    app.include_router(health.router)

    # DEV-ONLY (remove in Phase 2): mounted only when a dev access token is configured.
    if settings.dev_access_token is not None:
        if not (settings.livekit_url and settings.livekit_api_key and settings.livekit_api_secret):
            raise RuntimeError(
                "CAMDASH_DEV_ACCESS_TOKEN is set, so CAMDASH_LIVEKIT_URL, "
                "CAMDASH_LIVEKIT_API_KEY, and CAMDASH_LIVEKIT_API_SECRET must be set too."
            )
        issuer = LiveKitTokenIssuer(
            settings.livekit_api_key, settings.livekit_api_secret.get_secret_value()
        )
        app.include_router(
            dev_tokens.build_router(
                issue_join_token=IssueJoinToken(issuer),
                access_token=settings.dev_access_token.get_secret_value(),
                livekit_url=settings.livekit_url,
            )
        )

    return app


app = create_app()
