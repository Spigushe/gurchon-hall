"""Rejeu de la file hors ligne : `POST /sync` (Lot 3).

La sémantique est celle de `app.schemas.sync` et de `docs/reference/sync.md` ;
ce module ne fait que l'appliquer. Il n'écrit **aucune règle métier** : chaque
opération traverse le service qui porte la règle en ligne (`stock`, `decks`),
qui la refuse pour les mêmes raisons et avec le même message.

Déroulé d'un lot, dans `apply_batch` :

1. la transaction d'écriture exclusive est prise (`app.db.locking`), **avant**
   toute lecture — c'est ce qui rend « vérifier puis écrire » sûr et solde la
   limite connue n° 1 de `docs/lots/00-02-socle/decisions.md` pour les lots ;
2. les clés d'idempotence du lot sont cherchées au journal, sous ce verrou (un
   lot concurrent qui porte les mêmes clés a donc déjà été validé, ou attend) ;
3. chaque opération est traitée dans l'ordre reçu, sous son propre point de
   sauvegarde :
   * clé connue et même empreinte : verdict d'alors rendu (`replayed`) ;
   * clé connue, autre empreinte : `mismatched_replay`, rien n'est journalisé
     (la clé appartient déjà à l'autre requête) ;
   * clé neuve : le service est appelé. Une erreur métier (404 / 409 / 422 du
     service en ligne) annule ce qu'il avait écrit et se journalise en refus ;
4. une fois par deck touché par une ligne, le retrait de `proxy_allowed` est décidé
   sur le résultat du lot (Lot 17, P12, `decks.settle_proxy_watch`) ;
5. tout, effets et journal, est validé d'un seul `COMMIT` à la fin. Un refus ne
   bascule donc jamais le lot, et une opération n'est jamais appliquée sans être
   journalisée (sinon son rejeu, un versement de produit par exemple, la
   réappliquerait).

Une erreur **inattendue** (bogue, base indisponible) n'est pas un verdict : elle
n'est pas journalisée comme refus, remonte en 500 et annule tout le lot. Le
client rejoue alors le même lot, ce qui est sans danger.

Langue inconnue : aucun repli n'est fait ici. Le contrat confie le repli sur
`XX` à la file côté client (`POST /langues` n'ayant pas d'équivalent hors
ligne) ; une langue absente du serveur est donc refusée `not_found`, comme
`POST /stock` la refuserait en ligne.
"""

import logging
from collections import Counter
from dataclasses import dataclass
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.db.locking import serialized_writes
from app.models import CardCopy, DeckCard, UserAccount
from app.models.base import utcnow
from app.models.enums import (
    InventoryKind,
    SyncErrorCode,
    SyncOperationStatus,
    SyncOperationType,
    SyncResourceKind,
)
from app.models.sync import SyncOperation
from app.observability import SYNC_LOGGER
from app.schemas.collection import CardCopyCreate, CardCopyUpdate, DeckCardUpdate
from app.schemas.refs import InventoryRef
from app.schemas.sync import (
    AccountSetLocaleOperation,
    AnySyncOperation,
    BundleDepositOperation,
    DeckCardDeleteOperation,
    DeckCardReprintOperation,
    DeckCardUpsertOperation,
    DeckCreateOperation,
    DeckDeleteOperation,
    DeckRef,
    DeckUpdateOperation,
    GameCreateOperation,
    GameDeleteOperation,
    GameUpdateOperation,
    InventoryCreateOperation,
    InventoryDeleteOperation,
    InventoryUpdateOperation,
    LoanCreateOperation,
    LoanDeleteOperation,
    LoanReturnOperation,
    LoanUpdateOperation,
    PlayerCreateOperation,
    PlayerDeleteOperation,
    PlayerUpdateOperation,
    StockDeleteOperation,
    StockTransferOperation,
    StockUpsertOperation,
    SyncOperationError,
    SyncOperationResult,
    SyncOutcome,
    SyncRequest,
    SyncResourceRef,
    SyncResult,
    TournamentCreateOperation,
    TournamentDeleteOperation,
    TournamentUpdateOperation,
    TutorialRecordOperation,
    VenueCreateOperation,
    VenueDeleteOperation,
    VenueUpdateOperation,
    fingerprint,
)
from app.services import (
    auth,
    catalog,
    decks,
    games,
    inventories,
    loans,
    players,
    refs,
    stock,
    tournaments,
    tutorials,
    venues,
)
from app.services.errors import (
    ConflictError,
    DomainError,
    InvalidRequestError,
    NotFoundError,
)
from app.services.refs import UnresolvedClientRef


