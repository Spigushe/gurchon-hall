# Brief: syncing a tournament from Archon

> Status: proposal, not started, feasibility to be assessed at opening
> Lot: Archon sync (v3, conditional; in v2.x until 2026-12-15, moved to v3 with the future account support, V20 of the roadmap)
> See also: [roadmap.md](../../roadmap.md), [roadmap-v3.md](../../roadmap-v3.md)

The user's wish of 2 November 2026, expressed during step F of Lot 7: retrieve
from Archon (archon.vekn.net) the information on the tournaments they take part
in. This brief keeps the intended form and what exploring the API showed that
day. First filed under Lot 9, next to the import of VDB decks, the work was
**pushed back on 12 November 2026 to after v1 goes into production**, which
follows Lot 11 (`docs/roadmap.md`). Feasibility is assessed when it opens.

> **State as of 12 November 2026: not started, feasibility to be assessed.**
> Nothing has been coded. The prerequisite (DEV role on Archon, below) depends on
> the user and not on the code.

## Intended form (decided by the user)

- **The account's VEKN number** is entered in the Workshop or in another place to
  be chosen. It is used to find the player in Archon's data.
- **The creation and editing sheet of a tournament** gets a field for the Archon
  link of the tournament.
- A button starts the sync. It is greyed out when offline and available once
  connected. The import is therefore an online action, separate from entry at the
  club, which stays offline.

## What the API offers (as observed on 2 November 2026)

Archon has been rewritten (repository `vtes-biased/archon-vibe`, the old
`vtes-biased/archon` is no longer the one running). It exposes a **read-only
public API**, in production at `https://api.archon.vekn.net`, documented without
a token (`/docs`, `/openapi.json`); the access policy is described in
`wiki/public-api.md` and `wiki/access.md` of the repository.

All routes are `GET`s under `/v1`. A single object comes back as JSON, a
collection as JSON Lines (`application/x-ndjson`) framed by a `header` and an
`eof`, without pagination: one reads as many lines as wanted then cuts off. The
useful routes here:

- `/v1/tournaments/{code_or_uid}`: a tournament by its public code or its uid
  (UUID v7). This is what the link entered in the sheet will designate.
- `/v1/tournaments?country=FR&start_after=…&start_before=…`: the list, from the
  most recently created to the oldest.
- `/v1/users/{uid_or_vekn_id}`: a member, by uid or VEKN number.
- `/v1/decks?tournament=…`: the published decks of a tournament.

A tournament carries its name, `start`/`finish` in local time with `timezone`,
the country and city, the venue (`venue`), the format (`Standard`, `V5`,
`Storyline`, `Limited`), the level (`rank`: empty for an ordinary tournament,
`National Championship`, `Continental Championship`), `multideck`, `proxies`,
`max_rounds`, the players, the rounds, the final, the standings (`standings`) and
the winner. A round is a list of tables; a table, a list of seats (`seating`); a
seat, the player's uid and score (`gw`, `vp`, `tp`).

## Limits observed

1. No names, only identifiers. The API deliberately publishes no member name,
   only uids and VEKN numbers. Putting “Marc” against a seat will require a
   mapping kept on our side (an optional `player.vekn_id`, for example), entered
   once per opponent.
2. No “a member's tournaments” route. The documentation says so: that direction
   of the relationship is not indexed. The link entered in the sheet gets around
   the problem for a given tournament; automatic discovery would have to read the
   list filtered by country and dates, then keep the tournaments in which my uid
   appears.
3. Other people's decks are rarely published. `/v1/decks` only serves a deck once
   the tournament is `Finished`, within the limit of `decklists_mode` (winner
   only, finalists, or all), and never a deck made private. It carries a name and
   its cards (krcg identifiers, hence VEKN), **no archetype**. The name and
   archetype of the opposing decks planned in Lot 8 will therefore still be
   entered by hand, Archon being able at best to pre-fill a name.
4. **The standings can be hidden** (`standings_mode`: `Private`, `Top 10`,
   `Cutoff`), which would deprive the import of my final ranking.
5. **No Grand Prix or final deck rule** in Archon's level: these two Lot 7 fields
   (`event_tier`, `final_deck_rule`) remain manual.

## Access: the prerequisite

No anonymous reading. A bearer token is needed, obtained through an **OAuth2
client** registered in the Archon profile (Developer section). Opening a client
requires **an Archon account attached to a VEKN membership and the DEV role,
which an IC grants**. Two paths then:

- the application token (`client_credentials`, `api:read` scope), valid for one
  hour, with no refresh token, to be requested again;
