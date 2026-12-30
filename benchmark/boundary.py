"""Verify API input boundaries using an isolated SQLite database, never a running instance."""

import json
import tempfile
from pathlib import Path

from starlette.testclient import TestClient

from app.config import Config
from app.main import create_app


def run():
    checks = []

    def check(client, group, value, want, path, body):
        result = client.post("/api/" + path, json=body)
        ok = result.status_code == want
        if path == "ask" and want == 200:
            ok = ok and json.loads(result.text.splitlines()[-1])["type"] == "done"
        checks.append(
            dict(group=group, length=value, expected=want, actual=result.status_code, passed=ok)
        )
        if not ok:
            raise RuntimeError(checks[-1])

    with tempfile.TemporaryDirectory() as directory:
        app = create_app(
            Config(data=Path(directory), key="", seed=False, hosts=("localhost",), secure=False)
        )
        with TestClient(
            app, base_url="http://localhost", headers={"X-Campus": "1"}, client=("127.0.0.1", 5011)
        ) as cli:
            for length in (7, 8):
                check(
                    cli,
                    "setup_password",
                    length,
                    422 if length == 7 else 200,
                    "auth/setup",
                    dict(username="boundary", name="测试员", password="x" * length),
                )
            for length in (0, 1, 2, 399, 400, 401):
                check(
                    cli,
                    "question",
                    length,
                    200 if 2 <= length <= 400 else 422,
                    "ask",
                    {"question": "问" * length},
                )
            for length in (1, 2, 99, 100, 101):
                check(
                    cli,
                    "title",
                    length,
                    200 if 2 <= length <= 100 else 422,
                    "admin/documents",
                    dict(
                        title="例" * length, category_id=1, label="边界检查", text="仅供测试临时资料。"
                    ),
                )
            for length in (5, 6, 7, 239999, 240000, 240001):
                check(
                    cli,
                    "text",
                    length,
                    200 if 6 <= length <= 240000 else 422,
                    "admin/documents",
                    dict(title="限长样例", category_id=1, label="边界检查", text="文" * length),
                )
    target = Path("results/boundaries.json")
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(checks, indent=2) + "\n", encoding="utf8")
    print(f"{len(checks)} checks passed")
    return checks


if __name__ == "__main__":
    run()
