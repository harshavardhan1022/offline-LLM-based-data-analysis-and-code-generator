"""End-to-end API tests covering setup, auth, authorization, uploads, fallbacks, and admin privacy."""

from __future__ import annotations

import io
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.main import create_app

CSRF = {"X-Requested-With": "LocalDataAnalyst"}


@pytest.fixture()
def client(tmp_path: Path):
    app = create_app(data_dir_override=tmp_path / "data")
    with TestClient(app) as tc:
        yield tc


def _setup_admin(client: TestClient, email: str = "admin@local.test", password: str = "AdminPass123!") -> None:
    resp = client.post(
        "/api/auth/setup",
        headers=CSRF,
        json={"full_name": "Ada Admin", "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["user"]["role"] == "admin"
    assert resp.json()["user"]["portal"] == "admin"


def _register_user(client: TestClient, email: str, password: str = "UserPass123!", name: str = "Sam User") -> None:
    resp = client.post(
        "/api/auth/register",
        headers=CSRF,
        json={"full_name": name, "email": email, "password": password},
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["user"]["role"] == "user"


def test_first_run_setup_and_lock(client: TestClient):
    status_resp = client.get("/api/auth/status")
    assert status_resp.status_code == 200
    assert status_resp.json()["needs_setup"] is True

    # Setup without CSRF header must be blocked
    bad_csrf = client.post(
        "/api/auth/setup",
        json={"full_name": "No Csrf", "email": "admin@local.test", "password": "AdminPass123!"},
    )
    assert bad_csrf.status_code == 403

    _setup_admin(client)

    # Re-running setup must fail with 409
    again = client.post(
        "/api/auth/setup",
        headers=CSRF,
        json={"full_name": "Second Admin", "email": "admin2@local.test", "password": "AdminPass123!"},
    )
    assert again.status_code == 409

    # Logout and verify status
    out = client.post("/api/auth/logout", headers=CSRF)
    assert out.status_code == 200
    after = client.get("/api/auth/status").json()
    assert after["needs_setup"] is False
    assert after["authenticated"] is False


def test_role_separation_and_admin_privacy(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)

    # User registers and uploads private dataset
    _register_user(client, "alice@local.test")
    csv_bytes = b"region,secret_note,revenue\nNorth,PRIVATE_TOKEN_XYZ,1200\nSouth,ANOTHER_SECRET,800\n"
    upload_resp = client.post(
        "/api/datasets/upload",
        headers=CSRF,
        files={"file": ("private_sales.csv", io.BytesIO(csv_bytes), "text/csv")},
    )
    assert upload_resp.status_code == 201, upload_resp.text
    dataset_id = upload_resp.json()["dataset"]["id"]

    # Regular user must be denied admin endpoints
    assert client.get("/api/admin/overview").status_code == 403
    assert client.get("/api/admin/users").status_code == 403
    assert client.get("/api/admin/audit").status_code == 403

    # Regular user must be denied admin login portal
    client.post("/api/auth/logout", headers=CSRF)
    denied_admin_login = client.post(
        "/api/auth/admin/login",
        headers=CSRF,
        json={"email": "alice@local.test", "password": "UserPass123!"},
    )
    assert denied_admin_login.status_code == 403

    # Register Bob and verify owner isolation
    _register_user(client, "bob@local.test", name="Bob User")
    assert client.get(f"/api/datasets/{dataset_id}").status_code == 404
    assert client.delete(f"/api/datasets/{dataset_id}", headers=CSRF).status_code == 404

    # Sign in as admin and verify dataset contents & password hashes are NEVER exposed
    client.post("/api/auth/logout", headers=CSRF)
    admin_login = client.post(
        "/api/auth/admin/login",
        headers=CSRF,
        json={"email": "admin@local.test", "password": "AdminPass123!"},
    )
    assert admin_login.status_code == 200

    overview_text = client.get("/api/admin/overview").text
    users_resp = client.get("/api/admin/users")
    audit_text = client.get("/api/admin/audit").text

    assert "PRIVATE_TOKEN_XYZ" not in overview_text
    assert "PRIVATE_TOKEN_XYZ" not in users_resp.text
    assert "PRIVATE_TOKEN_XYZ" not in audit_text
    assert "password_hash" not in users_resp.text
    assert "scrypt$" not in users_resp.text

    # Admin cannot deactivate self
    admin_id = admin_login.json()["user"]["id"]
    self_deact = client.patch(
        f"/api/admin/users/{admin_id}",
        headers=CSRF,
        json={"is_active": False},
    )
    assert self_deact.status_code == 400


def test_upload_validation_analysis_and_ollama_fallback(client: TestClient):
    _setup_admin(client)
    # Point Ollama URL at an unused local port so fallback is deterministic & fast
    patch_resp = client.patch(
        "/api/admin/settings",
        headers=CSRF,
        json={"ollama_url": "http://127.0.0.1:19999", "ollama_default_model": "llama3.2"},
    )
    assert patch_resp.status_code == 200
    client.post("/api/auth/logout", headers=CSRF)

    _register_user(client, "analyst@local.test")

    # Unsupported extension rejected
    bad_ext = client.post(
        "/api/datasets/upload",
        headers=CSRF,
        files={"file": ("script.exe", io.BytesIO(b"nope"), "application/octet-stream")},
    )
    assert bad_ext.status_code == 400

    # Empty file rejected
    empty_resp = client.post(
        "/api/datasets/upload",
        headers=CSRF,
        files={"file": ("empty.csv", io.BytesIO(b""), "text/csv")},
    )
    assert empty_resp.status_code == 400

    # Sample dataset upload works
    sample_resp = client.post("/api/datasets/sample", headers=CSRF)
    assert sample_resp.status_code == 201, sample_resp.text
    ds_id = sample_resp.json()["dataset"]["id"]
    profile = sample_resp.json()["profile"]
    assert profile["row_count"] == 20
    assert profile["missing_cell_count"] == 1

    # Ask question falls back to local summary when Ollama is unavailable
    ask_resp = client.post(
        "/api/analysis/ask",
        headers=CSRF,
        json={"dataset_id": ds_id, "question": "Which columns have missing values?"},
    )
    assert ask_resp.status_code == 200, ask_resp.text
    analysis = ask_resp.json()["analysis"]
    assert analysis["source"] == "local_summary"
    assert "customer_satisfaction" in analysis["response_text"]
    assert analysis["ollama_notice"]

    # Code generation falls back to safe starter Python code & supports download
    code_resp = client.post(
        "/api/analysis/generate-code",
        headers=CSRF,
        json={
            "dataset_id": ds_id,
            "goal": "Summarize revenue by region",
            "language": "python",
        },
    )
    assert code_resp.status_code == 200, code_resp.text
    code_item = code_resp.json()["analysis"]
    assert code_item["source"] == "template"
    assert "import pandas as pd" in code_item["generated_code"]

    dl_resp = client.get(f"/api/analysis/{code_item['id']}/download")
    assert dl_resp.status_code == 200
    assert "import pandas as pd" in dl_resp.text
    assert "attachment;" in dl_resp.headers["content-disposition"]

    # SQL template works too
    sql_resp = client.post(
        "/api/analysis/generate-code",
        headers=CSRF,
        json={"dataset_id": ds_id, "goal": "Group revenue by region", "language": "sql"},
    )
    assert sql_resp.status_code == 200
    assert "SELECT" in sql_resp.json()["analysis"]["generated_code"]

    # History contains all 3 items
    hist_resp = client.get("/api/analysis/history")
    assert hist_resp.status_code == 200
    assert len(hist_resp.json()["history"]) == 3


def test_admin_deactivate_blocks_user_session(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)

    _register_user(client, "temp@local.test")
    user_id = client.get("/api/auth/me").json()["user"]["id"]
    client.post("/api/auth/logout", headers=CSRF)

    # Admin deactivates user
    client.post(
        "/api/auth/admin/login",
        headers=CSRF,
        json={"email": "admin@local.test", "password": "AdminPass123!"},
    )
    deact = client.patch(
        f"/api/admin/users/{user_id}",
        headers=CSRF,
        json={"is_active": False},
    )
    assert deact.status_code == 200
    assert deact.json()["user"]["is_active"] is False
    client.post("/api/auth/logout", headers=CSRF)

    # Deactivated user cannot sign in
    blocked = client.post(
        "/api/auth/login",
        headers=CSRF,
        json={"email": "temp@local.test", "password": "UserPass123!"},
    )
    assert blocked.status_code == 403


def test_sandboxed_code_runner_allows_analysis_and_blocks_unsafe_code(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)
    _register_user(client, "runner@local.test")

    sample_resp = client.post("/api/datasets/sample", headers=CSRF)
    assert sample_resp.status_code == 201
    ds_id = sample_resp.json()["dataset"]["id"]

    # Safe pandas + matplotlib code runs and returns stdout + chart PNG
    safe_code = (
        "import pandas as pd\n"
        "import matplotlib.pyplot as plt\n"
        "df = pd.read_csv('sample.csv')\n"
        "print('ROWS:', len(df))\n"
        "print('TOTAL_REV:', round(df['revenue'].sum(), 2))\n"
        "df.groupby('region')['revenue'].sum().plot(kind='bar')\n"
        "plt.title('Revenue by Region')\n"
        "plt.show()\n"
    )
    run_resp = client.post(
        "/api/analysis/run-code",
        headers=CSRF,
        json={"dataset_id": ds_id, "code": safe_code},
    )
    assert run_resp.status_code == 200, run_resp.text
    ex = run_resp.json()["execution"]
    assert ex["ok"] is True, ex
    assert "ROWS: 20" in ex["stdout"]
    assert len(ex["charts"]) == 1
    assert ex["charts"][0].startswith("data:image/png;base64,")

    # Unsafe imports & calls must be blocked
    for bad_code in [
        "import os\nprint(os.listdir('.'))",
        "import subprocess\nsubprocess.run(['echo', 'hi'])",
        "open('secret.txt', 'w').write('x')",
        "df.to_csv('escape.csv')",
        "__import__('os').system('whoami')",
    ]:
        bad_resp = client.post(
            "/api/analysis/run-code",
            headers=CSRF,
            json={"dataset_id": ds_id, "code": bad_code},
        )
        assert bad_resp.status_code == 400, f"Expected block for: {bad_code}"


def test_profile_photo_and_structured_profile_persistence(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)
    _register_user(client, "profile@local.test")

    # Save structured profile data
    upd = client.patch(
        "/api/auth/profile",
        headers=CSRF,
        json={
            "full_name": "Sam Analyst",
            "profile_data": {
                "headline": "Lead Data Analyst",
                "bio": "Exploring sales data locally.",
                "analyst_track": "Candidate / Job Seeker",
                "experience_level": "Advanced",
                "primary_goal": "Generate Python scripts",
                "work_style": "Visual thinker",
                "preferred_language": "sql",
                "explanation_style": "Step-by-step",
            },
        },
    )
    assert upd.status_code == 200, upd.text
    user = upd.json()["user"]
    assert user["full_name"] == "Sam Analyst"
    assert user["profile_data"]["analyst_track"] == "Candidate / Job Seeker"
    assert user["profile_data"]["preferred_language"] == "sql"

    # Upload and retrieve profile photo
    png_bytes = b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    up_resp = client.post(
        "/api/auth/avatar",
        headers=CSRF,
        files={"file": ("avatar.png", io.BytesIO(png_bytes), "image/png")},
    )
    assert up_resp.status_code == 200, up_resp.text
    assert up_resp.json()["user"]["avatar_url"]

    get_resp = client.get("/api/auth/avatar")
    assert get_resp.status_code == 200
    assert get_resp.content == png_bytes

    del_resp = client.delete("/api/auth/avatar", headers=CSRF)
    assert del_resp.status_code == 200
    assert del_resp.json()["user"]["avatar_url"] is None


def test_data_cleaning_comparison_and_exploration(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)
    _register_user(client, "cleaner@local.test")

    dirty_csv = (
        b"id,region,amount\n"
        b"1, North ,100\n"
        b"1, North ,100\n"
        b"2,north,200\n"
        b"3,South,\n"
        b"4,East,150\n"
        b"5,West,120\n"
        b"6,West,130\n"
        b"7,West,140\n"
        b"8,West,125\n"
        b"9,West,9999\n"
    )
    up = client.post(
        "/api/datasets/upload",
        headers=CSRF,
        files={"file": ("dirty_sales.csv", io.BytesIO(dirty_csv), "text/csv")},
    )
    assert up.status_code == 201, up.text
    orig_id = up.json()["dataset"]["id"]

    # 1. Detect cleaning suggestions
    sug_resp = client.get(f"/api/datasets/{orig_id}/cleaning-suggestions")
    assert sug_resp.status_code == 200
    categories = {s["category"] for s in sug_resp.json()["suggestions"]}
    assert "duplicates" in categories
    assert "missing" in categories
    assert "inconsistent_categories" in categories
    assert "unusual_values" in categories

    actions = [s["recommended_action"] for s in sug_resp.json()["suggestions"]]

    # 2. Preview cleaning
    prev_resp = client.post(
        f"/api/datasets/{orig_id}/cleaning-preview",
        headers=CSRF,
        json={"actions": actions},
    )
    assert prev_resp.status_code == 200
    prev = prev_resp.json()["preview"]
    assert prev["before"]["row_count"] == 10
    assert prev["after"]["row_count"] == 9
    assert prev["after"]["missing_cell_count"] == 0
    assert prev["after"]["duplicate_rows"] == 0

    # 3. Apply cleaning -> creates NEW dataset, original preserved untouched
    apply_resp = client.post(
        f"/api/datasets/{orig_id}/cleaning-apply",
        headers=CSRF,
        json={"actions": actions, "new_name": "dirty_sales_cleaned.csv"},
    )
    assert apply_resp.status_code == 201, apply_resp.text
    cleaned_id = apply_resp.json()["dataset"]["id"]
    assert cleaned_id != orig_id
    assert apply_resp.json()["dataset"]["is_cleaned"] is True
    assert apply_resp.json()["dataset"]["parent_dataset_id"] == orig_id

    # Original still has 10 rows & 1 missing cell
    orig_detail = client.get(f"/api/datasets/{orig_id}").json()
    assert orig_detail["profile"]["row_count"] == 10
    assert orig_detail["profile"]["missing_cell_count"] == 1

    # 4. Dataset comparison
    cmp_resp = client.post(
        "/api/datasets/compare",
        headers=CSRF,
        json={
            "base_dataset_id": orig_id,
            "target_dataset_id": cleaned_id,
            "key_column": "id",
        },
    )
    assert cmp_resp.status_code == 200, cmp_resp.text
    cmp_data = cmp_resp.json()["comparison"]
    assert cmp_data["summary"]["base_rows"] == 10
    assert cmp_data["summary"]["target_rows"] == 9
    assert cmp_data["summary"]["changed_row_count"] >= 1
    assert len(cmp_data["stat_shifts"]) >= 1

    # 5. Interactive visual exploration
    exp_resp = client.post(
        f"/api/datasets/{cleaned_id}/explore",
        headers=CSRF,
        json={
            "chart_type": "bar",
            "x_column": "region",
            "y_column": "amount",
            "aggregation": "sum",
            "filters": [{"column": "region", "operator": "not_empty", "value": ""}],
        },
    )
    assert exp_resp.status_code == 200, exp_resp.text
    assert exp_resp.json()["exploration"]["filtered_row_count"] == 9
    assert len(exp_resp.json()["exploration"]["points"]) >= 3


def test_projects_history_privacy_reports_and_hardened_sandbox(client: TestClient):
    _setup_admin(client)
    client.post("/api/auth/logout", headers=CSRF)
    _register_user(client, "owner@local.test")

    ds_id = client.post("/api/datasets/sample", headers=CSRF).json()["dataset"]["id"]

    # Create project
    proj_resp = client.post(
        "/api/projects",
        headers=CSRF,
        json={
            "name": "Q1 Sales Project",
            "description": "Quarterly review",
            "dataset_id": ds_id,
            "notes": "Initial review notes",
        },
    )
    assert proj_resp.status_code == 201, proj_resp.text
    proj_id = proj_resp.json()["project"]["id"]

    # Local-only mode + sample_rows=0 skips Ollama intentionally
    ask_resp = client.post(
        "/api/analysis/ask",
        headers=CSRF,
        json={
            "dataset_id": ds_id,
            "question": "Give me an overview",
            "local_only": True,
            "sample_rows": 0,
            "project_id": proj_id,
        },
    )
    assert ask_resp.status_code == 200, ask_resp.text
    ask_item = ask_resp.json()["analysis"]
    assert ask_item["source"] == "local_summary"
    assert ask_item["used_sample_rows"] == 0
    assert ask_item["project_id"] == proj_id
    assert "Local-only mode" in (ask_item["ollama_notice"] or "")

    # Rename, tag, and search history
    patch_hist = client.patch(
        f"/api/analysis/{ask_item['id']}",
        headers=CSRF,
        json={"title": "Q1 Overview Summary", "tags": ["q1", "sales"]},
    )
    assert patch_hist.status_code == 200
    assert patch_hist.json()["analysis"]["title"] == "Q1 Overview Summary"
    assert patch_hist.json()["analysis"]["tags"] == ["q1", "sales"]

    search_resp = client.get("/api/analysis/history?q=Overview&tag=q1")
    assert search_resp.status_code == 200
    assert len(search_resp.json()["history"]) == 1

    # Export HTML & PDF reports
    html_rep = client.post(
        "/api/reports/export",
        headers=CSRF,
        json={
            "title": "Q1 Sales Report",
            "format": "html",
            "project_id": proj_id,
            "analysis_ids": [ask_item["id"]],
            "include_charts": True,
        },
    )
    assert html_rep.status_code == 200
    assert "Q1 Sales Report" in html_rep.text
    assert "quarterly_sales_sample.csv" in html_rep.text

    pdf_rep = client.post(
        "/api/reports/export",
        headers=CSRF,
        json={
            "title": "Q1 Sales Report",
            "format": "pdf",
            "project_id": proj_id,
            "analysis_ids": [ask_item["id"]],
        },
    )
    assert pdf_rep.status_code == 200
    assert pdf_rep.content.startswith(b"%PDF")

    # Owner isolation: another user cannot access owner's project or export their data
    client.post("/api/auth/logout", headers=CSRF)
    _register_user(client, "other@local.test", name="Other User")
    assert client.get(f"/api/projects/{proj_id}").status_code == 404
    assert (
        client.post(
            "/api/reports/export",
            headers=CSRF,
            json={"title": "Steal", "format": "html", "project_id": proj_id},
        ).status_code
        == 404
    )

    # Hardened sandbox blocks socket network and host open()
    other_ds = client.post("/api/datasets/sample", headers=CSRF).json()["dataset"]["id"]
    net_block = client.post(
        "/api/analysis/run-code",
        headers=CSRF,
        json={"dataset_id": other_ds, "code": "import socket\nsocket.socket()"},
    )
    assert net_block.status_code == 400
    open_block = client.post(
        "/api/analysis/run-code",
        headers=CSRF,
        json={"dataset_id": other_ds, "code": "open('x.txt', 'r')"},
    )
    assert open_block.status_code == 400

