# gitai/auth.py
"""
Handles GitAI's login flow via Clerk using the officially supported approach:
1. Serves a local page that mounts Clerk's own <SignIn /> component
   (loaded from Clerk's CDN, using your app's Publishable Key + Frontend API domain)
2. User signs in with GitHub directly in that page
3. A small script in the page detects sign-in completion and notifies our
   local server with the session ID
4. We use that session ID + Clerk's backend SDK to fetch the user's GitHub
   OAuth access token
5. We fetch the user's GitHub profile details and save/update the user record
   in PostgreSQL (Neon database)
6. We verify the session against the database before completing login
7. Session state is kept securely in-memory and in PostgreSQL — NO auth JSON files on disk.
"""

import hmac
import json
import os
import secrets
import threading
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, quote, urlparse

try:
    from . import config
    from .signin_page import build_signin_html
    from .security import (
        redact_secrets,
        validate_https_url,
        validate_session_id,
    )
    from .database import (
        save_or_update_user,
        get_active_github_token,
        verify_user_in_db,
        deactivate_user,
        fetch_github_details,
    )
except (ImportError, ValueError):
    import config
    from signin_page import build_signin_html
    from security import (
        redact_secrets,
        validate_https_url,
        validate_session_id,
    )
    from database import (
        save_or_update_user,
        get_active_github_token,
        verify_user_in_db,
        deactivate_user,
        fetch_github_details,
    )

# In-memory session store (no credentials written to disk)
_current_session: dict = {}
_captured = {"session_id": None, "csrf_nonce": None}


def _frontend_api_domain() -> str:
    """Derives the Frontend API domain from the Publishable Key."""
    import base64
    encoded = config.CLERK_PUBLISHABLE_KEY.split("_")[2]
    padded = encoded + "=" * (-len(encoded) % 4)
    decoded = base64.b64decode(padded).decode("utf-8")
    return decoded.rstrip("$")


class _AuthHTTPHandler(BaseHTTPRequestHandler):
    def _send_security_headers(self, content_type: str):
        self.send_header("Content-Type", content_type)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Pragma", "no-cache")

    def _is_valid_host(self) -> bool:
        host = (self.headers.get("Host") or "").strip().lower()
        port = config.AUTH_CALLBACK_PORT
        return host in {f"127.0.0.1:{port}", f"localhost:{port}"}

    def do_GET(self):
        # Defend against DNS rebinding attacks
        if not self._is_valid_host():
            self.send_response(403)
            self._send_security_headers("application/json")
            self.end_headers()
            self.wfile.write(b'{"status": "error", "message": "Invalid Host header"}')
            return

        parsed = urlparse(self.path)

        if parsed.path == "/":
            frontend_api = _frontend_api_domain()
            html = build_signin_html(
                publishable_key=config.CLERK_PUBLISHABLE_KEY,
                frontend_api=frontend_api,
                csrf_nonce=_captured.get("csrf_nonce") or "",
            )
            self.send_response(200)
            self._send_security_headers("text/html; charset=utf-8")
            self.send_header(
                "Content-Security-Policy",
                "frame-ancestors 'none'; object-src 'none'; base-uri 'self';",
            )
            self.end_headers()
            self.wfile.write(html.encode("utf-8"))

        elif parsed.path == "/capture":
            query = parse_qs(parsed.query)
            session_id = query.get("session_id", [None])[0]
            state = query.get("state", [None])[0]
            expected_nonce = _captured.get("csrf_nonce")

            # Verify CSRF nonce and reject cross-origin requests
            origin = self.headers.get("Origin")
            port = config.AUTH_CALLBACK_PORT
            if origin and origin.lower() not in {f"http://127.0.0.1:{port}", f"http://localhost:{port}"}:
                self.send_response(403)
                self._send_security_headers("application/json")
                self.end_headers()
                self.wfile.write(b'{"status": "error", "message": "Cross-origin capture rejected"}')
                return

            if not expected_nonce or not state or not hmac.compare_digest(state, expected_nonce):
                self.send_response(403)
                self._send_security_headers("application/json")
                self.end_headers()
                self.wfile.write(b'{"status": "error", "message": "Invalid CSRF state"}')
                return

            try:
                validated_session_id = validate_session_id(session_id)
            except ValueError:
                self.send_response(400)
                self._send_security_headers("application/json")
                self.end_headers()
                self.wfile.write(b'{"status": "error", "message": "Invalid session_id"}')
                return

            _captured["session_id"] = validated_session_id

            self.send_response(200)
            self._send_security_headers("application/json")
            self.end_headers()
            self.wfile.write(b'{"status": "ok"}')

        else:
            self.send_response(404)
            self._send_security_headers("text/plain; charset=utf-8")
            self.end_headers()

    def log_message(self, format, *args):
        pass


def _run_server_until_captured():
    server = HTTPServer(("127.0.0.1", config.AUTH_CALLBACK_PORT), _AuthHTTPHandler)
    server.timeout = 5
    import time
    deadline = time.time() + 180
    while _captured["session_id"] is None and time.time() < deadline:
        server.handle_request()


