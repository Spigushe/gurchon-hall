# Lot 19 — Help centre, shared identity and infrastructure changes

> Status: framing proposed, to be validated before implementation.
>
> On 17 December 2026 (V23 of [the v3 roadmap](../../roadmap-v3.md)), Lot 19 was placed in v3 and took over point 28 of v2. The identity service and SSO (objective 4, §1.2) are delayed and leave the lot; each service has its own subdomain.
>
> On 19 December 2026 (V24), Lot 19 was resumed in parallel with Lot 15 to improve the home page and onboarding, without changing its scope: this delivery only tackles the elements the help and tutorials need, and the sorting is done here, when the work opens. The others keep their place (V19, V23). Delivered in v2.6.0 (V25), in production on 2026-12-30: help centre and two tutorials. The rest of the plan is still to come.
>
> This lot now goes beyond merely creating a wiki and tutorials. It includes a change of infrastructure and prepares the integration of Gurchon Hall into an ecosystem of applications.

## Objectives

1. Support users with clear documentation and interactive tutorials.
2. Make the documentation readable directly on the web, independently of the application.
3. Move persistence from SQLite to PostgreSQL.
4. Deploy a standalone **identity** service, outside the Gurchon Hall back end, in charge of identity, SSO and access control to documentation resources.
5. Prepare the integration with the **Archon** API, notably through the identity service.
6. Have a dedicated domain name for the documentation service.

## 1. Infrastructure and target architecture

### 1.1 SQLite to PostgreSQL migration

PostgreSQL becomes the target database engine in place of SQLite.

Work to plan:

- inventory the SQLite schema and the existing queries, indexes, constraints and migrations;
- define the PostgreSQL schema and the migration strategy;
- adapt the data access layer and the application configuration;
- plan the migration of existing data, with consistency checks and the possibility of rolling back;
- define backups, restore, secrets management and connection settings;
- adapt the tests and the development/CI environment;
- check concurrent behaviour and transactions in the context of the real deployment.

The migration must not cause any functional regression or data loss. The choice of PostgreSQL hosting and the operating arrangements remain to be specified.

### 1.2 Identity service: identity, SSO and access control

Create a standalone service named **identity**, separate from the Gurchon Hall back end and deployed as a shared service of the ecosystem.

It will have its **own dedicated database**, hosted on the same PostgreSQL server as the other databases of the ecosystem, but logically isolated. This separation must be visible in the roles, rights and connection settings: the Gurchon Hall back end must not access identity's internal tables directly.

Responsibilities of the identity service:
- manage identities and authentication mechanisms;
- provide SSO to client applications;
- after authentication, return to Gurchon Hall an SSO response containing the identity information and the elements needed to establish/validate its session (claims and a token or equivalent standard mechanism);
- manage sessions, their expiry and revocation;
- centralise the access rules for documentation resources;
- provide a secure interface for service integrations, including access to the Archon API.

SSO must not pass the user's password to client applications. The exact protocol and flows (for example OpenID Connect/OAuth 2.0), the management of authorised clients, scopes, audiences and key rotation must be defined at design time. Favour a proven standard over a proprietary protocol.

**Boundary of responsibility:** identity is a service independent of the Gurchon Hall back end. The latter consumes its SSO interface and keeps the data and business rules specific to Gurchon Hall. Other applications will be able to become identity clients under the same contract.

### 1.3 Gating and access rights to the documentation

The documentation site will be protected by identity: access to documentation pages and resources must be authorised from the identity and rights returned by the service.

Initial policy envisaged:
- **administrator access by default** for the documentation;
- possibility of defining distinct categories, audiences or scopes when some content must be accessible to other profiles;
- documentation related to **machine learning** can be isolated behind a specific right/group if needed;
- access refused by default in the absence of valid authentication or an explicit right.

Access control must be applied at the level of publication and of the resources themselves: hiding a link in the navigation is not enough to protect a document or a static file. The publication/hosting mechanism must therefore allow private content to be protected, including attachments and downloadable files.

Truly public pages, if any are wanted, must be explicitly identified as such rather than made public by default.

### 1.4 Connection to the Archon API

The identity service will also serve as a secure integration point with the **Archon** API.

