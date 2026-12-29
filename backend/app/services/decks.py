"""Decks et decklists.

Une carte n'entre dans un deck qu'à la condition d'être **en collection dans
cette langue pour l'exemplaire réel qu'elle y consomme**
(`docs/lots/04-inventaire/decisions.md`,
décision 2, révisée par le Lot 4b piste A1 —
`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`). Une ligne qui
consomme au moins un exemplaire réel (`quantity > proxy_quantity`) exige
toujours l'entrée de collection correspondante ; une ligne **intégralement en
proxy** (`quantity == proxy_quantity`) n'en exige, n'en crée et n'en réserve
aucune — la FK de `deck_card` vers `card_copy` a cédé la place à une FK vers
`card_printing` et `language` séparément, pour le permettre. Assouplissement du
Lot 4b (`docs/lots/04-inventaire/04b-acquisition-depuis-deck.md`) : une écriture
de ligne qui consomme du réel peut **faire entrer** la carte en collection
(`acquired_quantity`), pour monter un deck déjà construit à la main ou
remplacer un proxy par un exemplaire obtenu depuis. L'entrée de collection est
alors créée ou incrémentée dans la même transaction que la ligne.

Les ajouts respectent en plus la comptabilité du stock (`app.services.stock`) :
un deck ne consomme que des exemplaires disponibles, et ne joue des proxies que
si `deck.proxy_allowed` l'autorise (Lot 4 : propriété du deck, pas de l'entrée
de collection).

Légalité (cf. `app.services.vtes_rules`) : calculée à la demande, jamais
bloquante pendant la construction — un brouillon est incomplet par nature.

Statut (Lot 17, P11) : calculé à chaque lecture, jamais saisi ni stocké. Un deck
est `active` (« Complet ») s'il est légal le jour UTC courant et ne joue aucun
proxy, `draft` (« En préparation ») sinon (`vtes_rules.deck_status`). Le champ
`status` des écritures est accepté et ignoré ; la colonne `deck.status` n'est plus
lue ni écrite (attribut ORM `legacy_status`). Le statut calculé est posé sur
l'objet `Deck` sous le nom transitoire `status` (`attach_status`), que lisent les
schémas de réponse et l'export de compte.

Autorisation de proxy (Lot 17, P12) : une écriture de ligne qui fait passer un
deck autorisant les proxies de « En préparation » à « Complet » retire
`proxy_allowed` dans la même transaction (`_drop_proxy_on_completion` pour une
route de cartes ; pour `/sync`, une décision par deck à la fin du lot,
`settle_proxy_watch`). Un deck
déjà complet, ou illégal, garde son autorisation.

Identité : deux decks peuvent porter le même nom, un **discriminant** de quatre
chiffres tiré par le serveur les distingue (« Malkavien 2022#8561 »). Il est
conservé au renommage, sauf si le nouveau couple (nom, discriminant) est déjà
pris. Le tirage évite les valeurs prises et **réessaie** si la base refuse quand
même (course entre deux requêtes) ; `pick_discriminator` est injectable pour
tester ces deux chemins sans dépendre du hasard.

Cycle de vie : un deck s'archive (`PATCH archived: true` : il sort des listes par
défaut, n'est plus modifiable sauf pour être désarchivé, garde ses exemplaires),
puis se supprime *depuis l'archive*. La suppression est logique : la ligne reste,
la decklist migre de `deck_card` vers `deleted_deck_card` (figée, sans plus rien
réserver dans le stock) et `deleted_at` est posé. Un deck supprimé reste lisible
par son identifiant, jamais en liste, et n'accepte plus aucune écriture.

**Portée par compte (Lot 6).** Toute fonction de ce module prend `user_id` en
paramètre obligatoire, sans valeur par défaut. Un deck d'un autre compte,
vivant ou supprimé, n'existe pas pour ce module : il rend 404 avec le même
message qu'un identifiant inconnu (`_get_deck`), jamais 403. Le discriminant
est unique par (compte, nom) — D2 de `docs/lots/06-comptes/plan.md` — : le tirage
et le 409 d'épuisement ne regardent que les decks du compte courant.
"""

import random
from collections.abc import Callable, Collection
from datetime import UTC, date, datetime

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import (
    Card,
    CardCategory,
    CardCopy,
    Deck,
    DeckCard,
    DeckStatus,
    DeckVersion,
    DeckVersionCard,
    DeletedDeckCard,
)
from app.models.base import utcnow
from app.schemas.base import MAX_DB_INT
from app.schemas.catalog import CardSummary
from app.schemas.collection import (
    DeckCardCreate,
    DeckCardRead,
    DeckCardReprint,
    DeckCardUpdate,
    DeckCreate,
    DeckDetailRead,
    DeckLegality,
    DeckListState,
    DeckRead,
    DeckUpdate,
    DeckVersionLegality,
    DeckVersionRead,
)
from app.services import (
    catalog,
    deck_versions,
    inventories,
    loans,
    shares,
    stock,
    vtes_rules,
)
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.text_search import contains_folded, folded_order

_COMPOSITION_CONFLICT = "La composition du deck contredit la collection."
_WRITE_CONFLICT = "Le deck n'a pas pu être enregistré (écriture concurrente)."

# Espace des discriminants : « 0001 » à « 9999 » (« 0000 » est exclu par la base).
DISCRIMINATOR_COUNT = 9999
# Essais avant de renoncer, quand la base refuse un tirage que le service croyait
# libre. En usage mono-utilisateur, un seul essai suffit ; vingt est un plafond.
DISCRIMINATOR_ATTEMPTS = 20
_ALL_DISCRIMINATORS = tuple(f"{number:04d}" for number in range(1, 10_000))

