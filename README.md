# 章阅 · CampusFolio

高校规章制度检索与问答系统。以芜湖学院公开资料为例，支持查询条款、回到引用片段、追问和反馈，管理员可维护版本、权限与评测集。独立项目，非校方服务。实际办事以学校主管部门的现行文件为准。

![桌面问答页](docs/home.png)

访客可直接查阅公开资料。点击或横滑首页的立体书可以切换推荐问题，键盘选中书本后也能用左右方向键翻页。按下 `/` 可聚焦提问框。右上角可切换深浅色、暂停动效，页面遵循系统的减少动态效果设置。

[登录入口](docs/login.png) · [手机首页](docs/mobile.png) · [深色模式](docs/night.png) · [管理工作台](docs/dashboard.png)

## 快速开始

Windows 源码运行需要 Python 3.12、Node.js 24 及 npm。首次执行需要联网安装依赖。在项目根目录双击 `start.cmd`，或按下列命令操作。应用运行时由一个 Python 服务同时提供界面和 API，无需另装数据库或本地大模型。

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Set-Location ui
npm.cmd ci
npm.cmd run build
Set-Location ..
.\.venv\Scripts\python.exe run.py
```

Linux / macOS 可将前两条改为 `python3.12 -m venv .venv`、`.venv/bin/python -m pip install -r requirements.txt`，在 ui 目录执行 `npm ci && npm run build`，回到项目根目录执行 `.venv/bin/python run.py`。

1. 在本机打开 [127.0.0.1:8765](http://127.0.0.1:8765)。访客可以直接查公开资料。首次使用点击右上角「初始化管理员」，自行设置账号与密码。无内置通用密码。请先在本机完成初始化，再考虑内网部署。
2. 试问「图书馆可以借多少本书？」，继续问「那可以续借多久？」，点击引文编号，核对资料和原始网页。
3. 在管理工作台选择「知识库 → 添加资料」。支持 PDF、DOCX、TXT、MD、手工录入和指定学校网站的公开 HTML。仅导入有权使用的材料。网页要先预览再确认，扫描版需自行 OCR。
4. 默认只做检索和摘录。要启用 DeepSeek，点击管理员头像 → DeepSeek API 配置，输入临时 Key；也可复制 `.env.example` 为 `.env` 后设置 `DEEPSEEK_API_KEY` 并重启。登录后点击输入框的「资料检索」并同意开启。密钥只交给服务端。模型请求计费，问题、追问上下文和公开证据会发送至 DeepSeek。不要输入个人敏感信息。访客、非公开证据或未配置密钥时只摘录，不调用模型。
5. Ctrl+C 停止。备份前先停止服务，复制整个 `data` 目录。迁移到新版本时保留原有数据。运行目录必须可写。

## 账号与权限

学生和管理员共用「登录 / 注册」入口，身份由服务端校验。只有本机首次设置或经其他管理员授权的账号才能管理资料。访客登录或注册后，临时对话会清除。管理工作台支持分日查看近七天提问数、查找操作记录、筛选待检查的样例，并按角色及启用状态查找成员。统计使用当前留存记录。

源码运行时也可以在首次启动服务后，在根目录另开一个终端执行以下命令，自动生成本机管理员。已经通过页面设置过账号的安装可跳过此步。

```powershell
.\.venv\Scripts\python.exe scripts\init_admin.py
```

脚本只连接本机地址，默认端口 8765，其他端口可用 `--port` 指定。账号为 `admin`，随机初始密码写入 `private/admin.local.json`。请妥善保管，切勿分享该文件。示例见 [admin.example.json](docs/admin.example.json)。重复执行不会覆盖已有管理员或凭据文件。手动改密后，初始密码文件不会同步更新。免安装包有独立的数据目录，首次启动请通过页面初始化。

## 设计与边界

- React、TypeScript、Vite 响应式界面，FastAPI 模块化后端，SQLite WAL 事务和本机进程内索引。只启动一个工作进程。
- 中文字符及双字词项、领域别名、TF-IDF 稀疏向量余弦与 BM25 融合排序。发布时将片段与稀疏词频向量写入 SQLite，按当前可见资料计算 IDF。未使用本地生成模型、稠密嵌入模型或第三方向量服务。
- 检索前按角色、部门、上架状态和有效日期筛选。版本发布、恢复、下架后更新索引。历史引用失效时隐藏原回答。
- 生成采用 DeepSeek Chat Completions 流式接口。行级检查引用编号和阿拉伯数字，无法证明全文语义正确。服务失败则回退到证据摘录。用户须自己核对原文。
- 安装时内置 16 份人工整理的公开资料要点，共 56 个片段，每份都带官网来源。仅作演示，未覆盖全部制度，未自动同步官网。设置 `CAMPUS_SEED=0` 可首次创建空库。学校文章全文、上传文件、账号、密钥、问答历史和论文材料均不纳入仓库。
- 默认只监听回环地址。页面适配手机，但需要另行配置可信局域网或 HTTPS 才能从其他设备访问。包含管理功能的开发服务不适合直接暴露到公网。

## 验证

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest -q
.\.venv\Scripts\python.exe -m benchmark.evaluate
.\.venv\Scripts\python.exe -m benchmark.load
Set-Location ui
npm.cmd test
```

上述命令使用隔离的临时库，模型测试为网络协议模拟。对真实网页的可选跨语料试验请在根目录运行 `python -m benchmark.fulltext --fetch`。该命令读取 15 篇公开的芜湖学院 HTML 文件，提取结果只保留在本机 results 目录。网页变化可能使标注失效。详见 [工程说明](docs/engineering.md) 和 [测试说明](docs/testing.md)。

### 逐题核对实验

在已安装依赖的根目录运行 python -m benchmark.review，打开生成的 results/review.html，离线查看 188 道题。可按资料组筛选、查看误放行与误拒、改变对照分数线，或打开标注对应的学校网页。运行时不连接模型。复现实验的命令与数据边界见[测试说明](docs/testing.md)。

应用默认在融合检索后核对问题里的具体事项和字段。以规则确定后另取的 4 份官网材料为例，20 道正例有 19 道在展示的前三条证据中命中，12 道应拒答问题中正确拒绝 11 道。贷款用途与贷款利率仍有混淆。该实验只评价检索证据，生成内容和真实学生满意度需另测。

## 构建 Windows 发行包

在 Windows 上按前述步骤建立 .venv 并安装开发依赖，执行 `.\scripts\build_windows.ps1`。输出为 dist 下的 CampusFolio-Windows-x64.zip，含静态资源、说明和依赖许可。解压到独立可写目录运行。打包前请确认 dist/CampusFolio 没有运行数据，脚本会阻止覆盖已存在的 data 或 .env。

## 资料来源

- [芜湖学院学生处 · 管理办法](https://www.uwh.edu.cn/xsc/regulations)
- [芜湖学院图书馆 · 读者借阅规则](https://www.uwh.edu.cn/tsg/guide/01a074b5-4471-7522-a440-b9c83dbaf748)
- [芜湖学院教务处 · 毕业设计撰写规范](https://www.uwh.edu.cn/jwc/downloads/practice/01a074b2-e66e-7df2-b944-f1b8ee1300ca)
- [DeepSeek API](https://api-docs.deepseek.com/zh-cn/)