To be specified during design:
- the operations and data it will be allowed to consult;
- the authentication mechanism expected by the Archon API and the storage of secrets;
- whether calls are made on behalf of the user (delegation) or on behalf of the service;
- rights/scopes, logging and usage limits;
- exchange contracts, handling of errors and unavailability.

Access to Archon must be limited to explicitly authorised operations. The fact that identity provides the connection point does not mean that every application or every user automatically gets access to the API.

Full functional integration with Archon stays out of the initial scope as long as the use cases and rights are not defined.
## 2. Web documentation and dedicated domain

### 2.1 Documentation published on the web

The documentation must be served directly on the web, without requiring Gurchon Hall to be opened.

This implies:

- a standalone documentation site, reachable by URL;
- a responsive rendering, usable on mobile and desktop;
- indexable and shareable pages;
- navigation by categories, a table of contents and links between articles;
- a search in titles and content;
- deep links to articles from the application;
- versioned and reproducible publication from the repository.

**Mandatory constraint: reduce the current format of the documentation.** The current format and resources must be audited, then simplified/optimised to allow lightweight web distribution: limit the weight of content and dependencies, avoid needlessly heavy formats or structures, and produce pages suited to direct reading. The exact target format remains to be chosen after inspecting the existing files.

The documentation sources stay versioned in Git. The published site is a generated artefact; it must not become a second, diverging editorial source.

### 2.2 Dedicated domain name

Reserve and configure a domain name dedicated to the documentation.

To be defined:

- domain name and holder;
- DNS and any subdomains;
- HTTPS and certificate renewal;
- hosting and publication pipeline;
- redirects, stable URLs and page versioning strategy.

The exact name is not yet settled. It must not be presumed that a particular subdomain or domain is available.

### 2.3 Help centre in Gurchon Hall

The application must offer a “Help” entry that leads to the documentation site, with contextual links to the relevant articles.

Offline reading can be kept for essential content if it is compatible with the PWA architecture and the chosen publication method. The website and the embedded cache must not maintain two independent editorial copies.

## 3. Help centre and content

### Features

- Home page organised by topics.
- Articles written in a lightweight source format, versioned in Git.
- Navigation by categories, table of contents and links between articles.
- Simple search in titles and content.
- Contextual links from the features.
- Readable display on mobile and desktop.
- Pages shareable by URL and indexable by search engines.

### First articles to plan

| Article | Content |
| --- | --- |
| Getting started | Presentation, navigation and first steps |
| My collection | Searching for a card, adding copies, language and set |
| My storage places | Binders, boxes, drawers and unsorted cards |
| My decks | Creating a deck, adding cards, proxies and legality |
| Import from VDB | Available import methods |
| Recording a game | Players, VP, GW and result |
| Tournaments and statistics | Tracking games and reading the statistics |
| Sync and offline | Availability without a network and resuming sync |
| Account and sign-in | Sign-in, SSO, session and access to applications |

The content must be checked against the interface actually delivered. A feature that is only planned in the roadmap must not be presented as available.

## 4. Interactive tutorials

### Behaviour

- Short steps with a title and explanation.
- Highlighting of the interface element concerned.
- Previous, Next and Quit controls.
- Progress indicator.
- Possibility of starting a tutorial again from the application or the matching help article.
- Explicit behaviour when a target is missing or hidden.
- Stable anchors (for example dedicated `data-tour` attributes), with no dependency on CSS classes.

The tutorials explain the interface: they do not carry out operations in the user's place and change no business data.

### First paths

Limit the first version to two paths:

1. **Discover the app**: locate the main sections and know where to find the help.
2. **Add a card to your collection**: find a card, choose its characteristics and save a copy.

The paths for creating a deck and recording a game may come in a later iteration.

## 5. Cross-cutting technical principles

- Do not duplicate business rules between front end, back end and documentation.
- Keep API contracts explicit and versioned.
- Clearly separate the identity service, the business authorisations specific to each application and the functional data.
- Prefer open standards and limited dependencies.
- Accessibility: keyboard, focus management, contrast, step change announcements and an alternative to visual highlighting alone.
- Responsive: handle menus, scrolling areas and targets close to the edges of the screen.
- Security: secrets out of the repository, HTTPS, input validation, rigorous management of sessions and permissions.
- Plan automated tests and observability for the new services and integrations.

Indicative organisation, to be adapted to the actual conventions of the repository:

