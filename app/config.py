"""Configuration is read from the installation, never from the current shell path."""

import os
import sys
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ASSETS = Path(__file__).resolve().parent.parent
HOME = Path(sys.executable).parent if getattr(sys, "frozen", False) else ASSETS
load_dotenv(HOME / ".env")
PROMPT_VERSION = "policy-1.0"
MAX_UPLOAD = 10 * 1024 * 1024
MAX_CHARS = 240000
SESSION_TTL = 86400 * 7


def names(key, default):
    return tuple(x.strip().lower() for x in os.getenv(key, default).split(",") if x.strip())


@dataclass(frozen=True)
class Config:
    data: Path = Path(os.getenv("CAMPUS_DATA", HOME / "data"))
    model: str = os.getenv("DEEPSEEK_MODEL", "deepseek-flash")
    key: str = os.getenv("DEEPSEEK_API_KEY", "")
    seed: bool = os.getenv("CAMPUS_SEED", "1") == "1"
    secure: bool = os.getenv("CAMPUS_COOKIE_SECURE", "0") == "1"
    hosts: tuple[str, ...] = names("CAMPUS_HOSTS", "localhost,127.0.0.1")
    import_hosts: tuple[str, ...] = names("CAMPUS_IMPORT_HOSTS", "www.uwh.edu.cn")
    port: int = int(os.getenv("CAMPUS_PORT", "8765"))
    host: str = os.getenv("CAMPUS_HOST", "127.0.0.1")
    ui: Path = ASSETS / "ui" / "dist"
