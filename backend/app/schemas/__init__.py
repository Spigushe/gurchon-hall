"""Pydantic v2 schemas: the contract exposed by the API.

Split in parallel to the models: `reference`, `catalog`, `collection`, `play`, plus
`health` (Lot 0). `base` carries the common configurations.

In Lot 1 these schemas are not wired to any route: `contracts/openapi.json` therefore
still only describes `/health`. They are the raw material of Lot 2, where each
resource of §7 will take them as is in `response_model`.
"""
