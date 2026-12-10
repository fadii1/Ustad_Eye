"""Recalculate risk for every active student in every school.

Run from the backend folder with the virtualenv active:

    python -m app.jobs.recalculate_risk

This uses the service role because it runs outside a user request. It still uses
the same deterministic engine and records an explicit model id for every row.
"""

from __future__ import annotations

from app.core.config import get_settings
from app.db.admin_client import create_service_client
from app.db.clients import close_http_client, get_http_client
from app.services.risk import RiskService


def main() -> int:
    settings = get_settings()
    http = get_http_client()
    try:
        service_db = create_service_client(settings, http)
        schools = service_db.from_("schools").select("id,name").order("name").execute().data
        for school in schools:
            service = RiskService(
                service_db,
                service_db,
                school_id=school["id"],
                actor_id=None,
            )
            result = service.recalculate_visible()
            print(
                f"{school['name']}: processed={result.processed} "
                f"low={result.low} medium={result.medium} high={result.high} "
                f"limited={result.limited} model={result.model_version}"
            )
    finally:
        close_http_client()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
