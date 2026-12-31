"""Service layer: business logic and data access.

Routers only route; everything that decides (VtES rules, availability of copies,
duplicates) lives here and raises `DomainError`s, which the application translates into
HTTP responses (see `app.services.errors`).
"""