type Picker = Callable[[Collection[str]], str]


def pick_discriminator(taken: Collection[str]) -> str:
    """Un discriminant au hasard parmi ceux que `taken` ne contient pas."""
    taken = set(taken)
    return random.choice([d for d in _ALL_DISCRIMINATORS if d not in taken])


def _taken_discriminators(
    db: Session, user_id: int, name: str, *, excluding_id: int | None = None
) -> set[str]:
    """Discriminants déjà portés par ce nom, pour ce compte — decks supprimés compris.

    L'unicité (compte, nom, discriminant) vaut sur tous les decks du compte
    (Lot 6, D2) : un deck supprimé garde son identité d'affichage, rien ne la
    réattribue ; les decks des autres comptes n'entrent jamais dans ce calcul.
    """
    stmt = select(Deck.discriminator).where(Deck.user_id == user_id, Deck.name == name)
    if excluding_id is not None:
        stmt = stmt.where(Deck.id != excluding_id)
    return set(db.scalars(stmt))


def _write_with_discriminator[T](
    db: Session,
    user_id: int,
    name: str,
    write: Callable[[str], T],
    *,
    excluding_id: int | None = None,
    preferred: str | None = None,
    pick: Picker | None = None,
) -> T:
    """Appelle `write(discriminant)` jusqu'à ce que la base accepte le couple.

    `preferred` est essayé en premier s'il est libre (renommage : on garde
    l'identité) ; sinon, et après tout refus de la base, on en tire un autre.
    `write` doit finir par un `flush` pour que le refus survienne ici : la
    session est alors annulée (`rollback`) et `write` rejoué en entier, il doit
    donc pouvoir se répéter sur un état rechargé.

    409 si le nom a épuisé ses 9999 discriminants **pour ce compte**, ou après
    `DISCRIMINATOR_ATTEMPTS` refus de la base.
    """
    draw = pick or pick_discriminator
    candidate = preferred
    for _ in range(DISCRIMINATOR_ATTEMPTS):
        taken = _taken_discriminators(db, user_id, name, excluding_id=excluding_id)
        if len(taken) >= DISCRIMINATOR_COUNT:
            raise ConflictError(
                f"Les {DISCRIMINATOR_COUNT} discriminants du nom {name!r} sont tous "
                "pris : choisir un autre nom."
            )
        if candidate is None or candidate in taken:
            candidate = draw(taken)
        try:
            return write(candidate)
        except IntegrityError:
            db.rollback()  # course : un autre deck a pris le couple entre-temps
            candidate = None
    raise ConflictError(
        f"Aucun discriminant libre n'a pu être attribué au nom {name!r} après "
        f"{DISCRIMINATOR_ATTEMPTS} essais : réessayer."
    )


def _get_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """Un deck lisible du compte : vivant, archivé ou supprimé (lecture seule).

    Un deck d'un autre compte n'existe pas pour ce service : même 404, même
    message qu'un identifiant inconnu (`docs/lots/06-comptes/decisions.md`) — jamais
    403.
    """
    deck = db.get(Deck, deck_id)
    if deck is None or deck.user_id != user_id:
        raise NotFoundError(f"Deck {deck_id} introuvable.")
    return deck


def _get_live_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """Un deck non supprimé (archivé ou non) : la base de toute écriture."""
    deck = _get_deck(db, user_id, deck_id)
    if deck.deleted_at is not None:
        raise ConflictError(
            f"Le deck {deck_id} est supprimé : il n'est plus consultable qu'en "
            "lecture seule."
        )
    return deck


def _get_editable_deck(db: Session, user_id: int, deck_id: int) -> Deck:
    """Un deck vivant et non archivé : celui dont on peut changer la composition."""
    deck = _get_live_deck(db, user_id, deck_id)
    if deck.archived_at is not None:
        raise ConflictError(
            f"Le deck {deck_id} est archivé : le désarchiver (`archived: false`) "
            "avant de le modifier."
        )
    return deck


def _today() -> date:
    return datetime.now(UTC).date()


def _legality_fields(entries: Collection[tuple[Card, int]], on: date) -> dict:
    """Verdict des cinq règles du §5 sur des couples (carte, quantité), à la date `on`.

    Commun à la composition vivante et à une version figée (Lot 8, P11) : une carte
    peut figurer sur plusieurs couples (deux langues d'une ligne vivante), elle
    n'est alors comptée qu'une fois pour les groupes et les dates.
    """
    crypt = sum(n for card, n in entries if card.category is CardCategory.CRYPT)
    library = sum(n for card, n in entries if card.category is CardCategory.LIBRARY)
    cards = {card.id: card for card, _ in entries}.values()
    numbers = sorted({
        number
        for card in cards
        if card.category is CardCategory.CRYPT
        and (number := vtes_rules.crypt_group(card.group_code)) is not None
    })

    def label(card: Card) -> str:
        return vtes_rules.card_label(card.name, card.group_code, card.advanced)

    # Les règles de date sont évaluées **par carte** : on leur passe l'identifiant
    # (en texte) à la place du libellé, qui n'identifie pas une carte (deux
    # cartes homonymes ont le même). Les libellés ne servent qu'aux `issues`.
    banned_ids = set(
        vtes_rules.banned_cards(((str(c.id), c.banned_on) for c in cards), on)
    )
    early_ids = set(
        vtes_rules.not_yet_legal_cards(((str(c.id), c.legal_from) for c in cards), on)
    )

    def faulty(ids: set[str]) -> list[Card]:
        return sorted(
            (c for c in cards if str(c.id) in ids),
            key=lambda c: (c.name, c.group_code or "", c.advanced, c.id),
        )

    banned = faulty(banned_ids)
    early = faulty(early_ids)

    issues = vtes_rules.deck_issues(
        crypt,
        library,
        crypt_groups=numbers,
        banned={label(c) for c in banned},
        not_yet_legal={label(c) for c in early},
    )
    return {
        "evaluated_on": on,
        "crypt_count": crypt,
        "library_count": library,
        "crypt_minimum": vtes_rules.CRYPT_MINIMUM,
        "library_minimum": vtes_rules.LIBRARY_MINIMUM,
        "library_maximum": vtes_rules.LIBRARY_MAXIMUM,
        "crypt_groups": [f"G{number}" for number in numbers],
        "banned_cards": [CardSummary.model_validate(c) for c in banned],
        "not_yet_legal_cards": [CardSummary.model_validate(c) for c in early],
        "is_legal": not issues,
        "issues": issues,
    }