@dataclass(frozen=True, slots=True)
class Touched:
    """Ressource qu'une opération appliquée a touchée, telle que le journal la garde."""

    kind: SyncResourceKind
    deck_id: int | None = None
    card_id: int | None = None
    language_code: str | None = None
    card_set_id: int | None = None
    bundle_id: int | None = None
    player_id: int | None = None
    venue_id: int | None = None
    tournament_id: int | None = None
    game_id: int | None = None
    inventory_id: int | None = None
    loan_id: int | None = None


# --------------------------------------------------------------------------
# Désignation des decks
# --------------------------------------------------------------------------


def _resolve_deck(db: Session, user_id: int, ref: DeckRef) -> int:
    """Identifiant serveur du deck désigné, par `deck_id` ou par référence client.

    La référence se résout au journal **du compte** (`app.services.refs`), en
    filtrant sur `status = 'applied'` et sur le genre « deck » : une création
    refusée laisse sa trace sans réserver la référence. Le journal étant lu dans
    la transaction du lot, une création faite plus haut dans le même lot est
    déjà visible. Un `deck_id` fourni directement n'est pas vérifié ici : les
    services appelés par `_execute` rendent 404 pour un deck d'un autre compte,
    avec le même message qu'un identifiant inconnu.
    """
    if ref.deck_id is not None:
        return ref.deck_id
    return refs.resolve_client_ref(db, user_id, ref.client_ref, SyncResourceKind.DECK)


# --------------------------------------------------------------------------
# Une opération = un service existant
# --------------------------------------------------------------------------


