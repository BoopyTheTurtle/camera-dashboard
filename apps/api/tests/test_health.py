from fastapi.testclient import TestClient

from camdash_api import __version__
from camdash_api.main import create_app


def test_healthz_reports_ok_and_version() -> None:
    client = TestClient(create_app())

    response = client.get("/healthz")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}
