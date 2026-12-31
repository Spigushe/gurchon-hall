# Architectural vision — Gurchon Hall ecosystem

> Status: reference proposal, to be validated gradually.
> Lot: cross-cutting
> See also: [documentation index](../README.md), [lot 19 plan](../lots/19-aide-utilisateur/plan.md), [offline architecture](../../frontend/src/offline/README.md)

## 1. Purpose and scope

This document formalises a long-term direction: **Gurchon Hall designates the heart of the project and of its technical implementation**, while the business features may be organised into several interconnected products, named separately.

It is a target vision and a framework for future decisions, not a specification for immediate implementation. The names of the future products, the exact boundaries of the services and the schedule of separation remain open.

This vision must make it possible to evolve the project without imposing a rewrite of the existing application or a premature distribution of its architecture.

## 2. Vocabulary

| Term | Meaning in this document |
| --- | --- |
| **Gurchon Hall** | The heart of the project: technical foundations, conventions, architecture and common services of the ecosystem. |
| **Ecosystem** | The whole formed by Gurchon Hall, the business products and the integrated external services. |
| **Business product** | An application or user experience centred on a coherent functional domain. |
| **Business domain** | A scope of responsibility, rules and data whose control is assigned to a product or module. |
| **Shared service** | A cross-cutting capability consumed by several products, for example identity or the card catalogue. |

The terms “Collection”, “Deck building” and “Results” are working names for the three current domains. They do not prejudge the commercial or visible names that will be chosen.

## 3. Overview

The ecosystem is organised around a common core and business products autonomous in their responsibilities.

```mermaid
flowchart TB
    GH["Gurchon Hall\nTechnical and architectural core"]

    subgraph Shared["Shared foundations and services"]
      ID["Identity and access"]
      CAT["VTES reference catalogue"]
      API["Common contracts and APIs"]
      SYNC["Sync and offline capabilities"]
      OPS["Infrastructure, observability and documentation"]
    end

    subgraph Products["Business products — names to be defined"]
      COL["Collection\nPossessions and storage places"]
      DECK["Deck building\nDecklists and versions"]
      RES["Results\nIndividual games and results"]
    end

    GH --> Shared
    GH --> Products
    COL <--> DECK
    DECK --> RES
    COL -. "no direct dependency needed" .-> RES
    Shared --- Products
```

The diagram represents logical responsibilities, not necessarily distinct processes, servers or databases. The arrows indicate functional relationships to be framed by explicit contracts.

## 4. Responsibilities of Gurchon Hall

Gurchon Hall carries the elements needed for the coherence of the ecosystem.

### 4.1 Technical and architectural governance

- Define the development, quality, security and documentation conventions.
- Define the boundaries between domains and the dependency rules.
- Maintain the exchange contracts and their versioning strategy.
- Provide the common tools and technical components when pooling them is justified.
- Preserve a gradual and reversible path of evolution.

### 4.2 Cross-cutting services

The following capabilities are candidates for a common responsibility. Their physical centralisation or extraction into autonomous services will have to be decided separately.

| Capability | Envisaged responsibility | Point of attention |
| --- | --- | --- |
| Identity | Accounts, authentication, SSO and session life cycle | Business permissions remain controlled by each product. |
| VTES Catalogue | Shared reference of cards and their characteristics | Define the source of truth and the pace of updates. |
| Contracts/API | Documented interfaces between clients, products and services | Avoid direct dependencies on another domain's tables. |
| Sync | Common mechanisms for offline operation and recovery | Conflict and idempotence rules must be explicit. |
| Infrastructure | Deployment, configuration, backups, monitoring and operational security | Pool without creating an uncontrolled point of failure. |
| Documentation | Common technical documentation and documentation conventions | Distinguish technical documentation from the help specific to each product. |

The presence of a capability in this table does not mean that a separate service already exists or must be created immediately.

## 5. Responsibilities of the business products

Each product is responsible for its business rules, its operations and the consistency of its data.

### 5.1 Collection

Functional scope:

- cards owned by the user;
- quantities, languages and editions;
- physical storage: binders, boxes, drawers and other locations;
- inventories, missing cards, acquisition and stock availability;
- lending or reservation operations if they are added later.

Collection owns the notion of possession and physical location of a copy.

### 5.2 Deck building

Functional scope:

- creating and changing decks;
- contents of decklists and versions;
- validation of construction and legality rules;
- import/export and sharing of decks;
- comparison between a deck's needs and the available collection;
- preparing or assembling a deck from the stock, if this function is retained.

Deck building owns the lists and their versions. A deck can exist even if the user does not own all the necessary cards.

### 5.3 Results

Functional scope:

- recording games and individual results;
- players, seats, VP, GW and standings;
- associating a game with a deck and its version;
- history and personal statistics;
- records by deck, period, venue or opponent.

Results owns the game records and individual results. The full organisation of events or tournaments could later form a distinct domain; it must not be implicitly included in this scope.

## 6. Business boundaries and invariants

Products can consult each other and exchange information, but must not become mutual owners of their data.

Principles to preserve:

1. **One owner per business datum.** Each domain alone is responsible for creating, changing and deleting its data.
2. **No direct access to another domain's databases.** Exchanges go through explicit interfaces, even if the data initially resides in the same physical database.
3. **Functional autonomy.** A deck does not require all its cards to be in stock; a collection remains usable without a deck; tracking results remains possible without collection management.
4. **Stable history.** A game keeps the exact version of the deck used. A later change to the deck must not rewrite history.
5. **No cascading deletion between products.** Deleting or changing a possession does not delete a card from a deck or a historical reference in Results.
6. **Controlled references.** Identifiers exchanged between domains must be stable and their behaviour defined in case of archiving, deletion or unavailability.
7. **Business rules in the right place.** A rule belongs to the domain responsible for it; it must not be duplicated in several interfaces.

