# Proposal — Modular breakdown and possible path towards microservices

> Status: proposal, not decided.
> Lot: cross-cutting
> See also: [architectural vision of the ecosystem](vision-architecturale-ecosysteme.md), [data model](modele-donnees.md), [API contract](contrat-api.md), [sync](sync.md), [offline layer](../../frontend/src/offline/README.md)

## 1. Purpose

This document proposes a reasonable order for structuring Gurchon Hall around autonomous business modules, while remaining a **modular monolith**. It also describes a possible path of extraction towards microservices if future needs justify it.

The recommendation is **not to aim for microservices as an immediate goal**. The first goal is to make the domain boundaries real in the code, the contracts and the ownership of data. A well-designed modular architecture makes it possible to stay a monolith for good; it also makes a later extraction less risky if it becomes necessary.

This document is a working proposal. It does not describe the exact current state of the code and does not amount to a decision to migrate or to create new services.

## 2. Proposed direction

### Recommended path

1. Keep a single deployable back end and a single PWA application at first.
2. Organise the back end into isolated business modules, with explicit interfaces.
3. Organise the front end by functional domains, without putting business rules into the interface components.
4. Clarify data ownership and the dependencies between modules.
5. Extract a service only when an independent need is demonstrated.

The modular monolith is not a temporary stage necessarily meant to become microservices. It can remain the long-term target architecture.

### Why not distribute immediately?

Each additional service brings operational responsibilities: deployment, configuration, secrets, monitoring, alerts, backups, network security, version compatibility, handling of partial failures and inter-service contracts. Local transactions become distributed exchanges, with recovery and consistency strategies to design.

For an application whose Collection and Deck building domains frequently exchange information on availability and assembly, this complexity could outweigh the benefits of an early physical separation.

## 3. Logical target of the modular monolith

The domains must be separated logically even if they are compiled and deployed together.

```mermaid
flowchart TB
  subgraph App["Application / PWA"]
    UI["Shell and navigation"]
    F1["Collection features"]
    F2["Deck building features"]
    F3["Results features"]
    UI --> F1
    UI --> F2
    UI --> F3
  end

  subgraph Backend["Modular back end — one deployment"]
    API["API / controllers"]
    C["Collection module"]
    D["Deck building module"]
    R["Results module"]
    K["Catalogue / reference data module"]
    I["Identity adapter module"]
    S["Sync infrastructure"]
    API --> C
    API --> D
    API --> R
    C --> K
    D --> K
    R --> K
    D --> C
    R --> D
    API --> I
    API --> S
  end

  F1 --> API
  F2 --> API
  F3 --> API
```

The diagram illustrates possible dependencies, not a prescription of direct synchronous calls. The modules should communicate through use-case interfaces and documented contracts. Relationships between domains must remain limited and directed towards the owner of the data.

## 4. Module breakdown

### 4.1 Business modules

| Module | Data it owns | Main responsibilities |
| --- | --- | --- |
| Catalogue / VTES reference data | Card reference data and imported metadata | Import, normalisation, search and publication of the shared references |
| Collection | Possessions, copies, languages, editions, storage places, inventories and stock operations | Personal inventory, physical location, availability and movements |
| Deck building | Decklists, versions, deck lines, preferences and metadata specific to decks | Creation, validation, import/export, sharing and version history |
| Results | Games, results, seats, scores and snapshots of played decks | Game entry, calculations and individual statistics |

The breakdown is functional. The exact tables and entities will have to be confirmed by examining the data model and the uses of the code before any file extraction or schema migration.

### 4.2 Platform modules

| Module / component | Role | Limit of responsibility |
| --- | --- | --- |
| Identity (client/adapter at first) | Validate an identity or a session provided by the identity service | Do not move business rules or product-specific permissions into identity |
| Sync | Receive client operations, handle idempotence, replay and orchestration | Business validations and conflict decisions remain in the owning domain |
| Persistence | Transactions, DB access, migrations and configuration | The business modules keep ownership of their queries and entities |
| API / transport | Technical authentication, transport validation, serialisation and exposure of use cases | Controllers must not become a second place where business rules would live |
| Observability | Structured logs, metrics, traces and correlation | No functional dependency of the domains on the observability tool |

The catalogue is a shared reference domain, but it must have a clear owner. If the data comes from an external source, the external source of truth, the import process and the local representation used by the application must be distinguished.

