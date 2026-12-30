$ErrorActionPreference="Stop"
Set-Location (Split-Path -Parent $PSScriptRoot)
$target=Join-Path (Get-Location) "dist\CampusFolio"
if (@("data", ".env", "private", "admin.local.json") | Where-Object {Test-Path -LiteralPath (Join-Path $target $_)}) {
    throw "Build output contains application data or local credentials. Preserve it in a different directory before packaging."
}
$python=Join-Path (Get-Location) ".venv\Scripts\python.exe"
if (!(Test-Path $python)) {throw "Create a Python 3.12 venv and install requirements-dev.txt first."}
Push-Location ui
try {
    npm.cmd ci
    if($LASTEXITCODE){throw "npm ci failed"}
    npm.cmd run build
    if($LASTEXITCODE){throw "Frontend build failed"}
} finally {Pop-Location}
& $python -m PyInstaller --noconfirm --clean --onedir --name CampusFolio --add-data "ui/dist;ui/dist" --add-data "app/schema.sql;app" --add-data "app/samples.json;app" --add-data "app/examples.json;app" --collect-all pwdlib --collect-all argon2 --collect-all _argon2_cffi_bindings --hidden-import uvicorn.loops.asyncio --hidden-import uvicorn.protocols.http.h11_impl --hidden-import uvicorn.lifespan.on run.py
if($LASTEXITCODE){throw "Python packaging failed"}
Copy-Item -LiteralPath .env.example -Destination dist\CampusFolio\.env.example

& $python scripts\package.py
if ($LASTEXITCODE){throw "ZIP packaging failed"}
