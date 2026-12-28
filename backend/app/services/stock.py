"""Collection possédée (`/stock`) : une entrée par rangement, carte, langue et
extension.

Lot 4 : la clé (carte, langue, extension) est propagée dans les recherches et
les écritures. `create_copy` vérifie que l'impression (carte × extension)
existe dans le catalogue avant d'écrire (`catalog.get_printing`, 404
lisible) ; la clé étrangère composite vers `card_printing` reste le dernier
filet (409 par `commit_or_conflict`) pour une course entre deux requêtes.

Sémantique du proxy, tranchée au Lot 2 puis déplacée au Lot 4 : l'autorisation
de jouer une carte en proxy n'est plus portée par l'entrée de collection, mais
par le deck (`Deck.proxy_allowed`, cf. `app.services.decks`), choisie selon le
tournoi visé. Le *nombre* de proxies reste porté par la ligne de deck
(`DeckCard.proxy_quantity`) — un proxy n'est pas un exemplaire possédé.

D'où la comptabilité des exemplaires réels : dans un deck, une ligne consomme
`quantity - proxy_quantity` exemplaires du stock ; la somme sur les decks qui
puisent dans un rangement ne doit jamais dépasser `quantity_owned` de l'entrée
de ce rangement (`allocated_real`).

Les decks supprimés logiquement ne comptent plus, sans filtre à écrire : leur
decklist a migré vers `deleted_deck_card`, qui ne référence pas la collection,
leurs lignes vivantes n'existent plus et leur `inventory_id` est nul. Une
entrée de collection n'est retenue que par des decks vivants (archivés
compris) : la supprimer n'est jamais bloquée par un deck supprimé.

**Portée par compte (Lot 6).** Toute fonction de ce module prend `user_id` en
paramètre obligatoire, **sans valeur par défaut** : un oubli doit échouer au
typage, pas compter globalement (`docs/lots/06-comptes/decisions.md`,
`docs/lots/06-comptes/plan.md`,
risques). La comptabilité du stock est reformulée par compte : la somme des
exemplaires réels alloués par les decks vivants **de ce compte** ne dépasse pas
`quantity_owned` de ce compte — jamais les decks d'un autre compte dans la
somme, et le message d'un 409 ne révèle jamais ce qu'un autre compte possède ou
joue (`DeckCard.user_id`, copie de celui du deck, cf. `app.models.collection`).

**Limite connue (reportée au Lot 3, `/sync`)** : la comptabilité du stock est un
« vérifier puis écrire » non atomique. Deux requêtes concurrentes peuvent
chacune constater assez d'exemplaires disponibles et, ensemble, sur-allouer une
entrée (`allocated_real` > `quantity_owned`) ; de même pour la baisse de
`quantity_owned` face à un ajout en deck. Aucune contrainte de base ne
l'interdit (la somme porte sur plusieurs lignes). Sans risque en usage
mono-utilisateur séquentiel, à traiter avec la file de synchronisation, qui
sérialisera les écritures. Les doublons de clé, eux, sont rattrapés par la base
et rendus en 409 (`app.services.persistence`).

**Rangements (Lot 14, A4).** Le rangement est dans la clé de `card_copy` depuis
R20. Toute fonction de ce module le prend en paramètre **obligatoire, sans
valeur par défaut**, après `user_id` : un oubli échoue au typage, comme le
compte au Lot 6. Le service vérifie qu'il est bien au compte (404 sinon, avec
le message d'un identifiant inconnu) ; « Non rangé » par défaut est l'affaire
des routes (`app.services.inventories.resolve_id`), jamais d'ici.
`allocated_real` et `proxies_allocated` ne somment que les decks qui puisent
dans ce rangement (`deck.inventory_id`). Une carte jouée dans un deck ne se
transfère pas : `transfer` est borné par le disponible de la source, et
`/sync` (`stock.transfer`, B2) l'appellera tel quel.
"""

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import Card, CardCategory, CardCopy, Deck, DeckCard
from app.schemas.base import MAX_DB_INT
from app.schemas.collection import (
    BundleDeposit,
    CardCopyCreate,
    CardCopyUpdate,
)
from app.services import catalog, inventories, loans
from app.services.errors import ConflictError, InvalidRequestError, NotFoundError
from app.services.persistence import commit_or_conflict
from app.services.text_search import contains_folded, folded_order