### 4.3 Indicative code structure

Names and paths are indicative. They will have to be adapted to the actual structure of the repository and to the conventions already established.

Back end:

```text
backend/
  app/
    api/                 # routes, transport schemas, HTTP dependencies
    platform/
      persistence/       # DB engine, sessions, transactions
      identity/          # adapter to the identity service
      sync/               # orchestration of the sync protocol
      observability/
    modules/
      catalog/
        domain/
        application/
        infrastructure/
        api/
      collection/
        domain/
        application/
        infrastructure/
        api/
      decks/
        domain/
        application/
        infrastructure/
        api/
      results/
        domain/
        application/
        infrastructure/
        api/
```

Front end:

```text
frontend/src/
  app/                    # shell, navigation, initialisation
  platform/
    api/
    identity/
    offline/
    shared-ui/
  features/
    catalog/
    collection/
    decks/
    results/
```

This proposal does not ask for all files to be moved immediately. The first piece of work is to identify the current boundaries and dependencies; the reorganisation must be incremental, tested and without unnecessary functional change.

## 5. Dependency rules between modules

### 5.1 General rules

- A module owns its entities, its rules and its write operations.
- A module neither reads nor modifies another module's private tables directly.
- A module's public interfaces are limited to use cases useful to the other domains.
- Internal objects are not shared as common models for convenience.
- Dependencies must be directed; cycles between modules are forbidden.
- Exchanges go through stable identifiers and versioned contracts.
- API controllers and front-end components orchestrate the experience, but do not reimplement the business rules.

### 5.2 Proposed allowed dependencies

| Consumer | May ask | Examples |
| --- | --- | --- |
| Collection | Catalogue | Resolve a card reference, search the catalogue |
| Deck building | Catalogue | Validate a reference and display a card's information |
| Deck building | Collection | Obtain an availability state or request a reservation operation if that case is designed |
| Results | Deck building | Obtain or record a deck/version snapshot |
| Results | Catalogue | Resolve historical labels if the snapshot does not contain all the necessary information |

Collection must not depend on Results. Results must not recompute the past from the current collection or the current deck.

### 5.3 Historical data and snapshots

When a game is recorded, Results must keep a snapshot sufficient to reproduce the deck actually played, even if the deck is later modified, archived or deleted.

The reference to the original deck can be kept for navigation and analysis, but it must not be the only way of reconstructing history.

## 6. Recommended order of modularisation

The order below aims to reduce risk and dependencies. It is not the order of the features to deliver to users.

### Phase 0 — Map what exists

- Take stock of API routes, services, models, tables and migrations.
- Link each feature to its owning domain.
- Spot cross imports, multi-domain queries and cross-cutting transactions.
- Map the offline sync path: operation types, validation, idempotence, conflicts and persistence.
- Identify the historical models already frozen, notably played decks.
- Establish characterisation tests of the existing behaviour.

**Expected output:** a map of domains, data, dependencies and risks, validated before refactoring.

### Phase 1 — Lay down conventions and guard rails

- Define the structure of a module: domain, use cases, infrastructure and public interface.
- Establish the dependency rules and forbid cycles.
- Introduce architecture tests or static checks suited to the repository.
- Define how transactions and migrations are organised by data owner.
- Define the convention for inter-module identifiers and errors.

**Expected output:** a reproducible module skeleton and automatically checked rules.

### Phase 2 — Isolate the Catalogue

- Clarify ownership of the VTES reference data.
- Isolate the KRCG import and the normalisation mechanisms.
- Expose stable search and resolution operations.
- Avoid Collection, Deck building and Results depending on the internal storage details of the catalogue.

**Why first?** The catalogue is cross-cutting, relatively stable and mostly read. A clear interface reduces the dependencies of several domains at once.

**Expected output:** the other modules use a Catalogue interface, without direct access to its persistence details.

### Phase 3 — Isolate Collection

- Gather the use cases for inventory, possession, storage and stock movement.
- Define the invariants of quantity, location and availability.
- Expose a stock lookup interface to the other modules.
- Frame the reservation or allocation operations if they are necessary.
- Keep the offline operations and their idempotence.

**Why before Deck building?** Stock and availability functions are a responsibility of Collection. Deck building must consume them without becoming the owner of the possessions.

