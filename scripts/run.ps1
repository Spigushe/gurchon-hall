<#
Single entry point for the monorepo tooling: install, test, crap, build, dev,
preview. Bash equivalent: scripts/run.sh <command>.

Usage:
  scripts\run.ps1 install
  scripts\run.ps1 test [-SkipFrontendE2e]
  scripts\run.ps1 crap        (unit tests under coverage + CRAP score, docs/reference/qa-crap.md)
  scripts\run.ps1 build
  scripts\run.ps1 dev [-UpdateNote] [-BackendPort <int>] [-FrontendPort <int>]
                (-UpdateNote, or --update-note: simulated "new version" popup with
                 the notes of frontend/dev/release-notes.fixture.json)
  scripts\run.ps1 preview [-SkipBuild] [-BackendPort <int>] [-PreviewPort <int>]
                (build, then back end + `vite preview`, service worker included: phone testing)
#>

param(
    [Parameter(Position = 0, Mandatory = $true)]
    [ValidateSet("install", "test", "crap", "build", "dev", "preview")]
    [string]$Command,

    [switch]$SkipFrontendE2e,

    # `preview`: serve the existing build without redoing it.
    [switch]$SkipBuild,

    # `dev`: simulated "new version" popup, with the notes of the fixture
    # (frontend/dev/release-notes.fixture.json, src/dev/updateNotesFixture.ts).
    [switch]$UpdateNote,

    [int]$BackendPort = 8000,
    [int]$FrontendPort = 5173,
    # Port of `npm run preview` (build served with its service worker, the one tested
    # on a phone): allowed in CORS by `dev` as well as `preview`.
    [int]$PreviewPort = 4173,

    # Also accepts the `--update-note` spelling, that of run.sh.
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$ExtraArgs
)

$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$backendDir = Join-Path $repoRoot "backend"
$frontendDir = Join-Path $repoRoot "frontend"

foreach ($extra in $ExtraArgs) {
    if ($extra -eq "--update-note") { $UpdateNote = $true }
    else { throw "Unknown option: $extra" }
}
if ($UpdateNote -and $Command -ne "dev") {
    throw "-UpdateNote only applies to 'dev' (the dev server has no service worker: the popup is simulated there)."
}

# Copy of the release notes fixture (dev -UpdateNote): Vite serves it at
# /release-notes.json. Ignored by git, removed as soon as it is no longer asked for,
# so that it never ends up in a build (in production, the playbook writes the real
# notes in the same place, ops/roles/react_frontend).
$publicReleaseNotes = Join-Path $frontendDir "public\release-notes.json"

function Set-UpdateNotesFixture {
    param([bool]$Enabled)
    if ($Enabled) {
        Copy-Item (Join-Path $frontendDir "dev\release-notes.fixture.json") $publicReleaseNotes -Force
        Write-Host "Release notes fixture copied to frontend/public/release-notes.json." -ForegroundColor DarkGray
    } elseif (Test-Path $publicReleaseNotes) {
        Remove-Item $publicReleaseNotes -Force
        Write-Host "frontend/public/release-notes.json removed (copy of the fixture)." -ForegroundColor DarkGray
    }
}

function Invoke-Step {
    param([string]$Description, [scriptblock]$Action)
    Write-Host ""
    Write-Host "== $Description ==" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0) {
        throw "Failed: $Description"
    }
}

function Test-NpmScript {
    param([string]$Name)
    $pkgPath = Join-Path $frontendDir "package.json"
    $pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
    if (-not $pkg.scripts) { return $false }
    return [bool]($pkg.scripts.PSObject.Properties.Name -contains $Name)
}

function Invoke-InstallCommand {
    Invoke-Step "Backend: install (uv sync --extra dev)" {
        Push-Location $backendDir
        try { uv sync --extra dev } finally { Pop-Location }
    }

    Invoke-Step "Frontend: install (npm ci)" {
        Push-Location $frontendDir
        try {
            if (Test-Path "package-lock.json") { npm ci } else { npm install }
        } finally { Pop-Location }
    }

    Write-Host ""
    Write-Host "Install done. See README.md to start development (scripts\run.ps1 dev), the tests (scripts\run.ps1 test) or the build (scripts\run.ps1 build)." -ForegroundColor Green
}

