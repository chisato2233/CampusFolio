"""CampusFolio launch entry. Bind to loopback unless explicitly configured."""

import os
import sys
import threading
import webbrowser

import uvicorn

from app.config import Config
from app.main import create_app


def main():
    config = Config()
    if not (config.ui / "index.html").exists():
        raise SystemExit("Missing frontend. Run: cd ui && npm ci && npm run build")
    url = f"http://127.0.0.1:{config.port}"
    print("CampusFolio 1.0  |  " + url, flush=True)
    print("Press Ctrl+C to stop. Data directory:", config.data, flush=True)
    if getattr(sys, "frozen", False) and os.getenv("CAMPUS_OPEN", "1") == "1":
        threading.Timer(2, webbrowser.open, args=[url]).start()
    uvicorn.run(
        create_app(config),
        host=config.host,
        port=config.port,
        proxy_headers=False,
        access_log=False,
        loop="asyncio",
        http="h11",
        ws="none",
        log_level="info",
    )


if __name__ == "__main__":
    main()