### 6.1 Relationships between products

| Relationship | Functional exchange | Coupling to avoid |
| --- | --- | --- |
| Collection ↔ Deck building | Availability, missing cards, copies that can be mobilised, return to stock | Making the existence or validity of a deck depend on the current collection. |
| Deck building → Results | Selecting a deck and referencing a frozen version for a game | Making history depend on the current version of the deck. |
| Collection → Results | Possible indirect relationship through a deck | A mandatory direct dependency between inventory and results. |

The Collection / Deck building exchange may start with an availability lookup. Reserving copies or managing allocated stock will require a more precise business contract.

## 7. Implementation principles

### 7.1 Logical separation before physical separation

The recommended initial target is a **modular monolith**:

- one back-end deployment as long as constraints do not justify splitting it;
- clearly delimited business modules;
- explicit internal interfaces;
- data ownership defined per domain;
- stable API contracts for external exchanges.

This organisation gives the benefits of clean business boundaries without immediately introducing the costs of microservices: internal network, distributed observability, multiple deployments, handling of partial failures and inter-service consistency.

Extraction into an autonomous service or deployment may be considered when measurable needs justify it: independent delivery cycle, load, security requirements, availability, reuse by several clients or operating constraints.

### 7.2 Interfaces and clients

Separating the products does not necessarily mean three applications from the start. Several presentations are possible:

- a single application with three business areas;
- several applications sharing identity and common services;
- a hybrid approach, with an initially unified experience and interfaces that can be separated later.

The choice of interface must be independent of the separation of domains on the code and data side. It can evolve without imposing a rework of the business rules.

### 7.3 Databases

Logical separation of data takes priority over physical separation.

In the short term, several domains can share the same PostgreSQL engine, provided that schemas, roles, rights and responsibilities are clearly isolated. No domain must modify another's tables directly.

A distinct database or instance per service will only be chosen if the needs of security, operations, scaling or autonomy justify it.

## 8. Structuring principle: preserve offline-first

Offline operation is a central capability of the current application and must remain an architecture criterion of the ecosystem.

- Starting the application and accessing the local data already available must not depend on a network call to identity.
- Business operations that can be done offline are recorded locally and synced when the connection returns.
- Each product must define which operations are available offline, their preconditions and their conflict resolution strategy.
- The common sync mechanisms can be pooled, but the business rules of validation and conflict belong to the owning domain.
- Unavailability of the catalogue, identity or another product must not make unusable the local functions that do not depend on it.
- Permissions and sensitive data cached offline need an explicit policy of expiry, purge and limitation; a revocation cannot be applied instantly to a disconnected device.

Shared identity authenticates the user and enables online exchanges. It must not become a network lock preventing the application from opening or local entry.

## 9. Gradual evolution

The vision does not prescribe a global migration. Evolution must be carried out in stages, each bringing a useful and verifiable result.

| Stage | Intent | Expected result |
| --- | --- | --- |
| 1. Clarify | Map the current functions, data and rules by domain | Documented responsibilities and dependencies |
| 2. Delimit | Identify the Collection, Deck building and Results modules in the existing implementation | Explicit internal boundaries and contracts |
| 3. Stabilise the foundation | Formalise the common capabilities actually needed | Documented and tested cross-cutting services |
| 4. Decouple gradually | Replace cross accesses with controlled interfaces | Modules that can evolve without direct access to neighbouring data |
| 5. Open up product choices | Assess the value of separate interfaces or deployments | A decision based on concrete needs, not on a theoretical obligation |
| 6. Extend the ecosystem | Add other domains if a real need appears | New products integrated under the same conventions |

The stages may overlap. No schedule or estimate is set by this document.

## 10. Possible future domains

Other domains may be studied, without including them in advance in the current scope:

- **Events / Tournament operations**: organising events, registrations, rounds, tables, judging and publication of official results;
- **Identity**: shared identity, authentication and access federation;
- **Card catalog**: management and distribution of the card reference;
- **Documentation / Knowledge**: technical documentation, help centre and community resources.

These examples are leads, not decided products. A domain must only be added if its scope, its users and its business responsibility are clear enough.

## 11. Decisions settled by this framing and open decisions

### Proposed direction

- Gurchon Hall is the name of the heart of the project and of its implementation.
- Collection, Deck building and Results are the three current business domains to distinguish.
- The names of the future products remain to be defined.
- Business boundaries must be established before any physical separation.
- Offline-first remains a structuring requirement.
- The preferred path is gradual, with a modular monolith as the starting point.

### To be validated or decided later

- The final naming of the products.
- The choice between a unified application, separate applications or a hybrid model.
- The exact distribution of data and contracts between domains.
- The scope of shared services and their possible extraction.
- The identity model, SSO protocols and authorisation rules.
- The database and hosting strategy.
- The actual needs of a possible Events / Tournament operations domain.

## 12. Coherence criteria for future lots

Any new lot that structures the ecosystem should answer the following questions:

- Which business domain does the feature belong to?
- Which product owns the data and rules concerned?
- Which other domains must be consulted, and through which contract?
- Is offline operation required? If so, which operations and which limits?
- Does the feature really require a new service or deployment?
- Do histories remain consistent if the source data changes or is deleted?
- Do the tests check the boundaries of responsibility and the absence of unplanned direct dependencies?

A lot that does not answer these questions must clarify its scope before introducing new dependencies.

---

**This document expresses an architectural direction.** It does not describe the already implemented state of the repository and does not amount to a decision to create three applications, three back ends or three databases.