function Invoke-TestCommand {
    if (-not (Test-Path (Join-Path $backendDir ".venv"))) {
        throw "backend venv not found in backend/.venv (run scripts\run.ps1 install first)"
    }
    if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
        throw "node_modules not found in frontend/ (run scripts\run.ps1 install first)"
    }

    Invoke-Step "Backend: lint (ruff check)" {
        Push-Location $backendDir
        try { uv run ruff check . } finally { Pop-Location }
    }

    # pytest runs under coverage for the CRAP score (docs/reference/qa-crap.md),
    # checked right after the suite.
    Invoke-BackendCrap

    Invoke-Step "Backend: OpenAPI contract up to date (export --check)" {
        Push-Location $backendDir
        try { uv run python scripts/export_openapi.py --check } finally { Pop-Location }
    }

    Invoke-Step "Documentation: relative links and docs/... paths exist" {
        node (Join-Path $repoRoot "scripts\check-docs-links.mjs")
    }

    Invoke-Step "Frontend: lint (eslint)" {
        Push-Location $frontendDir
        try { npm run lint } finally { Pop-Location }
    }
    Invoke-Step "Frontend: CSS lint (stylelint)" {
        Push-Location $frontendDir
        try { npm run lint:css } finally { Pop-Location }
    }
    Invoke-Step "Frontend: CSS format (prettier --check)" {
        Push-Location $frontendDir
        try { npm run format:css:check } finally { Pop-Location }
    }
    # vitest and Playwright transpile without checking types: tsconfig.test.json
    # covers tests/ (Lot 12, E).
    Invoke-Step "Frontend: types of the tests (tsc -p tsconfig.test.json)" {
        Push-Location $frontendDir
        try { npm run typecheck:tests } finally { Pop-Location }
    }

    if (Test-NpmScript "test") {
        Invoke-FrontendCrap
    } else {
        Write-Warning "frontend/package.json has no 'test' script (vitest) yet: step skipped."
    }

    if (-not $SkipFrontendE2e) {
        if (Test-NpmScript "test:e2e") {
            Invoke-Step "Frontend: e2e tests (npm run test:e2e)" {
                Push-Location $frontendDir
                try { npm run test:e2e } finally { Pop-Location }
            }
            # Overflow has its own two Playwright projects, outside test:e2e (D38).
            Invoke-Step "Frontend: overflow check (npm run test:overflow)" {
                Push-Location $frontendDir
                try { npm run test:overflow } finally { Pop-Location }
            }
        } else {
            Write-Warning "frontend/package.json has no 'test:e2e' script (Playwright) yet: step skipped."
        }
    }

    Write-Host ""
    Write-Host "Tests done." -ForegroundColor Green
}

function Invoke-BackendCrap {
    Invoke-Step "Backend: pytest under coverage (coverage run -m pytest)" {
        Push-Location $backendDir
        try { uv run coverage run -m pytest } finally { Pop-Location }
    }

    Invoke-Step "Backend: coverage report (coverage json)" {
        Push-Location $backendDir
        try { uv run coverage json -q } finally { Pop-Location }
    }

    Invoke-Step "Backend: CRAP score (scripts/crap_report.py)" {
        Push-Location $backendDir
        try { uv run python scripts/crap_report.py } finally { Pop-Location }
    }
}

function Invoke-FrontendCrap {
    Invoke-Step "Frontend: unit tests under coverage (npm run test:coverage)" {
        Push-Location $frontendDir
        try { npm run test:coverage } finally { Pop-Location }
    }

    Invoke-Step "Frontend: CRAP score (npm run crap)" {
        Push-Location $frontendDir
        try { npm run crap } finally { Pop-Location }
    }
}

function Invoke-CrapCommand {
    if (-not (Test-Path (Join-Path $backendDir ".venv"))) {
        throw "backend venv not found in backend/.venv (run scripts\run.ps1 install first)"
    }
    if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
        throw "node_modules not found in frontend/ (run scripts\run.ps1 install first)"
    }

    Invoke-BackendCrap
    Invoke-FrontendCrap

    Write-Host ""
    Write-Host "CRAP score checked (baselines in docs/qa-baselines/crap/)." -ForegroundColor Green
}

function Invoke-BuildCommand {
    $backendPython = Join-Path $backendDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $backendPython)) {
        throw "backend venv not found: $backendPython (run scripts\run.ps1 install first)"
    }
    if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
        throw "node_modules not found in frontend/ (run scripts\run.ps1 install first)"
    }

    Invoke-Step "Backend: import check" {
        Push-Location $backendDir
        try { & $backendPython -c "import app; print(f'app imports OK, version {app.__version__}')" } finally { Pop-Location }
    }

    Set-UpdateNotesFixture $false
    Invoke-Step "Frontend: build (npm run build)" {
        Push-Location $frontendDir
        try { npm run build } finally { Pop-Location }
    }

    Invoke-Step "PWA: installability of the build" {
        node (Join-Path $repoRoot "scripts\check-pwa-installability.mjs")
    }

    Write-Host ""
    Write-Host "Build done (frontend/dist ready to be served)." -ForegroundColor Green
}

function Get-LanIp {
    # Finds a local IP (Wi-Fi/Ethernet), leaving out loopback and virtual adapters.
    Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object {
            $_.IPAddress -ne "127.0.0.1" -and
            $_.PrefixOrigin -ne "WellKnown" -and
            $_.InterfaceAlias -notmatch "Loopback|vEthernet|WSL|Virtual"
        } |
        Select-Object -First 1 -ExpandProperty IPAddress
}