def _deck_card_sum_stmt(
    column,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    excluding_deck_id: int | None = None,
):
    """Requête : somme d'une colonne de `deck_card` sur les decks du compte qui puisent
    dans ce rangement, pour cette clé."""
    stmt = (
        select(func.coalesce(func.sum(column), 0))
        .select_from(DeckCard)
        .join(Deck, Deck.id == DeckCard.deck_id)
        .where(
            DeckCard.user_id == user_id,
            Deck.inventory_id == inventory_id,
            DeckCard.card_id == card_id,
            DeckCard.language_code == language_code,
            DeckCard.card_set_id == card_set_id,
        )
    )
    if excluding_deck_id is not None:
        stmt = stmt.where(DeckCard.deck_id != excluding_deck_id)
    return stmt


def allocated_real(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    *,
    excluding_deck_id: int | None = None,
    excluding_loan_id: int | None = None,
) -> int:
    """Exemplaires de ce rangement qui ne sont plus libres : ceux que prennent
    les decks vivants du compte qui y puisent (réels possédés, hors proxies et
    hors cartes empruntées), plus les exemplaires non rendus des lignes prêtées
    depuis ce rangement (Lot 14b, C5).

    Une ligne prêtée depuis un deck n'y ajoute rien : ses exemplaires sont déjà
    comptés dans le deck (D12). Une carte empruntée qui tient la place d'un
    proxy dans un deck compte parmi les réels de sa ligne mais ne prend rien à
    la collection : `loans.borrowed_in_inventory_decks` la retire (C20).
    `excluding_loan_id` écarte un prêt qu'on s'apprête à réécrire.
    """
    stmt = _deck_card_sum_stmt(
        DeckCard.quantity - DeckCard.proxy_quantity,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id,
    )
    borrowed = loans.borrowed_in_inventory_decks(
        db,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
        excluding_deck_id=excluding_deck_id,
    )
    return (
        int(db.scalar(stmt))
        - borrowed
        + loans.lent_from_inventory(
            db,
            user_id,
            inventory_id,
            card_id,
            language_code,
            card_set_id,
            excluding_loan_id=excluding_loan_id,
        )
    )


