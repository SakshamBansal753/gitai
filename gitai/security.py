# gitai/security.py
"""
Centralized input validation, path traversal defense, ref sanitization,
URL verification, and secret redaction helpers for GitAI.
"""

import os
import re
from typing import Iterable, Optional
from urllib.parse import urlparse

_SESSION_ID_RE = re.compile(r"^sess_[A-Za-z0-9_-]{8,128}$")
_GITHUB_IDENT_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$")
_CLERK_PK_RE = re.compile(r"^pk_(?:test|live)_[A-Za-z0-9+/=_-]{8,256}$")
_HOSTNAME_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$")
_GIT_REF_BAD_CHARS_RE = re.compile(r"[\x00-\x20\x7f~^:?*\[\\]")

_SECRET_PATTERNS = (
    re.compile(r"\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,255}\b"),
    re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,255}\b"),
    re.compile(r"\bgsk_[A-Za-z0-9_-]{20,255}\b"),
    re.compile(r"\bsk_(?:test|live)_[A-Za-z0-9_-]{16,255}\b"),
    re.compile(r"(https://)(?:x-access-token:)?[^@/\s]+@"),
)


def validate_session_id(session_id: Optional[str]) -> str:
    """Validates a Clerk session ID against strict format rules."""
    if not session_id or not isinstance(session_id, str):
        raise ValueError("Missing session_id.")
    cleaned = session_id.strip()
    if not _SESSION_ID_RE.match(cleaned):
        raise ValueError("Invalid Clerk session_id format.")
    return cleaned


def validate_clerk_publishable_key(key: str) -> str:
    if not isinstance(key, str) or not _CLERK_PK_RE.match(key.strip()):
        raise ValueError("Invalid Clerk publishable key format.")
    return key.strip()


def validate_hostname(host: str) -> str:
    if not isinstance(host, str):
        raise ValueError("Invalid hostname.")
    cleaned = host.strip().lower().rstrip(".")
    if not cleaned or len(cleaned) > 253 or not _HOSTNAME_RE.match(cleaned):
        raise ValueError(f"Invalid hostname: {host!r}")
    return cleaned


def validate_github_identifier(value: str, field_name: str = "identifier") -> str:
    """
    Validates GitHub repository names and usernames to prevent path traversal,
    option injection, and URL manipulation.
    """
    if not isinstance(value, str):
        raise ValueError(f"Invalid {field_name}.")
    cleaned = value.strip()
    if not cleaned or cleaned in {".", ".."} or ".." in cleaned:
        raise ValueError(f"Invalid {field_name}: {value!r}")
    if not _GITHUB_IDENT_RE.match(cleaned):
        raise ValueError(
            f"Invalid {field_name}: only letters, numbers, '.', '_', and '-' are allowed."
        )
    return cleaned


def validate_git_ref(branch_name: str) -> str:
    """
    Validates a Git branch/ref name to block option injection (e.g. '--upload-pack')
    and illegal Git ref syntax.
    """
    if not isinstance(branch_name, str):
        raise ValueError("Invalid branch name.")
    cleaned = branch_name.strip()
    if not cleaned or len(cleaned) > 200:
        raise ValueError("Branch name must be between 1 and 200 characters.")
    if (
        cleaned.startswith("-")
        or cleaned.startswith("/")
        or cleaned.endswith("/")
        or cleaned.endswith(".")
        or cleaned.endswith(".lock")
        or ".." in cleaned
        or "@{" in cleaned
        or "//" in cleaned
        or _GIT_REF_BAD_CHARS_RE.search(cleaned)
    ):
        raise ValueError(f"Unsafe or invalid Git branch name: {branch_name!r}")
    return cleaned


def safe_join_repo(repo_path: str, rel_path: str) -> str:
    """
    Resolves rel_path inside repo_path and rejects:
    - absolute paths / drive letters
    - null bytes
    - path traversal escaping repo_path (../ or symlink escape)
    - writes directly inside the .git metadata directory
    """
    if not isinstance(rel_path, str) or not rel_path.strip():
        raise ValueError("File path cannot be empty.")
    if "\x00" in rel_path:
        raise ValueError("File path contains null bytes.")

    # Reject Windows drive letters and rooted paths on all OSes
    normalized_raw = rel_path.strip().replace("\\", "/")
    if os.path.isabs(rel_path.strip()) or normalized_raw.startswith("/") or re.match(r"^[A-Za-z]:", normalized_raw):
        raise ValueError(f"Absolute paths are not allowed: {rel_path!r}")

    base_real = os.path.realpath(repo_path)
    target_real = os.path.realpath(os.path.join(base_real, normalized_raw))

    if os.path.commonpath([base_real, target_real]) != base_real:
        raise ValueError(f"Path traversal blocked: {rel_path!r} escapes repository root.")

    rel_norm = os.path.relpath(target_real, base_real).replace("\\", "/")
    if rel_norm == ".git" or rel_norm.startswith(".git/"):
        raise ValueError("Modifying the .git metadata directory is not allowed.")

    return target_real


def validate_https_url(
    url: str,
    allowed_hosts: Optional[Iterable[str]] = None,
    allow_localhost: bool = False,
) -> str:
    """Validates an external URL to prevent SSRF, userinfo tricks, and scheme downgrade."""
    if not isinstance(url, str) or not url.strip():
        raise ValueError("URL cannot be empty.")
    parsed = urlparse(url.strip())
    host = (parsed.hostname or "").lower()
    if not host:
        raise ValueError(f"URL is missing hostname: {url!r}")
    if parsed.username is not None or parsed.password is not None:
        raise ValueError("Embedded credentials in URL are not allowed.")

    is_local = host in {"127.0.0.1", "localhost"}
    if parsed.scheme != "https" and not (allow_localhost and is_local and parsed.scheme == "http"):
        raise ValueError(f"Insecure URL scheme rejected (https required): {url!r}")

    if allowed_hosts is not None:
        allowed = [h.lower().lstrip(".") for h in allowed_hosts]
        if not any(host == h or host.endswith(f".{h}") for h in allowed):
            raise ValueError(f"Disallowed URL host: {host!r}")

    return url.strip()


def validate_database_url(db_url: str) -> str:
    """Ensures DATABASE_URL uses an approved SQLAlchemy dialect scheme."""
    if not isinstance(db_url, str) or not db_url.strip():
        raise ValueError("DATABASE_URL is not set.")
    scheme = urlparse(db_url.strip()).scheme.lower()
    allowed_schemes = {
        "sqlite",
        "postgres",
        "postgresql",
        "postgresql+psycopg",
        "postgresql+psycopg2",
    }
    if scheme not in allowed_schemes:
        raise ValueError(f"Unsupported or unsafe DATABASE_URL scheme: {scheme!r}")
    return db_url.strip()


def redact_secrets(text: object, extra_secrets: Optional[Iterable[Optional[str]]] = None) -> str:
    """Redacts API keys, OAuth tokens, and URL credentials from logs/errors."""
    out = str(text)
    if extra_secrets:
        for secret in extra_secrets:
            if secret and len(secret) >= 6:
                out = out.replace(secret, "[REDACTED]")
    for idx, pattern in enumerate(_SECRET_PATTERNS):
        if idx == len(_SECRET_PATTERNS) - 1:
            out = pattern.sub(r"\1[REDACTED]@", out)
        else:
            out = pattern.sub("[REDACTED]", out)
    return out