# Starts the back end and a front end (Vite dev server, or build served by `vite
# preview`) in two windows, with CORS and the cookie set up for access over the local
# network.
function Start-Servers {
    param(
        [ValidateSet("dev", "preview")] [string]$Mode
    )

    $backendPython = Join-Path $backendDir ".venv\Scripts\python.exe"
    if (-not (Test-Path $backendPython)) {
        throw "backend venv not found: $backendPython (run scripts\run.ps1 install first)"
    }
    if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
        throw "node_modules not found in frontend/ (run scripts\run.ps1 install first)"
    }

    Set-UpdateNotesFixture ($Mode -eq "dev" -and $UpdateNote)

    $lanIp = Get-LanIp
    if (-not $lanIp) {
        Write-Warning "No local network IP found: only localhost access will be shown and allowed in CORS."
    }

    if ($Mode -eq "preview") {
        # The build freezes VITE_API_BASE_URL (frontend/.env.local for phone access):
        # an IP changed by DHCP would give a front end calling an API that is not there.
        $envLocal = Join-Path $frontendDir ".env.local"
        if ($lanIp -and (Test-Path $envLocal) -and -not (Select-String -Path $envLocal -Pattern ([regex]::Escape($lanIp)) -Quiet)) {
            Write-Warning "frontend/.env.local does not mention the IP ${lanIp}: VITE_API_BASE_URL may be out of date."
        }
        if ($SkipBuild) {
            if (-not (Test-Path (Join-Path $frontendDir "dist"))) {
                throw "frontend/dist not found: run again without -SkipBuild"
            }
        } else {
            Invoke-Step "Frontend: build (npm run build)" {
                Push-Location $frontendDir
                try { npm run build } finally { Pop-Location }
            }
        }
    }

    # Two origins per host, whatever the mode: the Vite dev server and
    # `npm run preview` (the build, the only one with the service worker, hence the one checked on a
    # phone).
    $corsHosts = @("localhost", "127.0.0.1")
    if ($lanIp) {
        $corsHosts += $lanIp
    }
    $corsOrigins = foreach ($corsHost in $corsHosts) {
        foreach ($port in @($FrontendPort, $PreviewPort)) {
            "http://${corsHost}:${port}"
        }
    }
    $env:BACKEND_CORS_ORIGINS = ($corsOrigins -join ",")

    # Over http://, the browser only keeps a Secure cookie for localhost: from
    # http://<lan-ip> (phone), sign-in answers 200 but the session is lost and
    # everything else returns 401. On the local network, the cookie goes without
    # Secure, unless the variable is already set.
    if ($lanIp -and -not $env:SESSION_COOKIE_SECURE) {
        $env:SESSION_COOKIE_SECURE = "false"
    }

    # API logs (Lot 12, A5): one readable line rather than JSON in development,
    # unless the variable is already set. uvicorn's access logs are off
    # (--no-access-log): the API already writes one line per request.
    if (-not $env:LOG_FORMAT) {
        $env:LOG_FORMAT = "text"
    }

    if ($Mode -eq "preview") {
        $frontLabel = "Frontend (preview)"
        $frontPort = $PreviewPort
        $frontCommand = "npm run preview -- --host 0.0.0.0 --port $PreviewPort --strictPort"
    } else {
        $frontLabel = "Frontend (Vite)   "
        $frontPort = $FrontendPort
        $frontCommand = "npm run dev -- --host 0.0.0.0 --port $FrontendPort"
        if ($UpdateNote) {
            # Set in the front end window only: the current session keeps nothing of it.
            $frontCommand = "`$env:VITE_UPDATE_NOTES_FIXTURE = '1'; $frontCommand"
        }
    }

    Write-Host ""
    Write-Host "Backend  (FastAPI) : http://localhost:$BackendPort" -ForegroundColor Cyan
    if ($lanIp) {
        Write-Host "                     http://${lanIp}:${BackendPort}  (Wi-Fi network)" -ForegroundColor Cyan
    }
    Write-Host "$frontLabel : http://localhost:$frontPort" -ForegroundColor Green
    if ($lanIp) {
        Write-Host "                     http://${lanIp}:${frontPort}  (Wi-Fi network, e.g. phone)" -ForegroundColor Green
    }
    Write-Host "CORS               : $($env:BACKEND_CORS_ORIGINS)" -ForegroundColor DarkGray
    if ($Mode -eq "dev" -and $UpdateNote) {
        Write-Host "Update popup: simulated, once signed in (notes: frontend/dev/release-notes.fixture.json)." -ForegroundColor Magenta
        Write-Host "              'Update' reloads the tab without the popup; a new tab opens it again." -ForegroundColor Magenta
    }
    Write-Host ""
    Write-Host "Two windows will open. Close them (or press Ctrl+C in them) to stop." -ForegroundColor Yellow
    Write-Host ""

    Start-Process powershell -ArgumentList @(
        "-NoExit", "-Command",
        "cd '$backendDir'; & '$backendPython' -m uvicorn app.main:app --reload --no-access-log --host 0.0.0.0 --port $BackendPort"
    )

    Start-Process powershell -ArgumentList @(
        "-NoExit", "-Command",
        "cd '$frontendDir'; $frontCommand"
    )
}

switch ($Command) {
    "install" { Invoke-InstallCommand }
    "test"    { Invoke-TestCommand }
    "crap"    { Invoke-CrapCommand }
    "build"   { Invoke-BuildCommand }
    "dev"     { Start-Servers -Mode dev }
    "preview" { Start-Servers -Mode preview }
}