**Expected output:** no other part of the back end modifies possessions or storage places directly.

### Phase 4 — Isolate Deck building

- Gather the operations of creation, modification, validation, import/export and sharing.
- Define the handling of versions and archived decks.
- Consume Catalogue for card references.
- Consume Collection for availability information, without coupling the intrinsic validity of a deck to possession.
- Expose a version read or a snapshot usable by Results.

**Expected output:** deck rules and their data are controlled in a single module.

### Phase 5 — Isolate Results

- Gather games, scores, seats, calculations and aggregations.
- Define the contract for selecting a played deck.
- Persist the historical snapshot needed to reproduce a game.
- Decouple statistics from the current state of decks and collection.

**Why after Deck building?** Results must be able to consume a frozen, stable deck version. It can be prepared earlier, but its historical contract must be defined with the owner of the decks.

**Expected output:** Results owns its history and does not depend on direct queries to the tables of Deck building or Collection.

### Phase 6 — Clarify the platform components

- Separate the identity adapter from the business permission rules.
- Isolate sync orchestration from the business logic of the operations.
- Check that the modules can be tested without starting the whole application.
- Document the responsibilities for persistence, migrations and observability.

**Expected output:** the cross-cutting capabilities have their own interfaces without becoming catch-alls.

### Phase 7 — Consolidate

- Eliminate the remaining inter-module accesses.
- Check the dependency rules in CI.
- Measure complexity, performance and points of contention.
- Update the data model, the API contracts and the documentation.
- Decide explicitly whether the modular monolith still meets the needs.

**Expected output:** a stable modular architecture. At this stage, it is perfectly acceptable to stop and remain a monolith.

## 7. Offline-first: breakdown rules

The existing offline layer is a structuring capability. It must not be turned into a network microservice on which local operation would depend.

- The front end keeps a generic offline layer, independent of the domains.
- Each domain provides or consumes adapters and operation types specific to its scope.
- Local operations are validated as far as possible with the rules available on the device, then revalidated on the server side.
- The sync server routes operations to the owning module; it does not own the business rules of all domains.
- Conflicts are resolved by the owning domain, with explicit sync responses.
- An operation created offline must not assume that another product or service is reachable.
- Operation contracts and their compatibility must be versioned.

Separating the domains must not needlessly multiply local queues or make one domain's data depend on the network availability of another.

## 8. If extraction into microservices becomes necessary

An extraction is only relevant if it meets a measurable need. The possible criteria are:

- several products or clients need the same service with different delivery cycles;
- the domain requires independent deployment, capacity or availability;
- security requirements impose real isolation;
- volume or load profiles justify independent scaling;
- the team can take on distributed operations and their costs.

Do not extract a module simply because it has its own folder, its own table or an internal API.

### 8.1 Indicative order of extraction

This order is a working hypothesis, to be reassessed according to actual needs and dependencies. It does not mean that all these services must exist.

| Indicative rank | Candidate | Why potentially extractable | Preconditions |
| --- | --- | --- | --- |
| 1 | Identity | Cross-cutting service consumed by several applications, with its own life cycle and security requirements | Standard SSO contract, management of clients and sessions, availability and recovery strategy |
| 2 | VTES Catalogue | Shared reference data, many reads, updates/imports that can be independent | Source of truth, data versioning, local cache and offline behaviour defined |
| 3 | Results | Relatively autonomous domain if deck snapshots are complete | Stable snapshot contract, autonomous history, no direct joins to the Decks/Collection tables |
| 4 | Collection | Can be shared between several experiences or clients, but carries sensitive stock and sync operations | Stable inventory API, quantity consistency, idempotence, conflict rules and distributed recovery |
| 5 | Deck building | Central domain, strongly linked to Catalogue, Collection and Results | Stable contracts with Catalogue and Collection; snapshots/versions consumable without direct DB access |

This ranking is not absolute. If several applications quickly need identity, Identity can be extracted earlier. If the catalogue must remain embedded and cached in offline clients, extracting it over the network is not necessarily desirable. If Results remains little used on its own, it can remain an internal module.

**Collection and Deck building should not be separated too early**: their use cases of availability, missing cards, assembly and stock allocation create a significant business interaction. An internal module API may be enough for good.

### 8.2 What should not become a microservice by default

