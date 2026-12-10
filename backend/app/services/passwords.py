"""Temporary password generation."""

from __future__ import annotations

import secrets
import string

# No 0/O, 1/l/I: these passwords get read aloud or copied from a screen.
_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ"
_LOWER = "abcdefghijkmnopqrstuvwxyz"
_DIGITS = "23456789"
_ALPHABET = _UPPER + _LOWER + _DIGITS
_GROUP = 4
_GROUPS = 3


def generate_temporary_password() -> str:
    """Return a password like 'Kx7m-Qp2d-Rt9h' (12 characters, about 69 bits of randomness).

    Always contains an uppercase letter, a lowercase letter and a digit, so it satisfies
    Supabase password-strength settings.
    """
    while True:
        chars = [secrets.choice(_ALPHABET) for _ in range(_GROUP * _GROUPS)]
        if (
            any(c in _UPPER for c in chars)
            and any(c in _LOWER for c in chars)
            and any(c in string.digits for c in chars)
        ):
            groups = ["".join(chars[i : i + _GROUP]) for i in range(0, len(chars), _GROUP)]
            return "-".join(groups)