- source documentation and generator configuration: to be determined after auditing the existing format;
- Gurchon Hall front end: help entry, contextual links and tutorials;
- Gurchon Hall back end: PostgreSQL adaptation and consumption of the SSO provided by identity;
- identity service: standalone service, with a dedicated database on the shared PostgreSQL server;

## 6. Proposed breakdown

The order below reflects the dependencies. The infrastructure and web documentation work must be framed before the delivery estimates are frozen.

| Phase | Expected result |
| --- | --- |
| 0 — Audit and architecture | Audit of SQLite, existing documentation, applications to federate, hosting constraints and Archon interfaces |
| 1 — Data foundation | Operational PostgreSQL, migrations, data takeover and backup strategy |
| 2 — Shared identity | Deployment of the identity service and its dedicated database, Gurchon Hall SSO and integration contract for the other applications |
| 3 — Web documentation | Lighter source format, site generation, HTTPS publication and dedicated domain |
| 4 — Integrated help centre | Help entry, contextual links and possible offline cache of essential content |
| 5 — Tutorials | Path engine and first two tutorials |
| 6 — Archon integration | Secure connection from identity to the Archon API, after validation of use cases and rights |

### Estimate

The earlier estimate of **6.5 to 10 days** concerned only the help centre and the tutorials, with documentation distributed within the application. It does not cover the PostgreSQL migration, the identity service and SSO, the standalone documentation site, the dedicated domain or the integration with the Archon API.

A reliable overall estimate would be premature without an audit of the SQLite schema, the current documentation format, the deployment infrastructure and the applications to connect. These items make up phase 0; an estimate per phase must be produced at its end.

## 7. Acceptance criteria

### Data, identity and access

- Gurchon Hall's functional data is migrated to PostgreSQL and its consistency is verified.
- identity runs as a service independent of the Gurchon Hall back end.
- identity uses a dedicated database on the same PostgreSQL server, with isolated roles and rights.
- Gurchon Hall establishes its session from a validated SSO response; no user password is passed to the application.
- Sessions can expire and be revoked.
- Documentation access is refused by default and granted according to rights; the administrator profile has the intended initial access.
- Machine learning documents can be subject to a distinct right/group.
- Business authorisations specific to Gurchon Hall remain controlled by Gurchon Hall.

### Documentation

- The site is publicly accessible at the address of the chosen domain, over HTTPS.
- The documentation can be read without opening Gurchon Hall.
- The format and weight of resources have been reduced compared with what exists; the comparison is documented.
- Pages are responsive, shareable, indexable and navigable.
- Sources are versioned and publication is reproducible.
- Links from Gurchon Hall open the matching articles.

### Tutorials

- A path can be started, gone through, interrupted and started again.
- Steps use stable anchors.
- An unavailable target does not block the interface.
- Controls can be used by keyboard and by touch.
- Quitting a path changes no business data.

### Quality

- PostgreSQL migration and consistency tests.
- Authentication, session, expiry and revocation tests.
- Tests of the documentation site and internal links.
- Unit and component tests for the new behaviour.
- Playwright tests of the main paths.
- Running the repository's usual checks: lint, typecheck, tests and build.
- Checking the PWA cache if offline reading is kept.

## 8. Initial out of scope

- Article administration in the application, or a CMS.
- Community FAQ, comments or votes.
- Conversational assistant.
- Tutorials covering all features right away.
- Detailed progress analytics.
- Full functional querying of Archon as long as its use cases and interfaces are not specified.

## 9. Decisions to take

1. Where is the identity service deployed, and which applications will be its first clients?
2. Which SSO standard, which token/claim formats and which account management model to choose?
3. Which PostgreSQL hosting, which backup requirements and which migration strategy?
4. What is the exact format of the current documentation, what level of reduction is expected and which target source format to choose?
5. Which dedicated domain name to reserve and where to host the documentation site?
6. Which pages will be explicitly public, and which categories will be reserved for administrators or specific groups (including machine learning)?
7. Which use cases will justify querying Archon, and which interfaces does Archon expose?
8. Does the help centre open in a dedicated page, a side panel or a new tab?
9. Do the tutorials start automatically on the first visit or only on demand?
10. Is tutorial progress stored locally?

These decisions must be taken before the detailed architecture and the estimate are frozen. This document is an evolving framing, not a final technical decision.
