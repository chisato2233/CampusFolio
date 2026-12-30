"""Untrusted sources are converted to plain text before publication."""

import io
import re
from dataclasses import dataclass
from urllib.parse import urlsplit
from zipfile import ZipFile

import httpx
from bs4 import BeautifulSoup
from defusedxml.ElementTree import fromstring
from fastapi import HTTPException, UploadFile
from pypdf import PdfReader

from .config import MAX_CHARS, MAX_UPLOAD


@dataclass
class Parsed:
    kind: str
    content: str
    blocks: list[tuple[int | None, str]]
    pdf: bytes | None = None


def lines(raw):
    for line in raw.splitlines():
        text = re.sub(r"[\x00-\x1f\s]+", " ", line).strip()
        if text:
            yield text


def split(text, limit=280):
    """Respect paragraph/page boundaries and split long sentences with overlap."""
    while len(text) > limit:
        cut = max(text.rfind(c, limit // 2, limit) for c in "。？！；.!?;，")
        cut = cut + 1 if cut >= 0 else limit
        yield text[:cut]
        text = text[cut - min(28, limit // 4) :]
    if text:
        yield text


def parse_pages(pages, kind, pdf=None):
    blocks = []
    total = 0
    parts = []
    for page_no, raw in pages:
        total += len(raw)
        if total > MAX_CHARS:
            raise HTTPException(413, "解析文本超过 24 万字，请按章节拆分")
        paras = list(lines(raw))
        if not paras:
            continue
        parts.append("\n".join(paras))
        pending = ""
        for para in paras:
            # Merge short standalone headings, never join across PDF pages.
            is_heading = len(para) < 15 and not re.search(r"[。；！？.!?]$", para)
            if pending and len(pending) + len(para) > 270:
                blocks.append((page_no, pending.strip()))
                pending = ""
            if is_heading and len(pending) < 75:
                pending += para + " "
                continue
            blocks.extend((page_no, t) for t in split(pending + para))
            pending = ""
        if pending:
            blocks.append((page_no, pending.strip()))
        if len(blocks) > 4000:
            raise HTTPException(413, "片段数超过 4000，请拆分文档")
    if not blocks or len("".join(parts)) < 6:
        raise HTTPException(422, "未提取到足够文字。扫描件请先做 OCR，再导入可复制的文本")
    return Parsed(kind, "\n\n".join(parts), blocks, pdf)


def parse_text(text, kind="手工录入"):
    return parse_pages([(None, text)], kind)


def docx_text(raw):
    with ZipFile(io.BytesIO(raw)) as z:
        info = z.getinfo("word/document.xml")
        if info.file_size > 20 * 1024 * 1024 or len(z.infolist()) > 3000:
            raise HTTPException(413, "Word 文档解压后过大")
        root = fromstring(z.read(info))
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    return "\n".join("".join(t.text or "" for t in p.iter(ns + "t")) for p in root.iter(ns + "p"))


def read_file(name, raw):
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "单个文件最大 10 MB")
    suffix = name.lower().rsplit(".", 1)[-1]
    try:
        if suffix == "pdf":
            reader = PdfReader(io.BytesIO(raw))
            if reader.is_encrypted:
                raise HTTPException(422, "请先解除 PDF 打开密码再上传")
            if len(reader.pages) > 300:
                raise HTTPException(413, "PDF 上限为 300 页")

            def pages():
                for i, p in enumerate(reader.pages, 1):
                    # Prefer joining typeset lines within a paragraph.
                    txt = p.extract_text()
                    yield (
                        i,
                        re.sub(
                            r"(?<![。；！？：\n])\n(?!第.{1,6}条|[一二三四五六七八九十]+、)", "", txt
                        ),
                    )

            return parse_pages(pages(), "PDF", raw)
        if suffix == "docx":
            return parse_text(docx_text(raw), "Word")
        if suffix in {"txt", "md"}:
            if b"\0" in raw:
                raise ValueError
            try:
                content = raw.decode("utf-8-sig")
            except UnicodeDecodeError:
                content = raw.decode("gb18030")
            return parse_text(content, suffix.upper())
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "文件无法解析，请检查格式和内容后重试") from exc
    raise HTTPException(415, "支持 PDF、DOCX、TXT 和 MD，请将旧版 DOC 另存为 DOCX")


def parse_upload(file: UploadFile):
    return read_file(file.filename or "", file.file.read(MAX_UPLOAD + 1))


def checked_url(url, hosts=None):
    try:
        u = urlsplit(url)
        if (
            u.scheme != "https"
            or not u.hostname
            or u.username is not None
            or u.password is not None
            or u.port not in (None, 443)
            or re.search(r"[\s\\\x00-\x1f]", url)
            or len(url) > 800
            or not re.fullmatch(r"[a-z0-9.-]+", u.hostname)
            or (hosts is not None and u.hostname not in hosts)
        ):
            raise ValueError
    except ValueError as exc:
        raise HTTPException(422, "只支持指定站点的公开 HTTPS 地址，请检查网址") from exc
    return url


def extract_article(raw: bytes):
    soup = BeautifulSoup(raw, "html.parser")
    for el in soup.select(
        "script,style,iframe,nav,header,footer,form,noscript,svg,object,button,[hidden]"
    ):
        el.decompose()
    title = soup.select_one("h1,.cb-content-head h2,title")
    body = next(
        (
            soup.select_one(q)
            for q in [
                "#vsb_content",
                ".content_box",
                ".cb-content-text",
                "article",
                "main",
                ".article-content",
            ]
            if soup.select_one(q)
        ),
        None,
    )
    if not body:
        raise HTTPException(422, "未定位到正文区域，请复制正文或下载附件上传")
    texts = [
        p.get_text("", strip=True)
        for p in body.select("p,li,h2,h3,tr")
        if not p.find_parent(["tr", "li"])
    ]
    text = "\n".join(texts) if any(texts) else body.get_text("\n", strip=True)
    if len(text.strip()) < 45 or ("无法预览" in text and len(text) < 250):
        raise HTTPException(422, "页面正文太短或只有附件，请下载后上传文件")
    return {
        "title": title.get_text(strip=True).split(" - ")[0][:90] if title else "",
        "text": parse_text(text, "官网网页").content,
    }


def fetch_article(url, hosts):
    checked_url(url, hosts)
    try:
        with httpx.stream(
            "GET",
            url,
            timeout=12,
            follow_redirects=False,
            trust_env=False,
            headers={
                "User-Agent": "CampusFolio/1.0 (academic policy reader)",
                "Accept-Encoding": "identity",
            },
        ) as resp:
            if (
                resp.status_code != 200
                or "text/html" not in resp.headers.get("content-type", "").lower()
            ):
                raise HTTPException(422, "仅支持直接返回正文的 HTML 页面，附件请下载后上传")
            data = bytearray()
            for b in resp.iter_bytes():
                data.extend(b)
                if len(data) > 2500000:
                    raise HTTPException(413, "网页过大，请手动粘贴正文")
        return extract_article(bytes(data))
    except (httpx.HTTPError, OSError) as exc:
        raise HTTPException(502, "官网暂时无法访问，可以手动粘贴正文") from exc
