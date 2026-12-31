#!/usr/bin/env bash
# Single entry point for the monorepo tooling: install, test, crap, build, dev,
# preview. PowerShell equivalent: scripts/run.ps1 <command>.
#
# Usage:
#   scripts/run.sh install
#   scripts/run.sh test [--skip-frontend-e2e]
#   scripts/run.sh crap           (unit tests under coverage + CRAP score, docs/reference/qa-crap.md)
#   scripts/run.sh build
#   scripts/run.sh dev [--update-note]
#                                 (BACKEND_PORT / FRONTEND_PORT / PREVIEW_PORT in the environment change the ports;
#                                  --update-note: simulated "new version" popup with the notes of
#                                  frontend/dev/release-notes.fixture.json)
#   scripts/run.sh preview [--skip-build]
#                                 (build, then back end + `vite preview`, service worker included: phone testing)

set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
backend_dir="$repo_root/backend"
frontend_dir="$repo_root/frontend"

usage() {
    echo "Usage: $(basename "$0") <install|test|crap|build|dev|preview> [options]" >&2
    exit 1
}

subcommand="${1:-}"
[ -n "$subcommand" ] || usage
shift

step() { echo ""; echo "== $1 =="; }

# Copy of the release notes fixture (dev --update-note): Vite serves it at
# /release-notes.json. Ignored by git, removed as soon as it is no longer asked for,
# so that it never ends up in a build (in production, the playbook writes the real
# notes in the same place, ops/roles/react_frontend).
public_release_notes="$frontend_dir/public/release-notes.json"

set_update_notes_fixture() {
    if [ "$1" -eq 1 ]; then
        cp "$frontend_dir/dev/release-notes.fixture.json" "$public_release_notes"
        echo "Release notes fixture copied to frontend/public/release-notes.json."
    elif [ -f "$public_release_notes" ]; then
        rm -f "$public_release_notes"
        echo "frontend/public/release-notes.json removed (copy of the fixture)."
    fi
}

has_npm_script() {
    node -p "!!((require('$frontend_dir/package.json').scripts)||{})['$1']" 2>/dev/null
}

resolve_venv_python() {
    local candidate="$backend_dir/.venv/bin/python"
    if [ ! -x "$candidate" ]; then
        candidate="$backend_dir/.venv/Scripts/python.exe"
    fi
    echo "$candidate"
}

cmd_install() {
    step "Backend: install (uv sync --extra dev)"
    (cd "$backend_dir" && uv sync --extra dev)

    step "Frontend: install (npm ci)"
    if [ -f "$frontend_dir/package-lock.json" ]; then
        (cd "$frontend_dir" && npm ci)
    else
        (cd "$frontend_dir" && npm install)
    fi

    echo ""
    echo "Install done. See README.md to start development (scripts/run.sh dev), the tests (scripts/run.sh test) or the build (scripts/run.sh build)."
}

cmd_test() {
    local skip_e2e=0
    for arg in "$@"; do
        case "$arg" in
            --skip-frontend-e2e) skip_e2e=1 ;;
            *)
                echo "Unknown option for 'test': $arg" >&2
                usage
                ;;
        esac
    done

    if [ ! -d "$backend_dir/.venv" ]; then
        echo "backend venv not found in backend/.venv (run scripts/run.sh install first)" >&2
        exit 1
    fi
    if [ ! -d "$frontend_dir/node_modules" ]; then
        echo "node_modules not found in frontend/ (run scripts/run.sh install first)" >&2
        exit 1
    fi

    step "Backend: lint (ruff check)"
    (cd "$backend_dir" && uv run ruff check .)

    # pytest runs under coverage for the CRAP score (docs/reference/qa-crap.md),
    # checked right after the suite.
    backend_crap

    step "Backend: OpenAPI contract up to date (export --check)"
    (cd "$backend_dir" && uv run python scripts/export_openapi.py --check)

    step "Documentation: relative links and docs/... paths exist"
    node "$repo_root/scripts/check-docs-links.mjs"

    step "Frontend: lint (eslint)"
    (cd "$frontend_dir" && npm run lint)
    step "Frontend: CSS lint (stylelint)"
    (cd "$frontend_dir" && npm run lint:css)
    step "Frontend: CSS format (prettier --check)"
    (cd "$frontend_dir" && npm run format:css:check)
    # vitest and Playwright transpile without checking types: tsconfig.test.json
    # covers tests/ (Lot 12, E).
    step "Frontend: types of the tests (tsc -p tsconfig.test.json)"
    (cd "$frontend_dir" && npm run typecheck:tests)

    if [ "$(has_npm_script test)" = "true" ]; then
        frontend_crap
    else
        echo "WARNING: frontend/package.json has no 'test' script (vitest) yet: step skipped." >&2
    fi

    if [ "$skip_e2e" -eq 0 ]; then
        if [ "$(has_npm_script test:e2e)" = "true" ]; then
            step "Frontend: e2e tests (npm run test:e2e)"
            (cd "$frontend_dir" && npm run test:e2e)
            # Overflow has its own two Playwright projects, outside test:e2e (D38).
            step "Frontend: overflow check (npm run test:overflow)"
            (cd "$frontend_dir" && npm run test:overflow)
        else
            echo "WARNING: frontend/package.json has no 'test:e2e' script (Playwright) yet: step skipped." >&2
        fi
    fi

    echo ""
    echo "Tests done."
}

