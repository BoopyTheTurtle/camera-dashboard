"""Smoke test for the compose stack. Standard library only.

Run it against a stack started with CAMDASH_DOMAIN=localhost and CAMDASH_TLS=internal:

    python infra/compose/smoke_test.py

In this local mode it connects to 127.0.0.1 and names each host through SNI and the Host
header, so it needs no DNS or hosts-file entries. Certificates come from Caddy's local test
CA and are not verified.

Run it against a deployed stack with its domain:

    python infra/compose/smoke_test.py --public cam.example.com

In public mode it resolves each name through DNS and verifies every certificate, so it also
proves that the three public certificates were issued and that DNS points at the server.

Set CAMDASH_DEV_ACCESS_TOKEN to the stack's value to include the token-endpoint checks.
"""

import argparse
import http.client
import json
import os
import socket
import ssl
import sys
import time
from urllib.parse import quote

LOCAL_ADDRESS = "127.0.0.1"
DOMAIN = os.environ.get("CAMDASH_DOMAIN", "localhost")
# Public mode: resolve names through DNS and verify certificates. Set by --public.
PUBLIC = False
DEV_ACCESS_TOKEN = os.environ.get("CAMDASH_DEV_ACCESS_TOKEN", "")
STUN_BINDING_REQUEST = b"\x00\x01\x00\x00\x21\x12\xa4\x42"
STUN_BINDING_SUCCESS = b"\x01\x01"


def _address(host: str) -> str:
    return host if PUBLIC else LOCAL_ADDRESS


def _tls_context() -> ssl.SSLContext:
    context = ssl.create_default_context()
    if not PUBLIC:
        context.check_hostname = False
        context.verify_mode = ssl.CERT_NONE  # local test CA only; see module docstring
    return context


def _tls_socket(host: str) -> ssl.SSLSocket:
    raw = socket.create_connection((_address(host), 443), timeout=10)
    return _tls_context().wrap_socket(raw, server_hostname=host)


def https_request(
    method: str,
    host: str,
    path: str,
    *,
    json_body: dict[str, str] | None = None,
    bearer: str | None = None,
) -> tuple[int, str, dict[str, str]]:
    headers = {"Host": host}
    body = None
    if json_body is not None:
        body = json.dumps(json_body)
        headers["Content-Type"] = "application/json"
    if bearer is not None:
        headers["Authorization"] = f"Bearer {bearer}"

    connection = http.client.HTTPSConnection(
        _address(host), 443, timeout=10, context=_tls_context()
    )
    connection.sock = _tls_socket(host)
    connection.request(method, path, body=body, headers=headers)
    response = connection.getresponse()
    text = response.read().decode("utf-8", errors="replace")
    response_headers = {name.lower(): value for name, value in response.getheaders()}
    connection.close()
    return response.status, text, response_headers


def http_get(host: str, path: str) -> tuple[int, dict[str, str]]:
    connection = http.client.HTTPConnection(_address(host), 80, timeout=10)
    connection.request("GET", path, headers={"Host": host})
    response = connection.getresponse()
    response.read()
    headers = {name.lower(): value for name, value in response.getheaders()}
    connection.close()
    return response.status, headers


def check_api() -> str:
    status, body, _ = https_request("GET", f"app.{DOMAIN}", "/api/healthz")
    assert status == 200 and '"status":"ok"' in body, f"{status} {body[:80]}"
    return body


def check_dashboard() -> str:
    status, body, headers = https_request("GET", f"app.{DOMAIN}", "/")
    assert status == 200 and "<title>Camera Dashboard" in body, f"{status} {body[:80]}"
    assert "strict-transport-security" in headers, "HSTS header missing"
    return "index.html served with security headers"


def check_spa_fallback() -> str:
    status, body, _ = https_request("GET", f"app.{DOMAIN}", "/some/deep/link")
    assert status == 200 and "<title>Camera Dashboard" in body, f"{status}"
    return "unknown paths fall back to index.html"