def _execute(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """Appelle le service de la route en ligne équivalente, pour ce compte."""
    match operation:
        case StockUpsertOperation(data=data):
            return _stock_upsert(db, user_id, data)

        case StockDeleteOperation(
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
            inventory=inventory,
        ):
            code = catalog.normalize_language_code(language_code)
            inventory_id = _inventory_of(db, user_id, inventory)
            stock.delete_copy(db, user_id, inventory_id, card_id, code, card_set_id)
            return Touched(
                SyncResourceKind.CARD_COPY,
                card_id=card_id,
                language_code=code,
                card_set_id=card_set_id,
                inventory_id=inventory_id,
            )

        case DeckCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            deck = decks.create_deck(db, user_id, data)
            return Touched(SyncResourceKind.DECK, deck_id=deck.id)

        case DeckUpdateOperation(deck=ref, data=data):
            deck_id = _resolve_deck(db, user_id, ref)
            decks.update_deck(db, user_id, deck_id, data)
            return Touched(SyncResourceKind.DECK, deck_id=deck_id)

        case DeckDeleteOperation(deck=ref):
            deck_id = _resolve_deck(db, user_id, ref)
            decks.delete_deck(db, user_id, deck_id)
            return Touched(SyncResourceKind.DECK, deck_id=deck_id)

        case DeckCardUpsertOperation(deck=ref, data=data):
            deck_id = _resolve_deck(db, user_id, ref)
            code = catalog.normalize_language_code(data.language_code)
            key = (deck_id, data.card_id, code, data.card_set_id)
            if db.get(DeckCard, key) is None:
                decks.add_card(db, user_id, deck_id, data)
            else:
                decks.update_card(
                    db,
                    user_id,
                    deck_id,
                    data.card_id,
                    code,
                    data.card_set_id,
                    # `acquired_quantity` est un effet de bord, pas un état : sur
                    # une ligne existante, il est borné par ce que le
                    # remplacement ajoute d'exemplaires réels (Lot 4b).
                    DeckCardUpdate(
                        quantity=data.quantity,
                        proxy_quantity=data.proxy_quantity,
                        acquired_quantity=data.acquired_quantity,
                    ),
                )
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=data.card_id,
                language_code=code,
                card_set_id=data.card_set_id,
            )

        case DeckCardDeleteOperation(
            deck=ref,
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
        ):
            deck_id = _resolve_deck(db, user_id, ref)
            code = catalog.normalize_language_code(language_code)
            decks.remove_card(db, user_id, deck_id, card_id, code, card_set_id)
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=card_id,
                language_code=code,
                card_set_id=card_set_id,
            )

        case DeckCardReprintOperation(
            deck=ref,
            card_id=card_id,
            language_code=language_code,
            card_set_id=card_set_id,
            data=data,
        ):
            # Lot 18 : tout ou rien, sous le point de sauvegarde de l'opération.
            # La ressource rendue est la ligne de la nouvelle impression, celle
            # qui existe après le changement (l'origine a pu être retirée).
            deck_id = _resolve_deck(db, user_id, ref)
            _, target = decks.reprint_card(
                db,
                user_id,
                deck_id,
                card_id,
                catalog.normalize_language_code(language_code),
                card_set_id,
                data,
            )
            return Touched(
                SyncResourceKind.DECK_CARD,
                deck_id=deck_id,
                card_id=card_id,
                language_code=target.language_code,
                card_set_id=target.card_set_id,
            )

        case BundleDepositOperation(bundle_id=bundle_id, data=data):
            inventory_id = _inventory_of(db, user_id, data.inventory)
            stock.deposit_bundle(db, user_id, inventory_id, bundle_id, data)
            return Touched(
                SyncResourceKind.BUNDLE,
                bundle_id=bundle_id,
                language_code=catalog.normalize_language_code(data.language_code),
                inventory_id=inventory_id,
            )

    return _execute_inventory(db, user_id, operation)


def _inventory_of(db: Session, user_id: int, ref: InventoryRef | None) -> int:
    """Rangement désigné par l'opération, vérifié par compte. Une référence
    absente vise « Non rangé » : c'est ce qui rejoue sans changement une
    opération saisie avant le Lot 14 (A7)."""
    return inventories.resolve_ref(db, user_id, ref, allow_client_ref=True)


def _stock_upsert(db: Session, user_id: int, data: CardCopyCreate) -> Touched:
    code = catalog.normalize_language_code(data.language_code)
    inventory_id = _inventory_of(db, user_id, data.inventory)
    if db.get(CardCopy, (user_id, inventory_id, data.card_id, code, data.card_set_id)):
        # L'état complet voulu : les champs omis valent leur défaut, ils ne
        # conservent pas ce que le serveur avait.
        stock.update_copy(
            db,
            user_id,
            inventory_id,
            data.card_id,
            code,
            data.card_set_id,
            CardCopyUpdate(quantity_owned=data.quantity_owned, notes=data.notes),
        )
    else:
        stock.create_copy(db, user_id, inventory_id, data)
    return Touched(
        SyncResourceKind.CARD_COPY,
        card_id=data.card_id,
        language_code=code,
        card_set_id=data.card_set_id,
        inventory_id=inventory_id,
    )


