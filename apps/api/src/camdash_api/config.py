from functools import lru_cache

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEV_ACCESS_TOKEN_MIN_LENGTH = 32


class Settings(BaseSettings):
    """Runtime settings, read from CAMDASH_* environment variables."""

    model_config = SettingsConfigDict(env_prefix="CAMDASH_", env_file=".env", extra="ignore")

    environment: str = "dev"

    # LiveKit. The URL is the one clients connect to, e.g. wss://livekit.example.com.
    livekit_url: str | None = None
    livekit_api_key: str | None = None
    livekit_api_secret: SecretStr | None = None

    # DEV-ONLY (remove in Phase 2): one shared bearer token guards the token endpoint
    # until accounts exist. Unset or empty disables the endpoint entirely.
    dev_access_token: SecretStr | None = Field(default=None, min_length=DEV_ACCESS_TOKEN_MIN_LENGTH)

    @field_validator(
        "livekit_url", "livekit_api_key", "livekit_api_secret", "dev_access_token", mode="before"
    )
    @classmethod
    def _empty_means_unset(cls, value: object) -> object:
        """Compose passes unset variables as empty strings; treat those as absent."""
        return None if value == "" else value


@lru_cache
def get_settings() -> Settings:
    return Settings()
