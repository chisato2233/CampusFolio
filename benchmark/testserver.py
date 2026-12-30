"""Loopback-only process for UI tests. End of stdin triggers graceful shutdown."""

import os
import sys
import threading
from pathlib import Path
from tempfile import TemporaryDirectory

import uvicorn

from app.config import Config
from app.main import create_app


def serve():
    with TemporaryDirectory(prefix="folio-test-") as folder:
        cfg = Config(
            data=Path(folder), key="", secure=False, host="127.0.0.1", hosts=("127.0.0.1",), seed=True
        )
        server = uvicorn.Server(
            uvicorn.Config(
                create_app(cfg),
                host=cfg.host,
                port=int(os.environ["CAMPUS_PORT"]),
                access_log=False,
                log_level="warning",
                ws="none",
                proxy_headers=False,
            )
        )

        def stop():
            sys.stdin.buffer.read(1)
            server.should_exit = True

        threading.Thread(target=stop, daemon=True).start()
        server.run()


if __name__ == "__main__":
    serve()
