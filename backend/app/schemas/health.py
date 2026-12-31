"""Schemas for the `GET /health` endpoint."""

from enum import StrEnum

from pydantic import BaseModel, Field


class HealthStatus(StrEnum):
    """Availability state reported by the API."""

    OK = "ok"


class HealthResponse(BaseModel):
    """Response of `GET /health`."""

    status: HealthStatus = Field(description="Current state of the service.")
    version: str = Field(description="Version of the API (from pyproject.toml).")