def _execute_inventory(
    db: Session, user_id: int, operation: AnySyncOperation
) -> Touched:
    """Les quatre types du Lot 14 : rangements et transfert (A5, A7).

    Les services de la route en ligne sont appelés tels quels. Tout rangement
    désigné se résout (et se vérifie par compte) avant la première écriture :
    un rangement supprimé entre-temps rend `not_found`, sans rien laisser.
    """
    match operation:
        case InventoryCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            # Upsert par nom, comme `venue.create` : le rangement de même nom
            # replié est repris, rien n'est écrit. « Non rangé » n'y entre pas.
            existing = inventories.find_by_name(db, user_id, data.name)
            if existing is None:
                inventory_id = inventories.create_inventory(db, user_id, data).id
            elif existing.kind is InventoryKind.UNSORTED:
                raise inventories.reserved_name_error()
            else:
                inventory_id = existing.id
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case InventoryUpdateOperation(inventory=ref, data=data):
            inventory_id = _inventory_of(db, user_id, ref)
            inventories.update_inventory(db, user_id, inventory_id, data)
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case InventoryDeleteOperation(inventory=ref):
            inventory_id = _inventory_of(db, user_id, ref)
            inventories.delete_inventory(db, user_id, inventory_id)
            return Touched(SyncResourceKind.INVENTORY, inventory_id=inventory_id)

        case StockTransferOperation(data=data):
            source_id = inventories.resolve_ref(
                db, user_id, data.source, allow_client_ref=True, loc=("body", "source")
            )
            destination_id = inventories.resolve_ref(
                db,
                user_id,
                data.destination,
                allow_client_ref=True,
                loc=("body", "destination"),
            )
            code = catalog.normalize_language_code(data.language_code)
            stock.transfer(
                db,
                user_id,
                source_id,
                destination_id,
                data.card_id,
                code,
                data.card_set_id,
                data.quantity,
            )
            return Touched(
                SyncResourceKind.CARD_COPY,
                card_id=data.card_id,
                language_code=code,
                card_set_id=data.card_set_id,
                inventory_id=destination_id,
            )

    return _execute_play(db, user_id, operation)


def _check_ref_free(db: Session, user_id: int, client_ref: str) -> None:
    """Refuse une `client_ref` déjà donnée à une création appliquée du compte.

    Contrôlé avant l'écriture : la base refuserait le doublon (index unique
    partiel, tous genres confondus) mais seulement à l'insertion du journal,
    quand la ressource serait déjà créée.
    """
    existing = refs.applied_creation(db, user_id, client_ref)
    if existing is not None:
        raise ConflictError(
            f"La référence client {client_ref!r} désigne déjà "
            f"{refs.designation(existing)} : une référence n'est jamais "
            "réutilisée, en tirer une nouvelle."
        )


def _execute_play(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """Les douze opérations du Lot 7 : joueurs, lieux, tournois, parties.

    Les services de la route en ligne sont appelés tels quels, avec
    `allow_client_ref=True` pour que les désignations par référence client se
    résolvent au journal. Chaque service valide d'un seul `commit`, qui relâche
    le point de sauvegarde de l'opération.
    """
    match operation:
        case PlayerCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            # Upsert par nom (P5) : un adversaire de même nom replié est repris,
            # rien n'est écrit. Le « Moi » n'entre pas dans l'upsert.
            existing = players.find_by_name(db, user_id, data.name)
            if existing is None:
                player_id = players.create_player(db, user_id, data).id
            elif existing.is_me:
                raise ConflictError(players.ME_NAME_TAKEN)
            else:
                player_id = existing.id
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case PlayerUpdateOperation(player=ref, data=data):
            player = refs.resolve_player(db, user_id, ref, allow_client_ref=True)
            player_id = player.id
            players.update_player(db, user_id, player_id, data)
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case PlayerDeleteOperation(player=ref):
            player = refs.resolve_player(db, user_id, ref, allow_client_ref=True)
            player_id = player.id
            players.delete_player(db, user_id, player_id)
            return Touched(SyncResourceKind.PLAYER, player_id=player_id)

        case VenueCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            existing = venues.find_by_name(db, user_id, data.name)
            if existing is None:
                venue_id = venues.create_venue(db, user_id, data).id
            else:
                venue_id = existing.id
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case VenueUpdateOperation(venue=ref, data=data):
            venue = refs.resolve_venue(db, user_id, ref, allow_client_ref=True)
            venue_id = venue.id
            venues.update_venue(db, user_id, venue_id, data)
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case VenueDeleteOperation(venue=ref):
            venue = refs.resolve_venue(db, user_id, ref, allow_client_ref=True)
            venue_id = venue.id
            venues.delete_venue(db, user_id, venue_id)
            return Touched(SyncResourceKind.VENUE, venue_id=venue_id)

        case TournamentCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            tournament = tournaments.create_tournament(
                db, user_id, data, allow_client_ref=True
            )
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament.id)

        case TournamentUpdateOperation(tournament=ref, data=data):
            found = refs.resolve_tournament(db, user_id, ref, allow_client_ref=True)
            tournament_id = found.id
            tournaments.update_tournament(
                db, user_id, tournament_id, data, allow_client_ref=True
            )
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament_id)

        case TournamentDeleteOperation(tournament=ref):
            found = refs.resolve_tournament(db, user_id, ref, allow_client_ref=True)
            tournament_id = found.id
            tournaments.delete_tournament(db, user_id, tournament_id)
            return Touched(SyncResourceKind.TOURNAMENT, tournament_id=tournament_id)

        case GameCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            game = games.create_game(db, user_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.GAME, game_id=game.id)

        case GameUpdateOperation(game=ref, data=data, table=table):
            game_id = refs.resolve_game_id(db, user_id, ref, allow_client_ref=True)
            games.update_game(
                db,
                user_id,
                game_id,
                data,
                None if table is None else table.participations,
                allow_client_ref=True,
            )
            return Touched(SyncResourceKind.GAME, game_id=game_id)

        case GameDeleteOperation(game=ref):
            game_id = refs.resolve_game_id(db, user_id, ref, allow_client_ref=True)
            games.delete_game(db, user_id, game_id)
            return Touched(SyncResourceKind.GAME, game_id=game_id)

    return _execute_loan(db, user_id, operation)


