"""Create one random, installation-specific administrator on a running local service."""

import argparse
import json
import os
import secrets
import subprocess
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1]
CREDENTIALS = ROOT / "private" / "admin.local.json"


def create_admin(client: httpx.Client, path: Path) -> bool:
    state = client.get("/api/session").raise_for_status().json()
    if not state["local"]:
        raise RuntimeError("请在服务所在的电脑上运行。")
    if not state["needs_setup"]:
        return False
    if path.parent.is_symlink() or path.parent.is_junction():
        raise RuntimeError("请将 private 放在项目本地目录。")
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    data = {"username": "admin", "name": "章阅管理员", "password": secrets.token_urlsafe(18)}
    # Write exclusively before the request so even a dropped connection cannot lose the password.
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w", encoding="utf-8") as output:
        json.dump(data, output, ensure_ascii=False, indent=2)
        output.write("\n")
    try:
        user = client.post("/api/auth/setup", json=data).raise_for_status().json()
        if user.get("role") != "admin":
            raise RuntimeError("请核对本机服务和管理员状态。")
    finally:
        if client.cookies:
            client.post("/api/logout").raise_for_status()
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", default=8765, type=int)
    args = parser.parse_args()
    if (ROOT / ".git").exists() and subprocess.run(
        ["git", "check-ignore", "--quiet", "--", CREDENTIALS.relative_to(ROOT)], cwd=ROOT
    ).returncode:
        raise SystemExit("请先确认 Git 忽略 private/admin.local.json。")
    try:
        with httpx.Client(
            base_url=f"http://127.0.0.1:{args.port}",
            headers={"X-Campus": "1"},
            trust_env=False,
            timeout=10,
        ) as client:
            created = create_admin(client, CREDENTIALS)
    except FileExistsError:
        raise SystemExit("已存在本机凭据文件，请先核对。未覆盖文件或设置账号。") from None
    except (httpx.HTTPError, RuntimeError, OSError) as exc:
        raise SystemExit(f"请检查本地服务和凭据文件。{exc}") from None
    if created:
        print(f"已创建本机管理员。请妥善保管 {CREDENTIALS}，请勿上传或分享。")
    else:
        print("已经初始化，未修改任何账号或密码。")


if __name__ == "__main__":
    main()