backend_crap() {
    step "Backend: pytest under coverage (coverage run -m pytest)"
    (cd "$backend_dir" && uv run coverage run -m pytest)

    step "Backend: CRAP score (scripts/crap_report.py)"
    (cd "$backend_dir" && uv run coverage json -q && uv run python scripts/crap_report.py)
}

frontend_crap() {
    step "Frontend: unit tests under coverage (npm run test:coverage)"
    (cd "$frontend_dir" && npm run test:coverage)

    step "Frontend: CRAP score (npm run crap)"
    (cd "$frontend_dir" && npm run crap)
}

cmd_crap() {
    if [ ! -d "$backend_dir/.venv" ] || [ ! -d "$frontend_dir/node_modules" ]; then
        echo "backend venv or node_modules not found (run scripts/run.sh install first)" >&2
        exit 1
    fi
    backend_crap
    frontend_crap

    echo ""
    echo "CRAP score checked (baselines in docs/qa-baselines/crap/)."
}

cmd_build() {
    local venv_python
    venv_python="$(resolve_venv_python)"
    if [ ! -x "$venv_python" ]; then
        echo "backend venv not found (run scripts/run.sh install first)" >&2
        exit 1
    fi
    if [ ! -d "$frontend_dir/node_modules" ]; then
        echo "node_modules not found in frontend/ (run scripts/run.sh install first)" >&2
        exit 1
    fi

    step "Backend: import check"
    (cd "$backend_dir" && "$venv_python" -c "import app; print(f'app imports OK, version {app.__version__}')")

    set_update_notes_fixture 0
    step "Frontend: build (npm run build)"
    (cd "$frontend_dir" && npm run build)

    step "PWA: installability of the build"
    node "$repo_root/scripts/check-pwa-installability.mjs"

    echo ""
    echo "Build done (frontend/dist ready to be served)."
}