def check_livekit() -> str:
    status, body, _ = https_request("GET", f"livekit.{DOMAIN}", "/")
    assert status == 200 and body.strip() == "OK", f"{status} {body[:80]}"
    return "signalling endpoint answers"


def check_redirect() -> str:
    status, headers = http_get(f"app.{DOMAIN}", "/")
    location = headers.get("location", "")
    assert status in (301, 308), f"{status}"
    assert location == f"https://app.{DOMAIN}/", f"redirects to {location!r}"
    return f"{status} to {location}"


def check_turn_over_tls() -> str:
    """Port 443 with the TURN server name must reach LiveKit's TURN listener."""
    transaction_id = os.urandom(12)
    with _tls_socket(f"turn.{DOMAIN}") as tls:
        tls.sendall(STUN_BINDING_REQUEST + transaction_id)
        reply = tls.recv(1024)
    assert reply[:2] == STUN_BINDING_SUCCESS, f"unexpected reply {reply[:20].hex()}"
    assert reply[8:20] == transaction_id, "transaction ID mismatch"
    return "STUN binding succeeds through TLS on 443"


def _livekit_validates(token: str) -> int:
    status, _, _ = https_request(
        "GET", f"livekit.{DOMAIN}", f"/rtc/validate?access_token={quote(token)}"
    )
    return status


def check_join_tokens() -> str:
    """The API issues a token only to a caller with the access token; LiveKit accepts it."""
    if not DEV_ACCESS_TOKEN:
        return "skipped (CAMDASH_DEV_ACCESS_TOKEN not set)"
    request = {"room": "smoke-test", "identity": "smoke-viewer", "role": "viewer"}
    path = "/api/dev/tokens"

    status, _, _ = https_request("POST", f"app.{DOMAIN}", path, json_body=request)
    assert status == 401, f"no access token: expected 401, got {status}"
    status, _, _ = https_request("POST", f"app.{DOMAIN}", path, json_body=request, bearer="wrong")
    assert status == 401, f"wrong access token: expected 401, got {status}"

    status, body, _ = https_request(
        "POST", f"app.{DOMAIN}", path, json_body=request, bearer=DEV_ACCESS_TOKEN
    )
    assert status == 200, f"{status} {body[:120]}"
    issued = json.loads(body)
    assert issued["url"] == f"wss://livekit.{DOMAIN}", issued["url"]

    token = issued["token"]
    assert _livekit_validates(token) == 200, "LiveKit rejected a token the API issued"
    tampered = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
    assert _livekit_validates(tampered) == 401, "LiveKit accepted a tampered token"
    return "API issues a token, LiveKit accepts it and rejects a tampered one"


CHECKS = [
    ("API through Caddy", check_api),
    ("Dashboard", check_dashboard),
    ("Dashboard SPA fallback", check_spa_fallback),
    ("LiveKit signalling", check_livekit),
    ("HTTP to HTTPS redirect", check_redirect),
    ("TURN over TLS on 443", check_turn_over_tls),
    ("Join tokens", check_join_tokens),
]


def main() -> int:
    global DOMAIN, PUBLIC
    parser = argparse.ArgumentParser(description="Smoke test for the camera-dashboard stack.")
    parser.add_argument(
        "--public",
        metavar="DOMAIN",
        help="test a deployed stack: resolve names through DNS and verify certificates",
    )
    args = parser.parse_args()
    if args.public:
        DOMAIN, PUBLIC = args.public, True
    mode = "public, certificates verified" if PUBLIC else "local, certificates not verified"
    print(f"Testing app.{DOMAIN}, livekit.{DOMAIN}, turn.{DOMAIN} ({mode})")

    failures = 0
    for name, check in CHECKS:
        # Caddy issues its local certificates on first start, so allow a short warm-up.
        for attempt in range(10):
            try:
                print(f"ok    {name}: {check()}")
                break
            except (AssertionError, OSError, http.client.HTTPException) as error:
                if attempt == 9:
                    failures += 1
                    print(f"FAIL  {name}: {error!r}")
                else:
                    time.sleep(2)
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
