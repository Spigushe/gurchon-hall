"""Health endpoint: `GET /health` (without an `/api` prefix, see CLAUDE.md §7)."""

from fastapi import APIRouter

from app import __version__
from app.schemas.health import HealthResponse, HealthStatus

router = APIRouter(tags=["health"])


@router.get(
    "/health",
    response_model=HealthResponse,
    operation_id="getHealth",
    summary="Check that the API is available",
    description=(
        "Connectivity probe: serves as an end-to-end test of the skeleton (Lot 0) "
        "and, later, as a network check on the offline-first PWA side."
    ),
)
def get_health() -> HealthResponse:
    return HealthResponse(status=HealthStatus.OK, version=__version__)