- **Offline sync**: keep a generic client engine and a server orchestration; business processing stays in its domains.
- **Persistence**: it is not a business domain to expose as a generic data service.
- **The API gateway**: it can be a transport or routing layer, but must not absorb the business rules.
- **Statistics**: start as reads/projections of the Results domain; a distinct analytics service is justified only by volume or computation needs.
- **Shared UI components**: pooling them in libraries or packages does not require a microservice.

## 9. Method for extracting a module into a service

For each extraction, follow a controlled sequence:

1. **Designate the owner**: the module becomes the sole authority for its data and rules.
2. **Stabilise the contract**: define operations, identifiers, errors, pagination, versioning and compatibility guarantees.
3. **Remove direct access**: no reading or writing of the domain's tables from other modules.
4. **Make calls resilient**: timeouts, limits, careful retries, idempotence and behaviour when unavailable.
5. **Handle consistency**: replace cross-cutting local transactions with business operations, events or compensation processes if necessary.
6. **Prepare observability**: request correlation, metrics, logs and alerts.
7. **Migrate gradually**: controlled double read or comparison if useful, switch-over of writes, data verification and rollback plan.
8. **Test degraded modes**: service failure, slow network, duplicates, recovery, stale data and offline sync.
9. **Deploy and operate**: suitable pipeline, secrets, backups, restore, capacity and on-call.
10. **Remove the old implementation** only after proof of consistency and stability.

Avoid uncoordinated double writes to two databases. If a migration requires a transition period, the source of authority, the reconciliation and the exit conditions must be documented.

## 10. Specific consequences for identity and SSO

The Identity service can become a shared service, but it must not be confused with business authorisation.

- Identity authenticates the user and provides a verifiable identity.
- Each product determines what that user may do in its own domain.
- Documentation or platform administration permissions may belong to a common service if their scope is clearly defined.
- Products must keep an offline startup mode compatible with their local policy; they must not require an Identity connection at each opening.
- Sessions, tokens, revocations and caches must be designed with PWA clients and disconnected devices in mind.

Extracting Identity must not be the pretext for moving the rules of Collection, Deck building or Results into that service.

## 11. Risks and guard rails

| Risk | Proposed guard rail |
| --- | --- |
| Modules that are only folders, with circular dependencies | Architecture tests and limited public interfaces |
| A “shared” layer that accumulates all the logic | Require a business owner for each rule |
| A common database used as an implicit API | Forbid direct access to another module's private tables |
| Over-splitting into microservices | Justify each extraction by a measurable need and an accepted operating cost |
| Sync broken by the boundaries | Keep conflict rules in the owning domain and test recoveries |
| History altered by future changes | Immutable snapshots of the versions of played decks |
| Cascading failures | Timeouts, limits, degraded modes and optional dependencies |
| Irreversible migration | Backup, verification, gradual switch-over and documented rollback |

## 12. Acceptance criteria for a modularisation

A modularisation step can be considered complete when:

- the module's responsibilities and data are documented;
- use cases go through its public interface;
- no other module directly modifies its tables or internal objects;
- dependencies are directed and without cycles;
- the domain's unit tests do not require starting all the other domains;
- integration tests check the contracts between modules;
- the offline PWA and sync journeys concerned keep working;
- histories and snapshots remain consistent;
- contracts and documentation references are updated.

An extraction into a microservice additionally requires criteria of operations, security, resilience, migration and restore.

## 13. Decisions still open

1. Confirm the modular monolith as the preferred medium-term target.
2. Validate the Catalogue, Collection, Deck building and Results breakdown after an audit of the code and the data model.
3. Determine whether Identity must be designed now as a separate service or simply as a future client of a shared service.
4. Define the exact contracts between Deck building and Collection for availability, missing cards and stock allocation.
5. Define the format and depth of the deck snapshots used by Results.
6. Determine which architecture checks can be automated in CI.
7. Reassess the extraction candidates only when several products or independent operating needs exist.

---

**Final recommendation:** first build a modular monolith with strict business boundaries. The right order of work is Catalogue → Collection → Deck building → Results, after a phase of mapping and setting up guard rails. Identity and sync are platform capabilities to be handled across the board. Only launch a microservice extraction in response to a concrete need; the indicative order proposed is Identity, Catalogue, Results, Collection, then Deck building, subject to the conditions detailed above.