- a member's token (authorization code with PKCE, `profile:read` scope), which
  also gives `/oauth/userinfo` (the member's uid and VEKN number). It could
  replace entering the VEKN number with a “Sign in with Archon”, at the cost of a
  callback URL and a consent flow.

The client secret cannot live in the PWA: the call comes from the FastAPI back
end. Announced rate limits: 600 requests per minute per client on `/v1`, 20 per
minute on streaming routes, 429 with `Retry-After` beyond.

## Points to settle when the work opens

- **Obtain the DEV role** and register a client. Without it, no real trial.
- **A trial script** on the back-end side that reads a real tournament of the
  user's, to check the order of seats in `seating` (used for the prey / predator
  calculation of Lot 8), what `standings_mode` lets through, and the presence of
  French tournaments in Archon.
- **Where the VEKN number lives**: on `user_account` or on the player “Me”. The
  latter allows the same column for opponents.
- **Mapping of fields** to the Lot 7 model: format (`Limited` to draft, the rest
  to constructed), level, `multideck` to `deck_policy`, `max_rounds` to
  `round_count`, size of the player array to `player_count`, rank in `standings`
  to `my_ranking`, one game per round where I am seated (`player_count`, seat, my
  VP, my GW), the final. Archon gives no time per round: `played_at` will reuse
  the start of the tournament.
- Arbitration with manual entry. The common case is a tournament entered at the
  club, offline, then published on Archon. Keeping the Archon uid on `tournament`
  (unique per account) avoids duplicates on reimport. It remains to choose which
  wins when the two sources diverge; proposal: Archon fills the empty fields and
  reports the differences, without overwriting anything.
- **Opponents' scores** arrive with each seat. P7 of Lot 7 rules out tracking
  them: they are read then ignored, unless decided otherwise.
- Going through `/sync` or writing directly. The import is online by
  construction. Either the back end writes itself and the client then reloads its
  mirrors, or it returns a preview that the client replays as ordinary operations
  of the queue. The latter keeps a single write path, the former is simpler.
- Personal data. Archon refrains from publishing a name next to a VEKN number.
  The mapping held here does, in a database private to the account and never
  shared; to bear in mind if sharing between accounts arrives one day.

## Lead: finalists' decklists (Lot 15b)

*Recorded on 17 December 2026 at the user's request, not decided
([roadmap-v3.md](../../roadmap-v3.md), §7.1). Reasoning based on the observation
of 2 November 2026 above, with no new access to Archon: archon.vekn.net was not
reachable from the review environment.*

A use other than syncing a tournament: widening the corpus of decklist
suggestions of Lot 15b (v3, after PostgreSQL, V23). krcg's TWDA
(`static.krcg.org/data/v5/twda.json`) only contains winning decks; Archon could
add the finalists to it.

**What the API allows.** `/v1/decks?tournament=…` serves the decks of a
`Finished` tournament, within the limit of its `decklists_mode`: finalists only
come if the organiser chose “finalists” or “all”. A deck made private is never
served. The cards arrive as krcg identifiers, those of the catalogue; there is
neither archetype nor player name, only uids.

**Access.** The application token (`client_credentials`, `api:read`) is enough
for public decks; a member's token is not needed. The client lives in the current
back end, without the Identity service, which is delayed (V23). The DEV role
remains the prerequisite.

**Building the corpus.** The observation shows no route that lists decks without
filtering by tournament: one would have to list tournaments by country and dates,
then read the decks of each finished tournament. Streaming routes being limited
to 20 requests per minute, the import is done server side, periodically. Winning
decks are no doubt also in the TWDA: deduplication depends on a link between the
two sources, to be checked.

**Data.** A decklist attached to a uid or a VEKN number is a third party's
personal data. For suggestions, identity is not useful: keep the deck, the
tournament, the date and the place (winner or finalist), in a shared table like
the catalogue, with no uid or VEKN number.

**To check before deciding:**

- the conditions for reusing and storing Archon data (`wiki/public-api.md`,
  `wiki/access.md` of the Archon repository);
- with the DEV role, through a trial script: the share of tournaments in
  “finalists” or “all” mode, the historical depth of Archon, the existence of a
  route that lists decks without a tournament, the overlap with the TWDA.

**Proposed order.** Lot 15b on the TWDA first, which requires no access; Archon
afterwards, as a second source of the same corpus, distinguishing winner and
finalist in the ranking of suggestions.

## Link with Lot 9

Decks published on Archon give their cards as krcg identifiers, the same as our
catalogue. Importing the deck I played at a tournament therefore joins the VDB
import of Lot 9, delivered by then: it will reuse its card matching and the
answer it will have given to the same question, what to do with a card missing
from the collection (`docs/lots/00-02-socle/decisions.md` (decision 2)).
