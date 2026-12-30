"""Local, temporary service. Fixed workload, no target URL arguments or paid model calls."""

import asyncio
import json
import socket
import statistics
import sys
from pathlib import Path
from tempfile import TemporaryDirectory
from time import perf_counter

import httpx
import uvicorn

from app.config import Config
from app.main import create_app


async def run(samples):
    with TemporaryDirectory() as folder, socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        url = f"http://127.0.0.1:{sock.getsockname()[1]}"
        cfg = Config(data=Path(folder), key="", seed=True, secure=False, hosts=("127.0.0.1",))
        server = uvicorn.Server(
            uvicorn.Config(
                create_app(cfg), access_log=False, log_level="warning", ws="none", proxy_headers=False
            )
        )
        task = asyncio.create_task(server.serve(sockets=[sock]))
        try:
            while not server.started:
                if task.done():
                    raise RuntimeError("test server stopped")
                await asyncio.sleep(0.03)

            async def worker(client, j, results):
                for n in range(20):
                    q, key, needle = samples[(n + j) % 20]
                    start = perf_counter()
                    r = await client.post("/api/ask", json={"question": q, "use_ai": False})
                    elapsed = (perf_counter() - start) * 1000
                    r.raise_for_status()
                    events = [json.loads(x) for x in r.text.splitlines()]
                    ok = events[-1]["type"] == "done" and (
                        (key and needle in events[1]["text"])
                        or (not key and events[-1]["mode"] == "refused")
                    )
                    results.append((elapsed, bool(ok)))

            summary = []
            for k in [1, 4, 8]:
                results = []
                clients = [
                    httpx.AsyncClient(
                        base_url=url, timeout=30, headers={"X-Campus": "1"}, trust_env=False
                    )
                    for _ in range(k)
                ]
                try:
                    for c in clients:
                        (await c.post("/api/guest")).raise_for_status()
                        (
                            await c.post("/api/ask", json={"question": "毕业论文关键词"})
                        ).raise_for_status()
                    start = perf_counter()
                    await asyncio.gather(*(worker(c, j, results) for j, c in enumerate(clients)))
                    sec = perf_counter() - start
                    times = [x[0] for x in results]
                    summary.append(
                        {
                            "workers": k,
                            "n": len(results),
                            "correct": sum(x[1] for x in results),
                            "mean_ms": round(statistics.mean(times), 2),
                            "p50_ms": round(statistics.median(times), 2),
                            "p95_ms": round(
                                statistics.quantiles(times, n=100, method="inclusive")[94], 2
                            ),
                            "max_ms": round(max(times), 2),
                            "rps": round(len(results) / sec, 2),
                        }
                    )
                finally:
                    for c in clients:
                        await c.aclose()
            print(summary)
            if any(x["n"] != x["correct"] for x in summary):
                sys.exit(1)
            return summary
        finally:
            server.should_exit = True
            await task


if __name__ == "__main__":
    samples = json.loads(Path("app/examples.json").read_text("utf8"))
    summary = asyncio.run(run(samples))
    Path("results").mkdir(exist_ok=True)
    Path("results/load.json").write_text(json.dumps(summary, indent=2), encoding="utf8")
