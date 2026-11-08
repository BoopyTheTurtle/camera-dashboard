from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime settings, read from CAMDASH_* environment variables."""

    model_config = SettingsConfigDict(env_prefix="CAMDASH_", env_file=".env", extra="ignore")

    environment: str = "dev"


@lru_cache
def get_settings() -> Settings:
    return Settings()
