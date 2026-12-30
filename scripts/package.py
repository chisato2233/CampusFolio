import importlib.metadata as md
import re
import shutil
import ssl
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

out = Path("dist")
dist = Path("dist/CampusFolio")
if not dist.is_dir() or any(
    (dist / name).exists() for name in ("data", ".env", "private", "admin.local.json")
):
    raise RuntimeError("Package only a clean build, never runtime data or keys.")
# Some Python distributions load a public certificate rejection list from
# beside ssl.py. Keep that policy intact in the frozen runtime as well.
reject = Path(ssl.__file__).with_name("codex-rejected-cas.pem")
if reject.is_file():
    contents = reject.read_bytes()
    if not contents.startswith(b"-----BEGIN TRUSTED CERTIFICATE-----") or b"PRIVATE KEY" in contents:
        raise ValueError("Invalid public rejection list")
    shutil.copyfile(reject, dist / "_internal" / reject.name)

dist.joinpath("使用前请读.txt").write_text(
    """章阅 CampusFolio 1.0 · Windows x64 免安装版

01  请先完整解压到有写入权限的目录。请保留 _internal 文件夹。
02  双击 CampusFolio.exe，保持服务窗口打开。浏览器会打开 http://127.0.0.1:8765 。
03  访客可直接查询 16 份公开制度要点。右上角「初始化管理员」用于首次创建后台账号，请妥善保存密码。
04  点击「管理工作台 → 知识库 → 添加资料」，可上传 PDF、DOCX、TXT、MD，或导入白名单内的公开网页。批量上传时以文件名为标题。
05  本地默认只做资料检索。可在本机用管理员头像 → DeepSeek API 配置输入临时密钥，也可以在 exe 同目录复制 .env.example 为 .env，填写 DEEPSEEK_API_KEY 后重新启动。切勿公开密钥。
06  登录后点击输入框左下角「资料检索」，确认同意后开启生成。只会向 DeepSeek 发送问题、追问上下文及相关公开片段。模型调用可能产生费用。缺少密钥、访客或涉及非公开证据时展示摘录。
07  示例问题：图书馆可以借多少本书？然后追问：那可以续借多久？点击数字引用查看具体片段。演示拒答可问“明天会下雨吗？”。
08  退出请在服务窗口按 Ctrl+C。停止后备份整个 data 目录。重装时保留 data 与 .env，切勿把运行数据放到公开仓库。
09  默认仅本机访问。手机访问须另行配置可信网络及 HTTPS。管理员可以复核问答，不要输入个人隐私。请勿将开发服务直接开放到公网。
10  如端口被占用，先检查是否已启动，或在 .env 中修改 CAMPUS_PORT，重启后以窗口给出的网址为准。若浏览器未自动打开，手动复制地址访问。

11  在首页点左上角「章阅」可重播入场动画。划过无限环可让书页起伏，拖动旋转，点击切换形态。点「开始聊天」或按 / 提问。发送首条消息前可按 Esc 收起并保留草稿。右上角可切换外观或暂停动效。
12  管理员与学生共用登录入口。首次设置后可注册学生账号。访客对话在登录或注册后清除。请勿在多人共用的电脑上保留登录状态。

本软件未作数字签名，不属于学校官方服务。系统内置资料均为公开来源的整理要点，不能替代校方正式文件。
公开源码及测试说明：https://github.com/chisato2233/CampusFolio
""",
    encoding="utf-8-sig",
)
lines = ["CampusFolio / third-party software notices", ""]
for row in Path("requirements.txt").read_text().splitlines() + ["pyinstaller"]:
    if not row.strip():
        continue
    name = row.split("==")[0].split("[")[0]
    pkg = md.distribution(name)
    lines.append("\n---- " + name + " " + pkg.version + " ----")
    for f in pkg.files or []:
        if re.search(r"(LICENSE|COPYING|NOTICE)", f.name, re.I) and f.suffix.lower() in [
            "",
            ".txt",
            ".rst",
            ".md",
        ]:
            lines.append(f.locate().read_text("utf8", errors="replace"))
for name in ["react", "react-dom", "lucide-react", "scheduler"]:
    pkg = Path("ui/node_modules") / name
    lines.append("\n---- " + name + " ----")
    for f in pkg.glob("LICENSE*"):
        lines.append(f.read_text(encoding="utf8"))
license = Path(sys.base_prefix) / "LICENSE.txt"
if license.exists():
    lines.append(license.read_text("utf8", errors="replace"))
dist.joinpath("THIRD_PARTY_NOTICES.txt").write_text("\n".join(lines), "utf8")
dest = out / "CampusFolio-Windows-x64.zip"
with ZipFile(dest, "w", compression=ZIP_DEFLATED, compresslevel=6) as z:
    for f in sorted(dist.rglob("*")):
        if f.is_file():
            if (
                f.suffix.lower() in {".db", ".log", ".sqlite", ".key"}
                or (
                    f.suffix.lower() == ".pem"
                    and f != dist / "_internal" / "certifi" / "cacert.pem"
                    and not (reject.is_file() and f == dist / "_internal" / reject.name)
                )
                or f.name in {".env", "admin.local.json"}
                or f.name.endswith((".local", ".db-wal", ".db-shm"))
                or "private" in f.relative_to(dist).parts
                or f.is_symlink()
            ):
                raise ValueError("Unexpected file: " + str(f))
            z.write(f, f.relative_to(dist.parent).as_posix())
print(dest, dest.stat().st_size)
with ZipFile(dest) as z:
    needed = [
        "CampusFolio/CampusFolio.exe",
        "CampusFolio/_internal/app/samples.json",
        "CampusFolio/_internal/ui/dist/index.html",
        "CampusFolio/使用前请读.txt",
    ]
    print(len(z.namelist()), all(n in z.namelist() for n in needed))
    if not all(n in z.namelist() for n in needed):
        raise RuntimeError("Incomplete distribution")