def get_legality(
    db: Session, user_id: int, deck_id: int, on: date | None = None
) -> DeckLegality:
    """Verdict de légalité à la date `on` (aujourd'hui UTC par défaut).

    Calculé sur la composition **vivante** : un deck supprimé est refusé (409).
    """
    _get_live_deck(db, user_id, deck_id)
    lines = db.scalars(
        select(DeckCard)
        .where(DeckCard.deck_id == deck_id)
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).all()
    entries = [(line.card, line.quantity) for line in lines]
    return DeckLegality(deck_id=deck_id, **_legality_fields(entries, on or _today()))


def get_version_legality(
    db: Session, user_id: int, deck_id: int, number: int, on: date | None = None
) -> DeckVersionLegality:
    """Verdict de légalité d'une version jouée à la date `on` (Lot 8, P11).

    La liste figée ne change jamais : la question est « était-elle légale ce
    jour-là ? », d'où une date passée par l'appelant (celle du tournoi), le jour
    UTC par défaut. Lisible pour un deck supprimé, comme ses versions ; 404 pour
    un numéro que le deck n'a pas.
    """
    _get_deck(db, user_id, deck_id)
    version = db.scalars(
        select(DeckVersion)
        .where(DeckVersion.deck_id == deck_id, DeckVersion.number == number)
        .options(
            selectinload(DeckVersion.cards)
            .joinedload(DeckVersionCard.card)
            .joinedload(Card.clan)
        )
    ).first()
    if version is None:
        raise NotFoundError(f"Version {number} du deck {deck_id} introuvable.")
    entries = [(line.card, line.quantity) for line in version.cards]
    return DeckVersionLegality(
        deck_id=deck_id,
        deck_version_id=version.id,
        number=version.number,
        **_legality_fields(entries, on or _today()),
    )


def _compute_status(lines: Collection[DeckCard | DeletedDeckCard], on: date):
    """Statut d'un deck d'après ses lignes (vivantes ou figées), au jour `on`."""
    entries = [(line.card, line.quantity) for line in lines]
    proxies = sum(line.proxy_quantity for line in lines)
    return vtes_rules.deck_status(
        is_legal=_legality_fields(entries, on)["is_legal"], proxy_count=proxies
    )


def _proxy_total(db: Session, deck_id: int) -> int:
    """Somme des proxies des lignes vivantes du deck : une requête, sans carte."""
    return db.scalar(
        select(func.coalesce(func.sum(DeckCard.proxy_quantity), 0)).where(
            DeckCard.deck_id == deck_id
        )
    )


def _current_status(db: Session, deck_id: int) -> DeckStatus:
    """Statut calculé du deck sur ses lignes vivantes, au jour UTC courant."""
    lines = db.scalars(
        select(DeckCard)
        .where(DeckCard.deck_id == deck_id)
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).all()
    return _compute_status(lines, _today())


_PROXY_WATCH = "proxy_watch"


def begin_proxy_watch(db: Session) -> None:
    """Passe la session en mode « fin de lot » (`/sync`, Lot 17, P12).

    Tant que la veille est ouverte, les écritures de ligne ne décident plus du
    retrait de l'autorisation de proxy : elles notent seulement le statut de
    chaque deck qu'elles touchent, à la première écriture du lot. `settle_proxy_watch`
    décide ensuite, une fois par deck, sur le résultat du lot entier.
    """
    db.info[_PROXY_WATCH] = {}


def settle_proxy_watch(db: Session) -> None:
    """Ferme la veille et retire l'autorisation des decks devenus complets.

    Un deck est retiré s'il était « En préparation » à sa première écriture du lot,
    s'il est « Complet » maintenant et s'il autorise encore les proxies. Une
    opération intermédiaire qui l'a rendu complet un instant (retrait d'un
    proxy avant qu'un autre n'arrive) n'y change rien : seul le résultat compte.
    """
    watch: dict[int, DeckStatus] = db.info.pop(_PROXY_WATCH, {})
    for deck_id, before in watch.items():
        deck = db.get(Deck, deck_id)
        if deck is not None and deck.deleted_at is None and deck.proxy_allowed:
            _drop_if_completed(db, deck, before)
    db.commit()


