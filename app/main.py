from contextlib import asynccontextmanager
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import auth, chat, documents, insights
from .config import MAX_UPLOAD, Config
from .db import Database
from .retrieval import Cache


def create_app(config: Config | None = None, transport=None):
    cfg = config or Config()

    @asynccontextmanager
    async def lifespan(app):
        app.state.db.init(cfg.seed)
        yield

    app = FastAPI(
        title="章阅 CampusFolio", version="1.0.0", lifespan=lifespan, docs_url=None, redoc_url=None
    )
    state = app.state
    state.config = cfg
    state.db = Database(Path(cfg.data) / "campus.db")
    state.rate = auth.Rate()
    state.cache = Cache()
    state.key = cfg.key
    state.transport = transport

    @app.middleware("http")
    async def security(request: Request, call_next):
        if request.method not in {"GET", "HEAD", "OPTIONS"}:
            try:
                if int(request.headers.get("content-length", "0")) > MAX_UPLOAD + 80000:
                    return JSONResponse({"detail": "请求过大，文件最大 10 MB"}, 413)
                origin = request.headers.get("origin")
                if (
                    origin
                    and urlsplit(origin).netloc.lower() != request.headers.get("host", "").lower()
                    or request.headers.get("X-Campus") != "1"
                ):
                    return JSONResponse({"detail": "请求来源不匹配"}, 403)
            except ValueError:
                return JSONResponse({"detail": "请求头不符合要求"}, 400)
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers.setdefault(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'",
        )
        if not request.url.path.startswith("/assets/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=list(cfg.hosts))

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        loc = exc.errors()[0].get("loc", [""])[-1]
        help_text = {
            "username": "账号需为 3–32 位字母、数字、点、短横线或下划线",
            "password": "密码请使用 8–128 个字符",
            "name": "请检查名称长度",
            "question": "问题长度需为 2–400 字",
            "text": "请提供 6 至 24 万字的内容",
            "title": "请检查标题长度",
            "label": "版本名称需为 1–50 字",
            "new": "新密码请使用 8–128 个字符",
        }
        return JSONResponse({"detail": help_text.get(loc, "字段不符合要求，请检查后重试")}, 422)

    @app.get("/api/health")
    def health():
        return {"status": "ok", "version": app.version}

    for module in (auth, documents, chat, insights):
        app.include_router(module.router)
    if cfg.ui.exists():
        app.mount("/assets", StaticFiles(directory=cfg.ui / "assets"), name="assets")

        @app.get("/")
        def home():
            return FileResponse(cfg.ui / "index.html")

        @app.get("/icon.svg")
        def icon():
            return FileResponse(cfg.ui / "icon.svg")

    return app
