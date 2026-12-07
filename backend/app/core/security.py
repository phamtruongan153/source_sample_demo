"""Security primitives: password hashing, opaque tokens, CSRF tokens.

No home-made cryptography: Argon2id via argon2-cffi, HMAC/SHA-256 from stdlib.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

_hasher = PasswordHasher()  # argon2id with library-recommended parameters

# Small deny-list; projects with higher risk should plug a breached-password check.
COMMON_PASSWORDS = frozenset(
    {
        "password", "password1", "password123", "12345678", "123456789", "1234567890",
        "qwerty123", "qwertyuiop", "iloveyou", "admin123", "administrator", "welcome1",
        "letmein123", "abc12345", "11111111", "00000000", "passw0rd", "matkhau123",
    }
)  # fmt: skip


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password_hash: str, password: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def password_needs_rehash(password_hash: str) -> bool:
    return _hasher.check_needs_rehash(password_hash)


# Pre-computed so login with an unknown e-mail costs the same as a wrong password.
DUMMY_PASSWORD_HASH = hash_password(secrets.token_urlsafe(16))


def password_policy_violations(password: str, min_length: int) -> list[str]:
    problems: list[str] = []
    if len(password) < min_length:
        problems.append("PASSWORD_TOO_SHORT")
    if len(password) > 128:
        problems.append("PASSWORD_TOO_LONG")
    if password.lower() in COMMON_PASSWORDS:
        problems.append("PASSWORD_TOO_COMMON")
    return problems


def generate_token() -> str:
    """High-entropy opaque token (256 bits) for sessions and reset links."""
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Tokens are stored as SHA-256 digests; plaintext never touches the DB."""
    return hashlib.sha256(token.encode()).hexdigest()


def csrf_token_for(session_token: str, secret: str) -> str:
    """Synchronizer CSRF token bound to the session (HMAC of the session token)."""
    digest = hmac.new(secret.encode(), b"csrf:" + session_token.encode(), hashlib.sha256)
    return base64.urlsafe_b64encode(digest.digest()).decode().rstrip("=")


def constant_time_equals(a: str, b: str) -> bool:
    return hmac.compare_digest(a.encode(), b.encode())