def _status_before_write(db: Session, deck: Deck) -> DeckStatus | None:
    """Statut du deck avant une écriture de cartes, si le retrait peut avoir lieu.

    Lot 17, P12, route de cartes en ligne : `None` quand le deck n'autorise pas
    les proxies (rien à retirer, aucun calcul). Un deck qui joue au moins un proxy
    est « En préparation » sans autre calcul ; seul un deck autorisé et sans
    proxy demande la légalité. Dans un lot `/sync` (veille ouverte), le statut est
    noté une fois par deck, quelle que soit l'autorisation du moment (une
    `deck.update` du lot peut la poser), et rien n'est rendu : la décision est celle
    de `settle_proxy_watch`.
    """
    watch = db.info.get(_PROXY_WATCH)
    if watch is not None:
        if deck.id not in watch:
            watch[deck.id] = (
                DeckStatus.DRAFT
                if _proxy_total(db, deck.id)
                else _current_status(db, deck.id)
            )
        return None
    if not deck.proxy_allowed:
        return None
    if _proxy_total(db, deck.id):
        return DeckStatus.DRAFT
    return _current_status(db, deck.id)


def _drop_if_completed(db: Session, deck: Deck, before: DeckStatus | None) -> None:
    """Retire `proxy_allowed` si le deck était en préparation et est complet."""
    if before is not DeckStatus.DRAFT:
        return
    db.flush()
    if _proxy_total(db, deck.id):
        return
    if _current_status(db, deck.id) is DeckStatus.ACTIVE:
        deck.proxy_allowed = False


def _drop_proxy_on_completion(
    db: Session, deck: Deck, before: DeckStatus | None
) -> None:
    """Retire `proxy_allowed` si l'écriture rend « Complet » un deck « En préparation ».

    Lot 17, P12, appelée par chaque écriture de ligne en ligne, avant son commit,
    dans la même transaction. Contrôle bon marché d'abord (aucun proxy après), la
    légalité ensuite, au même jour UTC que la lecture (`deck_status`). Un deck
    déjà complet avant l'écriture, ou illégal après, garde son autorisation. Dans
    un lot `/sync`, `before` est toujours `None` : la décision est de fin de lot.
    """
    _drop_if_completed(db, deck, before)

_STATUS_CHUNK = 500  # decks par requête : sous la limite de variables de SQLite


def attach_status(db: Session, decks: Collection[Deck], on: date | None = None) -> None:
    """Pose sur chaque deck son statut calculé, attribut transitoire `status`.

    Une requête de lignes (avec carte et clan) par groupe de decks, vivants d'un
    côté (`deck_card`), supprimés de l'autre (`deleted_deck_card`) : pas de N+1.
    """
    day = on or _today()
    by_deck: dict[int, list[DeckCard | DeletedDeckCard]] = {d.id: [] for d in decks}
    for line_type, deleted in ((DeckCard, False), (DeletedDeckCard, True)):
        ids = [d.id for d in decks if (d.deleted_at is not None) is deleted]
        for start in range(0, len(ids), _STATUS_CHUNK):
            chunk = ids[start : start + _STATUS_CHUNK]
            rows = db.scalars(
                select(line_type)
                .where(line_type.deck_id.in_(chunk))
                .options(joinedload(line_type.card).joinedload(Card.clan))
            )
            for line in rows:
                by_deck[line.deck_id].append(line)
    for deck in decks:
        deck.status = _compute_status(by_deck[deck.id], day)


def list_decks(
    db: Session,
    user_id: int,
    *,
    status: DeckStatus | None = None,
    q: str | None = None,
    state: DeckListState = DeckListState.ACTIVE,
) -> list[Deck]:
    """Decks non supprimés du compte, selon `state` : non archivés, archivés ou tous.

    Le statut est calculé (Lot 17, P11) : `status` filtre après le calcul."""
    stmt = select(Deck).where(Deck.user_id == user_id, Deck.deleted_at.is_(None))
    if state is DeckListState.ACTIVE:
        stmt = stmt.where(Deck.archived_at.is_(None))
    elif state is DeckListState.ARCHIVED:
        stmt = stmt.where(Deck.archived_at.is_not(None))
    if q:
        stmt = stmt.where(contains_folded(Deck.name, q))
    stmt = stmt.order_by(*folded_order(Deck.name), Deck.discriminator, Deck.id)
    found = list(db.scalars(stmt))
    attach_status(db, found)
    if status is not None:
        found = [deck for deck in found if deck.status is status]
    return found


def list_deck_versions(
    db: Session, user_id: int, deck_id: int
) -> list[DeckVersionRead]:
    """Les versions jouées d'un deck (Lot 8, A4) ; lisible aussi pour un deck
    supprimé, vide pour un deck jamais joué."""
    _get_deck(db, user_id, deck_id)
    return deck_versions.read_versions(db, deck_id)


def get_deck_detail(db: Session, user_id: int, deck_id: int) -> DeckDetailRead:
    """Un deck et sa composition ; un deck supprimé se lit depuis sa decklist figée."""
    deck = _get_deck(db, user_id, deck_id)
    line_type = DeletedDeckCard if deck.deleted_at is not None else DeckCard
    lines = db.scalars(
        select(line_type)
        .where(line_type.deck_id == deck_id)
        .options(joinedload(line_type.card).joinedload(Card.clan))
    ).all()
    deck.status = _compute_status(lines, _today())
    cards = [DeckCardRead.model_validate(line) for line in lines]
    cards.sort(
        key=lambda line: (
            line.card.category is not CardCategory.CRYPT,
            line.card.name,
            line.language_code,
        )
    )
    return DeckDetailRead(**DeckRead.model_validate(deck).model_dump(), cards=cards)


