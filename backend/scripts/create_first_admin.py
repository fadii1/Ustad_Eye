"""Create the first school and its administrator.

Run once, from the backend folder, after applying the database migrations:

    python -m scripts.create_first_admin --school-name "Green Valley School" \\
        --school-code GVS --email principal@example.com --name "Ayesha Khan"

The password is typed at a hidden prompt, so it never appears in shell history.
Add --demo to create a school flagged as demo data.
"""

from __future__ import annotations

import argparse
import getpass
import sys

from app.core.config import get_settings
from app.core.errors import AppError
from app.db.admin_client import SupabaseAuthAdmin, create_service_client
from app.db.clients import close_http_client, get_http_client
from app.services.bootstrap import MIN_PASSWORD_LENGTH, bootstrap_admin


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    parser.add_argument("--school-name", required=True)
    parser.add_argument("--school-code", required=True, help="Short unique code, e.g. GVS")
    parser.add_argument("--email", required=True)
    parser.add_argument("--name", required=True, help="Administrator's full name")
    parser.add_argument("--demo", action="store_true", help="Flag the school as demo data")
    args = parser.parse_args(argv)

    password = getpass.getpass(f"Password for {args.email} (min {MIN_PASSWORD_LENGTH} characters): ")
    if password != getpass.getpass("Repeat password: "):
        print("Passwords do not match.", file=sys.stderr)
        return 1

    settings = get_settings()
    http = get_http_client()
    try:
        school_id, user_id = bootstrap_admin(
            create_service_client(settings, http),
            SupabaseAuthAdmin(settings, http),
            school_name=args.school_name,
            school_code=args.school_code,
            email=args.email,
            full_name=args.name,
            password=password,
            is_demo=args.demo,
        )
    except (AppError, ValueError) as exc:
        print(f"Could not create the administrator: {getattr(exc, 'message', exc)}", file=sys.stderr)
        return 1
    finally:
        close_http_client()

    print(f"Created school {school_id} and administrator {user_id}. You can sign in now.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
