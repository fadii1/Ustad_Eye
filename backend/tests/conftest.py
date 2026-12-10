"""Pytest fixtures.

Database and integration tests run against a REAL PostgreSQL (embedded, no Docker)
with the project's real migrations applied on top of a small Supabase shim.
Integration tests additionally start PostgREST, the same data API Supabase uses,
so Row Level Security is exercised end to end.
"""

from __future__ import annotations

import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from collections.abc import Iterator
from pathlib import Path
from urllib.parse import urlparse

import httpx
import psycopg
import pytest
from psycopg.rows import dict_row

from tests.helpers import TEST_JWT_SECRET

BACKEND_DIR = Path(__file__).resolve().parents[1]
REPO_ROOT = BACKEND_DIR.parent
MIGRATIONS_DIR = REPO_ROOT / "supabase" / "migrations"
SHIM_SQL = BACKEND_DIR / "tests" / "db" / "supabase_shim.sql"


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    """Tag tests by folder so they can be selected with -m."""
    for item in items:
        path = Path(str(item.path))
        if "integration" in path.parts:
            item.add_marker(pytest.mark.integration)
        elif "db" in path.parts:
            item.add_marker(pytest.mark.db)


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def _find_postgrest() -> str | None:
    candidates = [
        os.environ.get("POSTGREST_BIN"),
        str(BACKEND_DIR / ".tools" / "postgrest" / "postgrest.exe"),
        str(BACKEND_DIR / ".tools" / "postgrest" / "postgrest"),
        shutil.which("postgrest"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    return None


@pytest.fixture(scope="session")
def pg_uri() -> Iterator[str]:
    """Start an embedded PostgreSQL and apply the shim + every migration."""
    pgserver = pytest.importorskip("pixeltable_pgserver", reason="embedded PostgreSQL not installed")
    data_dir = tempfile.mkdtemp(prefix="ustaad_pg_")
    server = pgserver.get_server(data_dir, cleanup_mode="stop")
    uri = server.get_uri()
    with psycopg.connect(uri, autocommit=True) as conn:
        conn.execute(SHIM_SQL.read_text(encoding="utf-8"))
        migrations = sorted(MIGRATIONS_DIR.glob("*.sql"))
        assert migrations, f"no migrations found in {MIGRATIONS_DIR}"
        for migration in migrations:
            conn.execute(migration.read_text(encoding="utf-8"))
    yield uri
    server.cleanup()
    shutil.rmtree(data_dir, ignore_errors=True)


@pytest.fixture
def db(pg_uri: str) -> Iterator[psycopg.Connection]:
    """Superuser connection with every app table emptied before the test."""
    with psycopg.connect(pg_uri, autocommit=True, row_factory=dict_row) as conn:
        # DELETE (children first) is much faster than TRUNCATE on these tiny tables.
        for table in (
            "public.attendance_records",
            "public.academic_records",
            "public.fee_records",
            "public.risk_predictions",
            "public.students",
            "public.class_teachers",
            "public.classes",
            "public.profiles",
            "public.schools",
            "auth.users",
        ):
            conn.execute(f"delete from {table}")
        # Keep the migration-provided global baseline model.
        conn.execute("delete from public.ml_models where version <> 'baseline-2026-12-09-v1'")
        yield conn


@pytest.fixture(scope="session")
def postgrest_url(pg_uri: str) -> Iterator[str]:
    """Start PostgREST against the test database. Skips when the binary is missing."""
    binary = _find_postgrest()
    if binary is None:
        pytest.skip("PostgREST binary not found. See backend/README.md ('Running the tests').")

    pgserver = pytest.importorskip("pixeltable_pgserver")
    parsed = urlparse(pg_uri)
    port, admin_port = _free_port(), _free_port()
    env = os.environ.copy()
    env.update(
        {
            "PGRST_DB_URI": f"postgres://authenticator@{parsed.hostname}:{parsed.port}/postgres",
            "PGRST_DB_SCHEMAS": "public",
            "PGRST_DB_ANON_ROLE": "anon",
            "PGRST_DB_POOL": "4",
            "PGRST_JWT_SECRET": TEST_JWT_SECRET,
            "PGRST_SERVER_HOST": "127.0.0.1",
            "PGRST_SERVER_PORT": str(port),
            "PGRST_ADMIN_SERVER_PORT": str(admin_port),
        }
    )
    # PostgREST on Windows needs libpq.dll, which ships with the embedded PostgreSQL.
    pg_bin = Path(pgserver.__file__).parent / "pginstall" / "bin"
    if pg_bin.is_dir():
        env["PATH"] = f"{pg_bin}{os.pathsep}{env.get('PATH', '')}"

    log_path = Path(tempfile.gettempdir()) / "ustaad_postgrest.log"
    with log_path.open("wb") as log:
        proc = subprocess.Popen([binary], env=env, stdout=log, stderr=subprocess.STDOUT)  # noqa: S603
        try:
            deadline = time.time() + 30
            while time.time() < deadline:
                if proc.poll() is not None:
                    pytest.fail(f"PostgREST exited early. See {log_path}")
                try:
                    if httpx.get(f"http://127.0.0.1:{admin_port}/ready", timeout=1).status_code == 200:
                        break
                except httpx.HTTPError:
                    time.sleep(0.2)
            else:
                pytest.fail(f"PostgREST did not become ready. See {log_path}")
            yield f"http://127.0.0.1:{port}"
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()


if sys.platform == "win32":  # keep Windows consoles from choking on non-ASCII test output
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