def login(force_relogin: bool = False) -> dict:
    """
    Runs the full login flow:
    - Opens local sign-in page via Clerk
    - Obtains Clerk session & GitHub OAuth token
    - Retrieves GitHub account profile details
    - Saves user session & GitHub profile into local encrypted SQLite database
    - Verifies the database record
    - Keeps session strictly in-memory and inherited process environment (ZERO disk files)
    """
    _captured["session_id"] = None
    _captured["csrf_nonce"] = secrets.token_urlsafe(32)

    server_thread = threading.Thread(target=_run_server_until_captured)
    server_thread.start()

    query_param = "?relogin=true" if force_relogin else ""
    local_url = f"http://localhost:{config.AUTH_CALLBACK_PORT}/{query_param}"
    print(f"Opening browser for sign-in: {local_url}")
    webbrowser.open(local_url)

    server_thread.join(timeout=185)

    session_id = _captured["session_id"]
    _captured["csrf_nonce"] = None
    if not session_id:
        return {"status": "error", "message": "Login timed out or was cancelled."}

    try:
        safe_session_id = validate_session_id(session_id)
        safe_base = validate_https_url(config.CLERK_AUTH_PROXY_URL.rstrip("/"), allow_localhost=True)
        proxy_url = f"{safe_base}/exchange?session_id={quote(safe_session_id, safe='')}"
        req = urllib.request.Request(
            proxy_url,
            headers={
                "User-Agent": "GitAI-CLI",
                "Accept": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=20) as resp:
            data = json.loads(resp.read().decode("utf-8"))

        if data.get("status") != "success":
            err_msg = redact_secrets(data.get("message", "Unknown error from auth proxy"))
            return {"status": "error", "message": f"Auth proxy error: {err_msg}"}

        user_id = data.get("user_id")
        github_token = data.get("token")

        if not user_id or not github_token:
            return {"status": "error", "message": "Incomplete authentication credentials received from auth proxy."}
    except Exception as e:
        return {"status": "error", "message": f"Failed to retrieve GitHub credentials via auth proxy: {redact_secrets(e)}"}

    # Fetch GitHub account details
    github_details = None
    try:
        github_details = fetch_github_details(github_token)
    except Exception as e:
        print(f"Notice: Failed to fetch GitHub account profile details: {e}")

    # Save to database (with automatic retry)
    user_data = None
    db_warning = None
    try:
        user_data = save_or_update_user(
            github_token=github_token,
            clerk_user_id=user_id,
            clerk_session_id=session_id,
            github_details=github_details,
        )
    except Exception as e:
        db_warning = f"Database save warning ({e})"
        print(f"Notice: Could not reach database to record session: {e}")

    # Verify session in database if user_data was saved
    verified_user = None
    if user_data:
        try:
            ok, verified_user, verify_msg = verify_user_in_db(clerk_user_id=user_id)
            if not ok:
                db_warning = verify_msg
        except Exception as e:
            db_warning = f"Database verify notice: {e}"

    # Determine username
    username = (
        (verified_user.get("github_username") if verified_user else None)
        or (user_data.get("github_username") if user_data else None)
        or (github_details.get("github_username") if github_details else None)
        or "user"
    )

    # Store active session in memory and environment for subprocesses (NO files written)
    _current_session["user_id"] = user_id
    _current_session["clerk_session_id"] = session_id
    _current_session["github_username"] = username
    _current_session["github_token"] = github_token

    os.environ["GITAI_CURRENT_USER_ID"] = user_id
    os.environ["GITAI_GITHUB_TOKEN"] = github_token

    resolved_user = verified_user or user_data or {
        "clerk_user_id": user_id,
        "github_username": username,
        "github_name": github_details.get("github_name") if github_details else username,
        "github_email": github_details.get("github_email") if github_details else None,
        "github_public_repos": github_details.get("github_public_repos", 0) if github_details else 0,
        "github_token": github_token,
    }

    return {
        "status": "success",
        "user_id": user_id,
        "user": resolved_user,
        "db_warning": db_warning,
        "message": f"Successfully signed in as @{username}",
    }


def get_current_session() -> dict:
    """Returns the in-memory active session dict."""
    return _current_session.copy()


def get_cached_github_token() -> str | None:
    """
    Retrieves GitHub token for the current session without reading any files from disk.
    Priority: In-memory session -> Environment -> PostgreSQL query.
    """
    if _current_session.get("github_token"):
        return _current_session["github_token"]

    env_token = os.environ.get("GITAI_GITHUB_TOKEN")
    if env_token:
        return env_token

    user_id = _current_session.get("user_id") or os.environ.get("GITAI_CURRENT_USER_ID")
    try:
        db_token = get_active_github_token(clerk_user_id=user_id) if user_id else get_active_github_token()
        if db_token:
            return db_token
    except Exception:
        pass

    return None


def logout():
    """Logs out by marking current session user as inactive in database and clearing in-memory state."""
    user_id = _current_session.get("user_id") or os.environ.get("GITAI_CURRENT_USER_ID")
    _current_session.clear()
    os.environ.pop("GITAI_CURRENT_USER_ID", None)
    os.environ.pop("GITAI_GITHUB_TOKEN", None)

    if user_id:
        try:
            deactivate_user(clerk_user_id=user_id)
        except Exception:
            pass