def _execute_loan(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """Les quatre types du Lot 14b : prêts de cartes (D7).

    Les services de la route en ligne sont appelés tels quels, avec
    `allow_client_ref=True` : la personne, les rangements et les decks d'un
    prêt peuvent avoir été créés plus haut dans la file. Le verdict garde le
    prêt touché (`loan_id`), que la référence client d'un `loan.create`
    désigne ensuite.
    """
    match operation:
        case LoanCreateOperation(client_ref=client_ref, data=data):
            _check_ref_free(db, user_id, client_ref)
            loan = loans.create_loan(db, user_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan.id)

        case LoanUpdateOperation(loan=ref, data=data):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.update_loan(db, user_id, loan_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

        case LoanReturnOperation(loan=ref, data=data):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.return_loan(db, user_id, loan_id, data, allow_client_ref=True)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

        case LoanDeleteOperation(loan=ref):
            loan_id = refs.resolve_loan_id(db, user_id, ref, allow_client_ref=True)
            loans.delete_loan(db, user_id, loan_id)
            return Touched(SyncResourceKind.LOAN, loan_id=loan_id)

    return _execute_account(db, user_id, operation)


def _execute_account(db: Session, user_id: int, operation: AnySyncOperation) -> Touched:
    """Les données du compte hors collection et pratique : depuis le Lot 19,
    la progression des tutoriels (`tutorial.record`, D4).

    L'issue la plus avancée gagne ; rien n'est écrit quand l'opération n'apporte
    rien. Aucune colonne d'identifiant au journal : le tutoriel se désigne par
    la clé que le client a envoyée, et le verdict ne porte que le genre.
    """
    match operation:
        case TutorialRecordOperation(tutorial_key=tutorial_key, data=data):
            tutorials.record_progress(db, user_id, tutorial_key, data)
            return Touched(SyncResourceKind.TUTORIAL)

        case AccountSetLocaleOperation(data=data):
            auth.set_locale(db, db.get_one(UserAccount, user_id), data.locale)
            return Touched(SyncResourceKind.ACCOUNT)

    raise AssertionError(f"Type d'opération non géré : {operation.type!r}")


def _error_code(error: Exception) -> SyncErrorCode:
    """Le motif de refus qui correspond à l'erreur d'un service."""
    if isinstance(error, UnresolvedClientRef):
        return SyncErrorCode.UNRESOLVED_CLIENT_REF
    if isinstance(error, NotFoundError):
        return SyncErrorCode.NOT_FOUND
    if isinstance(error, InvalidRequestError):
        return SyncErrorCode.INVALID
    return SyncErrorCode.CONFLICT


# --------------------------------------------------------------------------
# Journal et verdicts
# --------------------------------------------------------------------------


def _result(entry: SyncOperation, outcome: SyncOutcome) -> SyncOperationResult:
    """Le verdict tel que le journal le mémorise : rien n'est recalculé."""
    resource = None
    if entry.resource_kind is not None:
        resource = SyncResourceRef(
            kind=entry.resource_kind,
            deck_id=entry.deck_id,
            card_id=entry.card_id,
            language_code=entry.language_code,
            card_set_id=entry.card_set_id,
            bundle_id=entry.bundle_id,
            player_id=entry.player_id,
            venue_id=entry.venue_id,
            tournament_id=entry.tournament_id,
            game_id=entry.game_id,
            inventory_id=entry.inventory_id,
            loan_id=entry.loan_id,
        )
    error = None
    if entry.error_code is not None:
        error = SyncOperationError(
            code=entry.error_code,
            message=entry.error_message,
            reason=entry.error_reason,
            params=entry.error_params,
            causes=entry.error_causes,
        )
    return SyncOperationResult(
        operation_id=UUID(entry.operation_id),
        type=entry.operation_type,
        outcome=outcome,
        client_ref=entry.client_ref,
        resource=resource,
        error=error,
        processed_at=entry.processed_at,
    )


def _mismatch(operation: AnySyncOperation) -> SyncOperationResult:
    """Clé déjà tranchée revenue avec un autre corps : refusée, non journalisée."""
    return SyncOperationResult(
        operation_id=operation.operation_id,
        type=SyncOperationType(operation.type),
        outcome=SyncOutcome.REJECTED,
        error=SyncOperationError(
            code=SyncErrorCode.MISMATCHED_REPLAY,
            message=(
                f"La clé d'idempotence {operation.operation_id} a déjà servi à "
                "une autre opération : une opération en file ne se modifie pas "
                "sans changer de clé."
            ),
        ),
        processed_at=utcnow(),
    )


def _process(
    db: Session,
    user_id: int,
    operation: AnySyncOperation,
    known: SyncOperation | None,
    body_hash: str,
    batch_id: str,
) -> SyncOperationResult:
    if known is not None:
        if known.request_hash != body_hash:
            return _mismatch(operation)
        return _result(known, SyncOutcome.REPLAYED)

    entry = SyncOperation(
        user_id=user_id,
        operation_id=str(operation.operation_id),
        batch_id=batch_id,
        operation_type=SyncOperationType(operation.type),
        request_hash=body_hash,
        recorded_at=operation.recorded_at,
        processed_at=utcnow(),
        # Renseignée par les seules créations, appliquées ou refusées : c'est
        # « la création qui a donné son identité à cette référence ».
        client_ref=getattr(operation, "client_ref", None),
    )
    try:
        touched = _execute(db, user_id, operation)
    except DomainError as error:
        # Le service a pu écrire avant de refuser : on revient au point de
        # sauvegarde de cette opération, rien de partiel ne reste.
        db.rollback()
        entry.status = SyncOperationStatus.REJECTED
        entry.error_code = _error_code(error)
        entry.error_message = error.message
        if error.code is not None:
            entry.error_reason = error.code
            entry.error_params = error.params
            entry.error_causes = error.causes_payload()
        outcome = SyncOutcome.REJECTED
    else:
        entry.status = SyncOperationStatus.APPLIED
        entry.resource_kind = touched.kind
        entry.deck_id = touched.deck_id
        entry.card_id = touched.card_id
        entry.language_code = touched.language_code
        entry.card_set_id = touched.card_set_id
        entry.bundle_id = touched.bundle_id
        entry.player_id = touched.player_id
        entry.venue_id = touched.venue_id
        entry.tournament_id = touched.tournament_id
        entry.game_id = touched.game_id
        entry.inventory_id = touched.inventory_id
        entry.loan_id = touched.loan_id
        outcome = SyncOutcome.APPLIED

    result = _result(entry, outcome)  # avant le commit, qui expire l'objet
    db.add(entry)
    db.commit()  # relâche le point de sauvegarde ; le COMMIT réel est celui du lot
    return result


def apply_batch(engine: Engine, request: SyncRequest, user_id: int) -> SyncResult:
    """Applique un lot d'opérations sous verrou d'écriture, dans l'ordre reçu.

    Prend le moteur et non une session : la transaction est ouverte ici, à la
    main (cf. `app.db.locking`), et une session ordinaire ne peut pas la
    partager.

    `user_id` est le compte de la session qui a envoyé le lot (résolu et
    vérifié par le routeur, une fois, avant l'appel) : l'idempotence et les
    références client sont filtrées par ce compte (Lot 6,
    `docs/lots/06-comptes/decisions.md`) — une clé ou
    une référence prise par un autre compte est traitée comme neuve, jamais
    comme un rejeu ni comme un conflit qui le révélerait.

    `WriteLockTimeout` (`app.db.locking`) si une autre écriture tient la base
    au-delà du délai d'attente du pilote : rien n'a été fait, le lot peut être
    renvoyé tel quel.
    """
    batch_id = str(uuid4())
    hashes = [fingerprint(operation) for operation in request.operations]
    keys = [str(operation.operation_id) for operation in request.operations]

    with serialized_writes(engine) as db:
        # P12 : le retrait de `proxy_allowed` se décide une fois par deck, sur le
        # résultat du lot (une file remplace un proxy par un autre en deux
        # opérations : le deck n'est complet qu'entre les deux).
        decks.begin_proxy_watch(db)
        journal = {
            entry.operation_id: entry
            for entry in db.scalars(
                select(SyncOperation).where(
                    SyncOperation.user_id == user_id,
                    SyncOperation.operation_id.in_(keys),
                )
            )
        }
        results = [
            _process(db, user_id, operation, journal.get(key), body_hash, batch_id)
            for operation, key, body_hash in zip(
                request.operations, keys, hashes, strict=True
            )
        ]
        decks.settle_proxy_watch(db)

    def count(outcome: SyncOutcome) -> int:
        return sum(1 for result in results if result.outcome is outcome)

    result = SyncResult(
        batch_id=UUID(batch_id),
        synced_at=utcnow(),
        applied=count(SyncOutcome.APPLIED),
        replayed=count(SyncOutcome.REPLAYED),
        rejected=count(SyncOutcome.REJECTED),
        results=results,
    )
    # Après le `COMMIT` (sortie de `serialized_writes`) : la ligne ne décrit
    # que ce qui est effectivement journalisé en base.
    log_batch_summary(result, user_id)
    return result


_sync_logger = logging.getLogger(SYNC_LOGGER)


def batch_summary_fields(result: SyncResult, user_id: int) -> dict:
    """Champs de la ligne `sync.batch` (Lot 12, A5).

    Les refus sont ceux du lot (`rejected`), pas les refus mémorisés qu'un
    rejeu rend (`replayed` avec un motif) : ceux-là ont été comptés au lot qui
    les a tranchés. Aucun message de refus, aucune référence client : le
    message reprend le texte d'un service, qui peut citer un nom de deck.
    """
    rejected = [r for r in result.results if r.outcome is SyncOutcome.REJECTED]
    by_code = Counter(r.error.code.value for r in rejected if r.error is not None)
    by_type = Counter(r.type.value for r in rejected)
    return {
        "user_id": user_id,
        "batch_id": str(result.batch_id),
        "size": len(result.results),
        "applied": result.applied,
        "replayed": result.replayed,
        "rejected": result.rejected,
        "rejected_by_code": dict(sorted(by_code.items())),
        "rejected_by_type": dict(sorted(by_type.items())),
    }


def log_batch_summary(result: SyncResult, user_id: int) -> None:
    level = logging.WARNING if result.rejected else logging.INFO
    _sync_logger.log(
        level, "sync.batch", extra={"fields": batch_summary_fields(result, user_id)}
    )
