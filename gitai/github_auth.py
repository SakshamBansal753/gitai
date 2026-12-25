# gitai/github_auth.py
"""
Single shared source for GitHub authentication across the whole project.
Every file that needs a GitHub token or client imports from here.
Token priority: Clerk-issued token (if logged in) > GITHUB_TOKEN environment variable.
"""

import os
from urllib.parse import quote, urlparse, urlunparse
from dotenv import load_dotenv
from github import Github, Auth

try:
    from .auth import get_cached_github_token
except (ImportError, ValueError):
    from auth import get_cached_github_token

load_dotenv()


def get_token() -> str | None:
    clerk_token = get_cached_github_token()
    if clerk_token:
        return clerk_token
    return os.environ.get("GITHUB_TOKEN")


def get_client() -> Github:
    token = get_token()
    return Github(auth=Auth.Token(token)) if token else Github()


def get_authed_clone_url(clone_url: str) -> str:
    """
    Injects the active GitHub OAuth token strictly into HTTPS GitHub clone URLs
    to prevent leaking credentials to non-GitHub hosts or insecure HTTP endpoints.
    """
    parsed = urlparse(clone_url.strip())
    host = (parsed.hostname or "").lower()
    if parsed.scheme != "https" or host != "github.com":
        raise ValueError(f"Refusing to attach credentials to untrusted clone URL: {clone_url!r}")
    if parsed.username or parsed.password:
        raise ValueError("Clone URL must not already contain embedded credentials.")

    token = get_token()
    if not token:
        return clone_url

    netloc = f"x-access-token:{quote(token, safe='')}@{host}"
    if parsed.port:
        netloc = f"{netloc}:{parsed.port}"
    return urlunparse(("https", netloc, parsed.path, parsed.params, parsed.query, ""))