def proxies_allocated(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> int:
    """Proxies présents dans les decks vivants du compte qui puisent dans ce
    rangement, pour cette entrée."""
    stmt = _deck_card_sum_stmt(
        DeckCard.proxy_quantity,
        user_id,
        inventory_id,
        card_id,
        language_code,
        card_set_id,
    )
    return int(db.scalar(stmt))


def list_stock(
    db: Session,
    user_id: int,
    *,
    inventory_id: int | None,
    language_code: str | None = None,
    card_set_id: int | None = None,
    category: CardCategory | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[CardCopy]:
    """Les entrées du compte. `inventory_id` est obligatoire mais nullable :
    `None` rend tous les rangements, un identifiant restreint à celui-ci (404
    s'il n'est pas au compte)."""
    stmt = (
        select(CardCopy)
        .join(Card, Card.id == CardCopy.card_id)
        .where(CardCopy.user_id == user_id)
        .options(joinedload(CardCopy.card).joinedload(Card.clan))
    )
    if inventory_id is not None:
        inventories.load(db, user_id, inventory_id)
        stmt = stmt.where(CardCopy.inventory_id == inventory_id)
    if language_code:
        code = catalog.normalize_language_code(language_code)
        stmt = stmt.where(CardCopy.language_code == code)
    if card_set_id is not None:
        stmt = stmt.where(CardCopy.card_set_id == card_set_id)
    if category is not None:
        stmt = stmt.where(Card.category == category)
    if q:
        stmt = stmt.where(contains_folded(Card.name, q))
    stmt = (
        stmt.order_by(
            *folded_order(Card.name),
            Card.group_code,
            Card.id,
            CardCopy.language_code,
            CardCopy.card_set_id,
            CardCopy.inventory_id,
        )
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(stmt))


def get_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> CardCopy:
    """L'entrée de ce rangement pour cette clé (404 si le rangement n'est pas au
    compte, avec le message d'un identifiant inconnu)."""
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(language_code)
    copy = db.scalars(
        select(CardCopy)
        .where(
            CardCopy.user_id == user_id,
            CardCopy.inventory_id == inventory_id,
            CardCopy.card_id == card_id,
            CardCopy.language_code == code,
            CardCopy.card_set_id == card_set_id,
        )
        .options(joinedload(CardCopy.card).joinedload(Card.clan))
    ).one_or_none()
    if copy is None:
        raise NotFoundError(
            f"Aucune entrée de collection pour la carte {card_id} en {code} "
            f"dans l'extension {card_set_id} de ce rangement."
        )
    return copy


def create_copy(
    db: Session, user_id: int, inventory_id: int, payload: CardCopyCreate
) -> CardCopy:
    """Crée l'entrée dans ce rangement. `payload.inventory` n'est pas relu ici :
    l'appelant l'a résolu (`inventories.resolve_ref`)."""
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(payload.language_code)
    if db.get(Card, payload.card_id) is None:
        raise NotFoundError(f"Carte {payload.card_id} introuvable.")
    catalog.get_language(db, code)
    catalog.get_printing(db, payload.card_id, payload.card_set_id)
    copy_key = (user_id, inventory_id, payload.card_id, code, payload.card_set_id)
    if db.get(CardCopy, copy_key) is not None:
        raise ConflictError(
            f"La carte {payload.card_id} est déjà en collection en {code} dans "
            "ce rangement : modifier l'entrée existante."
        )
    copy = CardCopy(
        user_id=user_id,
        inventory_id=inventory_id,
        card_id=payload.card_id,
        language_code=code,
        card_set_id=payload.card_set_id,
        quantity_owned=payload.quantity_owned,
        notes=payload.notes,
    )
    db.add(copy)
    commit_or_conflict(
        db, f"La carte {payload.card_id} est déjà en collection en {code}."
    )
    return get_copy(db, user_id, inventory_id, copy.card_id, code, copy.card_set_id)


def update_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    payload: CardCopyUpdate,
) -> CardCopy:
    copy = get_copy(db, user_id, inventory_id, card_id, language_code, card_set_id)
    changes = payload.model_dump(exclude_unset=True)

    if "quantity_owned" in changes:
        used = allocated_real(
            db, user_id, inventory_id, card_id, copy.language_code, card_set_id
        )
        if changes["quantity_owned"] < used:
            raise ConflictError(
                f"{used} exemplaire(s) sont alloués à des decks ou prêtés : "
                f"impossible de descendre à {changes['quantity_owned']} possédé(s)."
            )
    for field, value in changes.items():
        setattr(copy, field, value)
    db.commit()
    return copy


def delete_copy(
    db: Session,
    user_id: int,
    inventory_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
) -> None:
    """Supprime une entrée, sauf si un deck vivant du compte qui puise dans ce
    rangement en consomme un exemplaire réel.

    Depuis le Lot 4b
    (piste A1, `docs/incidents/2026-09-29-lot4b-ligne-100-pourcent-proxy-refusee.md`),
    une ligne de deck peut exister sans entrée de collection (ligne
    tout-proxy) : la seule
    présence d'une ligne référençant cette clé ne suffit plus à refuser la
    suppression, seule sa consommation réelle (`quantity - proxy_quantity`)
    compte. Sans ça, une ligne née sans entrée empêcherait malgré tout la
    disparition d'une entrée qu'elle ne réserve pas.
    """
    copy = get_copy(db, user_id, inventory_id, card_id, language_code, card_set_id)
    allocated = allocated_real(
        db, user_id, inventory_id, card_id, copy.language_code, card_set_id
    )
    if allocated:
        raise ConflictError(
            f"{allocated} exemplaire(s) réel(s) sont alloués par des ligne(s) "
            "de deck (decks archivés compris) : les retirer des decks d'abord, "
            "ou mettre sa quantité à 0."
        )
    db.delete(copy)
    # Course possible avec un ajout en deck : la base refuse la suppression.
    commit_or_conflict(db, "Cette entrée est utilisée par un deck.")


def deposit_bundle(
    db: Session,
    user_id: int,
    inventory_id: int,
    bundle_id: int,
    payload: BundleDeposit,
) -> list[CardCopy]:
    """Verse le contenu d'un produit dans ce rangement du compte, dans la langue
    donnée.

    Additionne au stock existant de ce rangement (créant les entrées
    manquantes), en une seule transaction. **Non idempotent** : rejouer l'appel
    ajoute le produit une seconde fois — l'idempotence des écritures rejouées
    est l'affaire de `/sync` (Lot 3).

    409 si le résultat dépasserait `MAX_DB_INT` pour une entrée quelconque du
    produit (le plafond que les schémas imposent à `quantity_owned`) : rien
    n'est alors écrit.
    """
    inventories.load(db, user_id, inventory_id)
    code = catalog.normalize_language_code(payload.language_code)
    catalog.get_language(db, code)
    bundle = catalog.get_bundle(db, bundle_id)
    # Chaque carte est rangée sous l'extension du produit (Lot 4) : toute
    # occurrence `precon` d'un produit désigne une impression de cette
    # extension (vérifié sur le catalogue, cf. docs/lots/04-inventaire/plan.md).
    card_set_id = bundle.card_set_id
    contents = catalog.bundle_contents(db, bundle_id)
    if not contents:
        raise ConflictError(
            f"Le produit {bundle_id} n'a pas de contenu connu : rien à verser."
        )

    # Une seule requête pour les entrées déjà en collection (pas de N+1).
    existing = {
        copy.card_id: copy
        for copy in db.scalars(
            select(CardCopy)
            .where(
                CardCopy.user_id == user_id,
                CardCopy.inventory_id == inventory_id,
                CardCopy.card_id.in_([card.id for card, _ in contents]),
                CardCopy.language_code == code,
                CardCopy.card_set_id == card_set_id,
            )
            .options(joinedload(CardCopy.card).joinedload(Card.clan))
        )
    }
    # Contrôle de plafond avant toute écriture : aucune entrée n'est créée ni
    # modifiée si un seul des totaux dépasserait ce que les schémas acceptent.
    for card, per_bundle in contents:
        current = existing[card.id].quantity_owned if card.id in existing else 0
        total = current + per_bundle * payload.count
        if total > MAX_DB_INT:
            raise ConflictError(
                f"Le versement porterait la carte {card.id} à {total} exemplaire(s) "
                f"en {code}, au-delà du plafond de {MAX_DB_INT} : réduire le "
                "nombre de produits."
            )

    copies = []
    for card, per_bundle in contents:
        copy = existing.get(card.id)
        if copy is None:
            # `card` (clan préchargé par `bundle_contents`) sert à la réponse.
            copy = CardCopy(
                user_id=user_id,
                inventory_id=inventory_id,
                card_id=card.id,
                card=card,
                language_code=code,
                card_set_id=card_set_id,
                quantity_owned=0,
                notes=None,
            )
            db.add(copy)
        copy.quantity_owned += per_bundle * payload.count
        copies.append(copy)
    commit_or_conflict(db, "Une entrée de collection a été créée en parallèle.")
    return copies


def _transfer_destination(
    db: Session, source: CardCopy, destination_id: int, quantity: int
) -> CardCopy:
    """L'entrée qui reçoit `quantity` exemplaires, créée au besoin ; 409 si elle
    dépasserait le plafond."""
    key = (
        source.user_id,
        destination_id,
        source.card_id,
        source.language_code,
        source.card_set_id,
    )
    target = db.get(CardCopy, key)
    if target is None:
        target = CardCopy(
            user_id=source.user_id,
            inventory_id=destination_id,
            card_id=source.card_id,
            language_code=source.language_code,
            card_set_id=source.card_set_id,
            quantity_owned=0,
            notes=None,
        )
    total = target.quantity_owned + quantity
    if total > MAX_DB_INT:
        raise ConflictError(
            f"Le transfert porterait la carte {source.card_id} à {total} "
            f"exemplaire(s) en {source.language_code} dans la destination, "
            f"au-delà du plafond de {MAX_DB_INT}."
        )
    return target


def transfer(
    db: Session,
    user_id: int,
    source_id: int,
    destination_id: int,
    card_id: int,
    language_code: str,
    card_set_id: int,
    quantity: int,
) -> tuple[CardCopy | None, CardCopy]:
    """Transfère `quantity` exemplaires d'un rangement à un autre (A5), en une
    transaction ; rend (source, destination), la source étant `None` si le
    transfert l'a vidée (entrée supprimée, note rapprochée de la destination,
    P5).

    404 pour un rangement hors du compte ou une entrée source absente, 409 si
    `quantity` dépasse le disponible à la source (possédé moins ce que les
    decks qui y puisent jouent) ou le plafond de la destination, 422 si source
    et destination sont le même rangement : le schéma ne compare que les deux
    désignations reçues, un identifiant et une référence peuvent viser le même
    rangement. C'est la fonction que `/sync` appellera (`stock.transfer`).
    """
    if source_id == destination_id:
        raise InvalidRequestError(
            "source et destination désignent le même rangement : rien à "
            "transférer.",
            loc=("body", "destination"),
        )
    inventories.load(db, user_id, destination_id)
    source = get_copy(db, user_id, source_id, card_id, language_code, card_set_id)
    allocated = allocated_real(
        db, user_id, source_id, card_id, source.language_code, card_set_id
    )
    available = source.quantity_owned - allocated
    if quantity > available:
        raise ConflictError(
            f"Exemplaires insuffisants : {quantity} à transférer, "
            f"{max(available, 0)} disponible(s) dans ce rangement sur "
            f"{source.quantity_owned} possédé(s) (le reste est joué dans des decks "
            "ou prêté)."
        )
    target = _transfer_destination(db, source, destination_id, quantity)
    target.quantity_owned += quantity
    db.add(target)
    source.quantity_owned -= quantity
    emptied = source.quantity_owned == 0
    if emptied:
        target.notes = inventories.merge_notes(target.notes, source.notes)
        db.delete(source)
    commit_or_conflict(db, "Une entrée de collection a été créée en parallèle.")
    destination = get_copy(
        db, user_id, destination_id, card_id, target.language_code, card_set_id
    )
    return (None if emptied else source), destination