def create_deck(
    db: Session, user_id: int, payload: DeckCreate, *, pick: Picker | None = None
) -> Deck:
    data = payload.model_dump(exclude={"status"})  # le statut se calcule (P11)

    def write(discriminator: str) -> Deck:
        # Lot 14 (A3) : tout deck puise dans « Non rangé » ; résolu ici, après
        # un éventuel `rollback` de la tentative précédente.
        deck = Deck(
            user_id=user_id,
            **data,
            discriminator=discriminator,
            inventory_id=inventories.unsorted_id(db, user_id),
        )
        db.add(deck)
        db.flush()  # l'INSERT part ici : la base a le dernier mot sur l'unicité
        return deck

    deck = _write_with_discriminator(db, user_id, payload.name, write, pick=pick)
    commit_or_conflict(db, _WRITE_CONFLICT)
    attach_status(db, [deck])
    return deck


def update_deck(
    db: Session,
    user_id: int,
    deck_id: int,
    payload: DeckUpdate,
    *,
    pick: Picker | None = None,
) -> Deck:
    """Modifie un deck, et l'archive ou le désarchive (`archived`).

    Un deck archivé n'accepte qu'un désarchivage (`archived: false`, seul ou
    accompagné d'autres champs, appliqués après). Sans lui, tout champ autre
    qu'`archived` est refusé (409) ; `archived: true` seul sur un deck déjà
    archivé reste un 200 sans effet, la date d'origine étant conservée.
    """
    deck = _get_live_deck(db, user_id, deck_id)
    # `status` est accepté et ignoré (P11) : retiré avant tout contrôle.
    changes = payload.model_dump(exclude_unset=True, exclude={"status"})
    archived: bool | None = changes.pop("archived", None)

    if deck.archived_at is not None and archived is not False and changes:
        _get_editable_deck(db, user_id, deck_id)  # lève le 409 « archivé »

    if changes.get("proxy_allowed") is False and deck.proxy_allowed:
        proxies = db.scalar(
            select(func.count())
            .select_from(DeckCard)
            .where(DeckCard.deck_id == deck_id, DeckCard.proxy_quantity > 0)
        )
        if proxies:
            raise ConflictError(
                f"{proxies} ligne(s) du deck {deck_id} jouent un proxy : les "
                "retirer avant d'interdire les proxies."
            )

    def apply() -> None:
        for field, value in changes.items():
            setattr(deck, field, value)
        if archived is True and deck.archived_at is None:
            deck.archived_at = utcnow()
        elif archived is False:
            deck.archived_at = None

    renaming = "name" in changes and changes["name"] != deck.name
    if renaming:

        def write(discriminator: str) -> None:
            apply()
            deck.discriminator = discriminator
            db.flush()

        _write_with_discriminator(
            db,
            user_id,
            changes["name"],
            write,
            excluding_id=deck_id,
            preferred=deck.discriminator,
            pick=pick,
        )
    else:
        apply()
    commit_or_conflict(db, _WRITE_CONFLICT)
    # Relu depuis la base, comme le fera un GET : sans cela `updated_at` (posé
    # côté Python, avec fuseau) et `archived_at` sortiraient autrement que lus.
    db.refresh(deck)
    attach_status(db, [deck])
    return deck


def delete_deck(db: Session, user_id: int, deck_id: int) -> None:
    """Suppression **logique**, possible seulement depuis l'archive.

    En une transaction : la decklist est recopiée dans `deleted_deck_card`, les
    lignes vivantes sont supprimées (le stock est libéré, proxies compris) et
    `deleted_at` est posé. Le deck et ses participations restent en base : un
    deck joué garde son historique. Ses liens publics vivants sont retirés dans la
    même transaction, ses liens figés restent (Lot 13, P5).
    """
    deck = _get_live_deck(db, user_id, deck_id)
    if deck.archived_at is None:
        raise ConflictError(
            f"Le deck {deck_id} n'est pas archivé : l'archiver avant de le supprimer."
        )
    lines = db.scalars(select(DeckCard).where(DeckCard.deck_id == deck_id)).all()
    for line in lines:
        db.add(
            DeletedDeckCard(
                deck_id=deck_id,
                card_id=line.card_id,
                language_code=line.language_code,
                card_set_id=line.card_set_id,
                quantity=line.quantity,
                proxy_quantity=line.proxy_quantity,
            )
        )
        db.delete(line)
        # D14 : les exemplaires prêtés depuis ce deck passent sur son rangement.
        loans.release_beyond_deck_line(
            db, user_id, deck, line.card_id, line.language_code, line.card_set_id
        )
    deck.deleted_at = utcnow()
    # Un deck supprimé ne puise plus dans aucun rangement (Lot 14, A3).
    deck.inventory_id = None
    # Lot 13, P5 : les liens vivants tombent avec le deck, ses figés restent.
    shares.revoke_live_shares(db, deck_id)
    db.commit()