# Starts the back end and a front end (Vite dev server, or build served by `vite
# preview`), with CORS and the cookie set up for access over the local network.
serve() {
    local mode="$1"
    shift
    local skip_build=0 update_note=0
    while [ $# -gt 0 ]; do
        case "$1" in
            --skip-build) skip_build=1 ;;
            --update-note) update_note=1 ;;
            *) echo "Unknown option: $1" >&2; exit 1 ;;
        esac
        shift
    done
    if [ "$update_note" -eq 1 ] && [ "$mode" != "dev" ]; then
        echo "--update-note only applies to 'dev' (the dev server has no service worker: the popup is simulated there)." >&2
        exit 1
    fi

    local venv_python
    venv_python="$(resolve_venv_python)"
    if [ ! -x "$venv_python" ]; then
        echo "backend venv not found in backend/.venv (run scripts/run.sh install first)" >&2
        exit 1
    fi
    if [ ! -d "$frontend_dir/node_modules" ]; then
        echo "node_modules not found in frontend/ (run 'npm install' in frontend/ first)" >&2
        exit 1
    fi

    local backend_port="${BACKEND_PORT:-8000}"
    local frontend_port="${FRONTEND_PORT:-5173}"
    # Port of `npm run preview` (build served with its service worker, the one tested
    # on a phone): allowed in CORS by `dev` as well as `preview`.
    local preview_port="${PREVIEW_PORT:-4173}"

    set_update_notes_fixture "$update_note"

    local lan_ip=""
    if command -v hostname >/dev/null 2>&1 && hostname -I >/dev/null 2>&1; then
        lan_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
    elif command -v ipconfig >/dev/null 2>&1 && ipconfig getifaddr en0 >/dev/null 2>&1; then
        lan_ip="$(ipconfig getifaddr en0)"
    fi

    if [ "$mode" = "preview" ]; then
        # The build freezes VITE_API_BASE_URL (frontend/.env.local for phone access):
        # an IP changed by DHCP would give a front end calling an API that is not there.
        local env_local="$frontend_dir/.env.local"
        if [ -n "$lan_ip" ] && [ -f "$env_local" ] && ! grep -qF "$lan_ip" "$env_local"; then
            echo "Warning: frontend/.env.local does not mention the IP $lan_ip, VITE_API_BASE_URL may be out of date." >&2
        fi
        if [ "$skip_build" -eq 1 ]; then
            if [ ! -d "$frontend_dir/dist" ]; then
                echo "frontend/dist not found: run again without --skip-build" >&2
                exit 1
            fi
        else
            step "Frontend: build (npm run build)"
            (cd "$frontend_dir" && npm run build)
        fi
    fi

    # Two origins per host, whatever the mode: the Vite dev server and
    # `npm run preview`.
    local origins="" cors_host port
    for cors_host in localhost 127.0.0.1 ${lan_ip}; do
        for port in "$frontend_port" "$preview_port"; do
            origins="${origins:+${origins},}http://${cors_host}:${port}"
        done
    done
    export BACKEND_CORS_ORIGINS="$origins"

    # Over http://, the browser only keeps a Secure cookie for localhost: from
    # http://<lan-ip> (phone), sign-in answers 200 but the session is lost and
    # everything else returns 401. On the local network, the cookie goes without
    # Secure, unless the variable is already set.
    if [ -n "$lan_ip" ] && [ -z "${SESSION_COOKIE_SECURE:-}" ]; then
        export SESSION_COOKIE_SECURE=false
    fi

    # API logs (Lot 12, A5): one readable line rather than JSON in development,
    # unless the variable is already set. uvicorn's access logs are off
    # (--no-access-log): the API already writes one line per request.
    export LOG_FORMAT="${LOG_FORMAT:-text}"

    local front_label front_port
    local -a front_cmd
    if [ "$mode" = "preview" ]; then
        front_label="Frontend (preview)"
        front_port="$preview_port"
        front_cmd=(npm run preview -- --host 0.0.0.0 --port "$preview_port" --strictPort)
    else
        front_label="Frontend (Vite)   "
        front_port="$frontend_port"
        front_cmd=(npm run dev -- --host 0.0.0.0 --port "$frontend_port")
        if [ "$update_note" -eq 1 ]; then
            front_cmd=(env VITE_UPDATE_NOTES_FIXTURE=1 "${front_cmd[@]}")
        fi
    fi

    echo ""
    echo "Backend  (FastAPI) : http://localhost:${backend_port}"
    [ -n "$lan_ip" ] && echo "                     http://${lan_ip}:${backend_port}  (Wi-Fi network)"
    echo "${front_label} : http://localhost:${front_port}"
    [ -n "$lan_ip" ] && echo "                     http://${lan_ip}:${front_port}  (Wi-Fi network, e.g. phone)"
    echo "CORS               : ${BACKEND_CORS_ORIGINS}"
    if [ "$update_note" -eq 1 ]; then
        echo "Update popup: simulated, once signed in (notes: frontend/dev/release-notes.fixture.json)."
        echo "              'Update' reloads the tab without the popup; a new tab opens it again."
    fi
    echo ""
    echo "Ctrl+C stops both servers."
    echo ""

    cleanup() {
        kill "$backend_pid" "$frontend_pid" 2>/dev/null || true
    }
    trap cleanup EXIT INT TERM

    (cd "$backend_dir" && "$venv_python" -m uvicorn app.main:app --reload --no-access-log --host 0.0.0.0 --port "$backend_port") &
    backend_pid=$!

    (cd "$frontend_dir" && "${front_cmd[@]}") &
    frontend_pid=$!

    wait
}

case "$subcommand" in
    install) cmd_install "$@" ;;
    test) cmd_test "$@" ;;
    crap) cmd_crap "$@" ;;
    build) cmd_build "$@" ;;
    dev) serve dev "$@" ;;
    preview) serve preview "$@" ;;
    *) usage ;;
esac