def _load_line(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> DeckCard:
    line = db.scalars(
        select(DeckCard)
        .where(
            DeckCard.deck_id == deck_id,
            DeckCard.user_id == user_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
        .options(joinedload(DeckCard.card).joinedload(Card.clan))
    ).one_or_none()
    if line is None:
        raise NotFoundError(
            f"La carte {card_id} en {language_code} (extension {card_set_id}) "
            f"n'est pas dans le deck {deck_id}."
        )
    return line


def _check_acquisition(acquired: int, real_before: int, real_after: int) -> None:
    """Un exemplaire acquis depuis un deck doit être consommé par sa ligne.

    `acquired_quantity` ne peut dépasser ce que l'écriture ajoute d'exemplaires
    réels à la ligne (`real_after - real_before`, une ligne neuve partant de
    0). Au-delà, ce serait une écriture de stock déguisée, qui relève de
    `/stock`. Corollaire voulu : rejouer à l'identique un `PATCH` qui acquiert
    rend un 422 au lieu de compter deux fois les mêmes cartes.
    """
    added = max(real_after - real_before, 0)
    if acquired > added:
        raise InvalidRequestError(
            f"acquired_quantity ({acquired}) dépasse les exemplaires réels que "
            f"l'écriture ajoute à la ligne ({added}) : un exemplaire acquis "
            "depuis un deck est consommé par sa ligne ; pour enrichir la "
            "collection seule, passer par le stock.",
            loc=("body", "acquired_quantity"),
        )


def _check_allocation(
    db: Session,
    user_id: int,
    deck_id: int,
    deck: Deck,
    copy: CardCopy | None,
    card_id: int,
    language_code: str,
    card_set_id: int,
    quantity: int,
    proxy_quantity: int,
    acquired: int = 0,
) -> None:
    """La ligne demandée tient-elle dans le stock, et le deck joue-t-il les proxies ?

    `copy` est nul quand l'entrée de collection n'existe pas encore : soit
    l'écriture la crée (`acquired > 0`), soit la ligne est intégralement en
    proxy et n'en a besoin d'aucune (Lot 4b, piste A1). Les exemplaires acquis
    comptent dans le possédé avant le contrôle de disponibilité, et le total ne
    doit pas dépasser `MAX_DB_INT` (409, comme un versement de produit).

    `allocated_real` est calculé **inconditionnellement**, sur la clé (carte,
    langue, extension) plutôt que sur `copy` : depuis A1, une ligne peut
    exister sans entrée de collection, et sauter ce calcul quand `copy` est nul
    sur-allouerait silencieusement (bug latent que A1 rend actif, cf. le
    rapport d'incident). `allocated_real` traite une clé sans aucune ligne
    comme une somme vide (`coalesce(..., 0)`), donc l'appel reste sûr même
    avant toute écriture.
    """
    if proxy_quantity and not deck.proxy_allowed:
        raise ConflictError(
            f"Le deck {deck_id} n'autorise pas les proxies : l'autoriser "
            "(`proxy_allowed`) avant d'en jouer."
        )
    owned = (copy.quantity_owned if copy is not None else 0) + acquired
    if owned > MAX_DB_INT:
        raise ConflictError(
            f"L'acquisition porterait l'entrée de collection à {owned} "
            f"exemplaire(s), au-delà du plafond de {MAX_DB_INT}."
        )
    # D19, C20 : une carte empruntée qui sert la ligne compte parmi ses réels
    # sans les prendre à la collection ; seuls les réels possédés se contrôlent.
    real = max(
        quantity
        - proxy_quantity
        - loans.borrowed_in_deck(
            db, user_id, deck_id, card_id, language_code, card_set_id
        ),
        0,
    )
    allocated = stock.allocated_real(
        db,
        user_id,
        deck.inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id=deck_id,
    )
    available = owned - allocated
    if real > available:
        raise ConflictError(
            f"Exemplaires insuffisants : {real} réel(s) demandé(s), "
            f"{max(available, 0)} disponible(s) sur {owned} possédé(s) "
            "(le reste est alloué à d'autres decks)."
        )


def _acquire(
    db: Session,
    user_id: int,
    inventory_id: int,
    copy: CardCopy | None,
    card_id: int,
    language_code: str,
    card_set_id: int,
    acquired: int,
) -> None:
    """Ajoute `acquired` exemplaires à la collection du compte, créant l'entrée
    au besoin.

    Appelé après tous les contrôles, dans la transaction de la ligne : le
    commit de la ligne valide les deux, un refus de la base annule les deux.
    L'entrée créée l'est dans le rangement du deck (Lot 14, A4).
    """
    if not acquired:
        return
    if copy is None:
        db.add(
            CardCopy(
                user_id=user_id,
                inventory_id=inventory_id,
                card_id=card_id,
                language_code=language_code,
                card_set_id=card_set_id,
                quantity_owned=acquired,
                notes=None,
            )
        )
    else:
        copy.quantity_owned += acquired


def _deck_copy(
    db: Session, deck: Deck, card_id: int, language_code: str, card_set_id: int
) -> CardCopy | None:
    """L'entrée de collection que la ligne consomme : celle du rangement d'où
    le deck puise (Lot 14, A2 et A3), ou `None`."""
    return db.get(
        CardCopy,
        (deck.user_id, deck.inventory_id, card_id, language_code, card_set_id),
    )


def _commit(db: Session, message: str = _COMPOSITION_CONFLICT) -> None:
    """Commit dont le refus d'intégrité devient un 409.

    Filet : la base refuse ce que le service aurait laissé passer (course).
    """
    commit_or_conflict(db, message)


def add_card(
    db: Session, user_id: int, deck_id: int, payload: DeckCardCreate
) -> DeckCard:
    """Ajoute une ligne au deck, et au besoin les exemplaires acquis au stock.

    Une ligne qui consomme au moins un exemplaire réel
    (`quantity > proxy_quantity`) exige l'entrée de collection correspondante :
    sans `acquired_quantity`, elle doit déjà exister (409 sinon) ; avec, elle
    est créée à ce nombre d'exemplaires si elle manque, incrémentée sinon (la
    langue doit alors exister, 404). Une ligne **intégralement en proxy**
    (`quantity == proxy_quantity`) ne consomme aucun exemplaire réel : elle est
    acceptée même sans entrée de collection, et n'en crée aucune (Lot 4b,
    piste A1,
    `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`) —
    `docs/lots/00-02-socle/decisions.md` (décision 2) se lit désormais « une carte doit
    être en
    collection pour qu'un deck en consomme un exemplaire réel ».
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(payload.language_code)
    acquired = payload.acquired_quantity
    if db.get(Card, payload.card_id) is None:
        raise NotFoundError(f"Carte {payload.card_id} introuvable.")
    catalog.get_printing(db, payload.card_id, payload.card_set_id)
    copy = _deck_copy(db, deck, payload.card_id, code, payload.card_set_id)
    if db.get(DeckCard, (deck_id, payload.card_id, code, payload.card_set_id)):
        raise ConflictError(
            f"La carte {payload.card_id} en {code} est déjà dans le deck : "
            "modifier sa ligne."
        )
    if copy is None:
        if payload.quantity > payload.proxy_quantity and not acquired:
            raise ConflictError(
                f"La carte {payload.card_id} n'est pas en collection en {code} : "
                "l'ajouter au stock avant de l'utiliser dans un deck, ou déclarer "
                "les exemplaires acquis avec la ligne (`acquired_quantity`)."
            )
        # La langue doit exister même pour une ligne tout-proxy sans entrée :
        # `language_code` reste une clé de la ligne (FK simple vers `language`
        # depuis le Lot 4b, piste A1), donnée sinon en 404 lisible plutôt qu'en
        # 409 générique de contrainte.
        catalog.get_language(db, code)
    _check_acquisition(acquired, 0, payload.quantity - payload.proxy_quantity)
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        copy,
        payload.card_id,
        code,
        payload.card_set_id,
        payload.quantity,
        payload.proxy_quantity,
        acquired,
    )

    before = _status_before_write(db, deck)
    _acquire(
        db,
        user_id,
        deck.inventory_id,
        copy,
        payload.card_id,
        code,
        payload.card_set_id,
        acquired,
    )
    db.add(
        DeckCard(
            deck_id=deck_id,
            user_id=user_id,
            card_id=payload.card_id,
            language_code=code,
            card_set_id=payload.card_set_id,
            quantity=payload.quantity,
            proxy_quantity=payload.proxy_quantity,
        )
    )
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    return _load_line(db, user_id, deck_id, payload.card_id, code, payload.card_set_id)


def update_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: DeckCardUpdate,
) -> DeckCard:
    """Modifie une ligne ; `acquired_quantity` ajoute des exemplaires au stock.

    Convertir `n` proxies en vraies cartes : `proxy_quantity` baisse de `n` et
    `acquired_quantity` vaut `n`. Avant le Lot 4b, l'entrée de collection
    existait forcément puisque la ligne la référençait par une clé étrangère
    composite ; depuis la piste A1, une ligne intégralement en proxy peut
    exister sans entrée
    (`docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`).
    Elle est incrémentée si elle existe, créée au besoin sinon — `_acquire` et
    `_check_allocation` traitent déjà ce cas sans condition sur `copy`.
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(language_code)
    line = _load_line(db, user_id, deck_id, card_id, code, card_set_id)
    # `status` est accepté et ignoré (P11) : retiré avant tout contrôle.
    changes = payload.model_dump(exclude_unset=True, exclude={"status"})
    acquired = changes.pop("acquired_quantity", 0)
    quantity = changes.get("quantity", line.quantity)
    proxy_quantity = changes.get("proxy_quantity", line.proxy_quantity)

    # Le schéma ne compare que deux valeurs reçues ensemble (cf. DeckCardUpdate) ;
    # ici on dispose de la valeur fusionnée avec la ligne existante.
    if proxy_quantity > quantity:
        raise InvalidRequestError(
            "proxy_quantity ne peut pas dépasser quantity : on ne joue pas plus "
            "de proxies que d'exemplaires dans le deck.",
            loc=("body", "proxy_quantity"),
        )
    borrowed = loans.borrowed_in_deck(db, user_id, deck_id, card_id, code, card_set_id)
    _check_acquisition(
        acquired,
        max(line.quantity - line.proxy_quantity - borrowed, 0),
        max(quantity - proxy_quantity - borrowed, 0),
    )
    copy = _deck_copy(db, deck, card_id, code, card_set_id)
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        copy,
        card_id,
        code,
        card_set_id,
        quantity,
        proxy_quantity,
        acquired,
    )

    before = _status_before_write(db, deck)
    _acquire(db, user_id, deck.inventory_id, copy, card_id, code, card_set_id, acquired)
    line.quantity = quantity
    line.proxy_quantity = proxy_quantity
    loans.release_beyond_deck_line(db, user_id, deck, card_id, code, card_set_id)
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    return line


def remove_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    deck = _get_editable_deck(db, user_id, deck_id)
    line = _load_line(
        db,
        user_id,
        deck_id,
        card_id,
        catalog.normalize_language_code(language_code),
        card_set_id,
    )
    before = _status_before_write(db, deck)
    db.delete(line)
    loans.release_beyond_deck_line(
        db, user_id, deck, line.card_id, line.language_code, line.card_set_id
    )
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    db.commit()


def reprint_card(
    db: Session,
    user_id: int,
    deck_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: DeckCardReprint,
) -> tuple[DeckCard | None, DeckCard]:
    """Change l'impression d'une part d'une ligne, d'un bloc (Lot 18, v2.4).

    Signature fixée à l'étape A1 ; l'implémentation est celle de l'étape B1
    (backend-fastapi), sur la table de cas de `docs/lots/18-impression-proxy/plan.md`
    et les tests de `tests/test_lot18_reprint.py`.

    Rend (ligne d'origine après le changement, nulle si elle a été retirée ;
    ligne de la nouvelle impression). Contrôles, dans cet ordre, avant toute
    écriture :

    1. deck éditable du compte (`_get_editable_deck` : 404 autre compte ou
       inconnu, 409 archivé ou supprimé) ;
    2. langues normalisées ; nouvelle impression identique à l'origine : 422
       (`InvalidRequestError`, `invalid` par `/sync`) ;
    3. ligne d'origine (`_load_line`, 404) ;
    4. nouvelle impression (`catalog.get_printing`, 404) et sa langue
       (`catalog.get_language`, 404) ;
    5. parts de la ligne d'origine : `proxy_quantity <= line.proxy_quantity` et
       `real_quantity <= line.quantity - line.proxy_quantity`, sinon 409 ;
    6. ligne cible fusionnée : quantité au plus `MAX_DB_INT` (422), puis
       `_check_allocation` sur son état final (proxy autorisé, exemplaires
       réels libres dans `deck.inventory_id`), 409 sinon.

    Puis, sous la même transaction : `_status_before_write`, baisse ou retrait
    de la ligne d'origine, création ou fusion de la ligne cible,
    `deck.updated_at`, `_drop_proxy_on_completion`, `_commit`.
    """
    deck = _get_editable_deck(db, user_id, deck_id)
    code = catalog.normalize_language_code(language_code)
    target_code = catalog.normalize_language_code(payload.language_code)
    target_set = payload.card_set_id
    if (target_code, target_set) == (code, card_set_id):
        raise InvalidRequestError(
            "La nouvelle impression est celle de la ligne d'origine : rien à changer.",
            loc=("body", "card_set_id"),
        )
    line = _load_line(db, user_id, deck_id, card_id, code, card_set_id)
    catalog.get_printing(db, card_id, target_set)
    catalog.get_language(db, target_code)
    _check_reprint_parts(line, payload)

    existing = db.get(DeckCard, (deck_id, card_id, target_code, target_set))
    quantity = (existing.quantity if existing else 0) + (
        payload.proxy_quantity + payload.real_quantity
    )
    proxy_quantity = (existing.proxy_quantity if existing else 0) + (
        payload.proxy_quantity
    )
    if quantity > MAX_DB_INT:
        raise InvalidRequestError(
            f"La ligne de la nouvelle impression compterait {quantity} "
            f"exemplaire(s), au-delà du plafond de {MAX_DB_INT}.",
            loc=("body", "proxy_quantity"),
        )
    _check_allocation(
        db,
        user_id,
        deck_id,
        deck,
        _deck_copy(db, deck, card_id, target_code, target_set),
        card_id,
        target_code,
        target_set,
        quantity,
        proxy_quantity,
    )

    before = _status_before_write(db, deck)
    _write_reprint(db, user_id, deck_id, line, existing, target_code, payload)
    loans.release_beyond_deck_line(db, user_id, deck, card_id, code, card_set_id)
    deck.updated_at = utcnow()
    _drop_proxy_on_completion(db, deck, before)
    _commit(db)
    source = (
        _load_line(db, user_id, deck_id, card_id, code, card_set_id)
        if db.get(DeckCard, (deck_id, card_id, code, card_set_id))
        else None
    )
    return source, _load_line(db, user_id, deck_id, card_id, target_code, target_set)


def _check_reprint_parts(line: DeckCard, payload: DeckCardReprint) -> None:
    """La ligne d'origine tient-elle les parts demandées ? Sinon 409 (C6)."""
    if payload.proxy_quantity > line.proxy_quantity:
        raise ConflictError(
            f"La ligne compte {line.proxy_quantity} proxy(s) : "
            f"{payload.proxy_quantity} demandé(s)."
        )
    real = line.quantity - line.proxy_quantity
    if payload.real_quantity > real:
        raise ConflictError(
            f"La ligne compte {real} exemplaire(s) réel(s) : "
            f"{payload.real_quantity} demandé(s)."
        )


def _write_reprint(
    db: Session,
    user_id: int,
    deck_id: int,
    line: DeckCard,
    existing: DeckCard | None,
    target_code: str,
    payload: DeckCardReprint,
) -> None:
    """Baisse ou retire la ligne d'origine, crée ou fusionne la cible."""
    moved = payload.proxy_quantity + payload.real_quantity
    if line.quantity - moved == 0:
        db.delete(line)
        db.flush()
    else:
        line.quantity -= moved
        line.proxy_quantity -= payload.proxy_quantity
    if existing is None:
        db.add(
            DeckCard(
                deck_id=deck_id,
                user_id=user_id,
                card_id=line.card_id,
                language_code=target_code,
                card_set_id=payload.card_set_id,
                quantity=moved,
                proxy_quantity=payload.proxy_quantity,
            )
        )
    else:
        existing.quantity += moved
        existing.proxy_quantity += payload.proxy_quantity
