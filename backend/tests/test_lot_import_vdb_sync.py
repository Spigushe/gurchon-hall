"""Lot Import VDB (v2.1), étape A1 : le proxy d'abord, la prise ensuite.

Le plan du lot (`docs/lots/14c-import-vdb/plan.md`, « L'idée centrale ») range
les écritures de l'import, de la mise à jour depuis VDB et de « Prendre au
stock » en six étapes, dans une seule transaction de la file :

1. `deck.create` (import) ou `deck.update` qui rend `proxy_allowed` ;
2. les `deck_card.delete` (mise à jour) ;
3. chaque ligne écrite avec en proxy tout ce qui entre, baisse de la ligne
   d'origine comprise ;
4. les `stock.transfer` d'un autre rangement vers « Non rangé » ;
5. les prises : un second `deck_card.upsert` sur la clé de l'étape 3, avec
   `proxy_quantity` baissé ;
6. le `deck.update` qui retire `proxy_allowed` s'il ne reste aucun proxy.

Ce fichier prouve, sans rien changer au serveur, que cet ordre ne fait jamais
perdre de carte au deck : une prise refusée au rejeu (exemplaires pris
entre-temps) laisse la ligne en proxy, au bon effectif. Il fixe aussi les cas
limites que le client doit respecter (`docs/reference/sync.md`, « Lot Import
VDB ») : une ligne qui tient déjà des exemplaires réels ne s'écrit pas « toute
en proxy » à l'étape 3, la ligne d'origine baisse par ses proxies, et une ligne
remplacée en entier se retire au lieu de descendre à zéro.
"""

from datetime import UTC, datetime
from types import SimpleNamespace
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import CardCategory, CardCopy, Deck, DeckCard
from app.services import stock
from tests.helpers import (
    add_languages,
    default_user_id,
    login_default_account,
    make_card,
    make_copy,
    make_deck,
    make_printing,
    unsorted_inventory_id,
)

RECORDED_AT = "2026-12-09T20:00:00+01:00"


@pytest.fixture
def api(api, db):
    api = login_default_account(api, db)
    unsorted_inventory_id(db)
    db.commit()  # sinon SQLite rend « database is locked » à l'écriture de l'API
    return api


@pytest.fixture
def govern(db):
    """Une carte de bibliothèque sous deux impressions : `old` (une ancienne
    extension) et `new` (la dernière, celle des proxies d'un import)."""
    add_languages(db, "EN", "FR")
    card = make_card(db, "Govern the Unaligned", CardCategory.LIBRARY)
    printings = SimpleNamespace(
        old=make_printing(db, card), new=make_printing(db, card)
    )
    db.commit()
    return printings


# --------------------------------------------------------------------------
# Opérations et relevés
# --------------------------------------------------------------------------


def op(type_: str, **fields) -> dict:
    return {
        "type": type_,
        "operation_id": str(uuid4()),
        "recorded_at": RECORDED_AT,
    } | fields


def send(api, *operations: dict) -> list[dict]:
    response = api.post("/sync", json={"operations": list(operations)})
    assert response.status_code == 200, response.text
    return response.json()["results"]


def by_id(deck: Deck) -> dict:
    return {"deck_id": deck.id}


def line(deck: dict, printing, quantity: int, proxy: int, language="EN") -> dict:
    return op(
        "deck_card.upsert",
        deck=deck,
        data={
            "card_id": printing.card_id,
            "language_code": language,
            "card_set_id": printing.card_set_id,
            "quantity": quantity,
            "proxy_quantity": proxy,
        },
    )


def drop(deck: dict, printing, language="EN") -> dict:
    return op(
        "deck_card.delete",
        deck=deck,
        card_id=printing.card_id,
        language_code=language,
        card_set_id=printing.card_set_id,
    )


def patch(deck: dict, **data) -> dict:
    return op("deck.update", deck=deck, data=data)


def transfer(printing, source: int, destination: int, quantity: int, language="EN"):
    return op(
        "stock.transfer",
        data={
            "source": {"inventory_id": source},
            "destination": {"inventory_id": destination},
            "card_id": printing.card_id,
            "language_code": language,
            "card_set_id": printing.card_set_id,
            "quantity": quantity,
        },
    )


def outcomes(results: list[dict]) -> list[str]:
    return [
        result["outcome"]
        if result["error"] is None
        else f"{result['outcome']}:{result['error']['code']}"
        for result in results
    ]


def put(db, deck: Deck, printing, quantity: int, proxy: int, language="EN") -> None:
    """Une ligne posée en base, comme l'aurait laissée une écriture antérieure."""
    db.add(
        DeckCard(
            deck_id=deck.id,
            user_id=deck.user_id,
            card_id=printing.card_id,
            language_code=language,
            card_set_id=printing.card_set_id,
            quantity=quantity,
            proxy_quantity=proxy,
        )
    )
    db.flush()


def own(db, printing, quantity: int, language="EN", inventory_id=None) -> None:
    make_copy(
        db,
        printing.card,
        language,
        quantity_owned=quantity,
        card_set_id=printing.card_set_id,
        inventory_id=inventory_id,
    )


def binder(api) -> int:
    [made] = send(
        api,
        op(
            "inventory.create",
            client_ref=str(uuid4()),
            data={"name": "Classeur Toreador", "kind": "binder"},
        ),
    )
    return made["resource"]["inventory_id"]


def composition(db, deck_id: int) -> dict[tuple[int, int, str], tuple[int, int]]:
    """(carte, extension, langue) -> (quantité, proxies), relu en base."""
    db.expire_all()
    return {
        (row.card_id, row.card_set_id, row.language_code): (
            row.quantity,
            row.proxy_quantity,
        )
        for row in db.scalars(select(DeckCard).where(DeckCard.deck_id == deck_id))
    }


def key(printing, language="EN") -> tuple[int, int, str]:
    return (printing.card_id, printing.card_set_id, language)


def cards_in(db, deck_id: int) -> int:
    return sum(quantity for quantity, _ in composition(db, deck_id).values())


def free(db, printing, language="EN", inventory_id=None) -> int:
    """Exemplaires libres d'une impression dans un rangement (« Non rangé » par
    défaut) : possédés moins joués en réel par les decks qui y puisent."""
    db.expire_all()
    user_id = default_user_id(db)
    if inventory_id is None:
        inventory_id = unsorted_inventory_id(db, user_id)
    entry = db.get(
        CardCopy,
        (user_id, inventory_id, printing.card_id, language, printing.card_set_id),
    )
    owned = 0 if entry is None else entry.quantity_owned
    allocated = stock.allocated_real(
        db, user_id, inventory_id, printing.card_id, language, printing.card_set_id
    )
    return owned - allocated


def proxy_allowed(db, deck_id: int) -> bool:
    db.expire_all()
    return db.get(Deck, deck_id).proxy_allowed


# --------------------------------------------------------------------------
# Le cœur : proxy puis prise sur la même clé
# --------------------------------------------------------------------------


def test_a_proxy_line_then_a_take_on_the_same_key_both_apply(api, db, govern):
    own(db, govern.new, 2)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.new, 3, 3),  # étape 3 : tout en proxy
        line(by_id(deck), govern.new, 3, 1),  # étape 5 : deux pris
    )

    assert outcomes(results) == ["applied", "applied"]
    assert composition(db, deck.id) == {key(govern.new): (3, 1)}
    assert free(db, govern.new) == 0


@pytest.mark.parametrize("taken_in", ["earlier_batch", "same_batch"])
def test_a_refused_take_leaves_the_line_all_proxy(api, db, govern, taken_in):
    """Un autre deck a pris les exemplaires avant le rejeu : la prise est
    refusée, la ligne garde ses trois cartes, toutes en proxy."""
    own(db, govern.new, 2)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    db.commit()
    rival_takes = line(by_id(rival), govern.new, 2, 0)

    if taken_in == "earlier_batch":
        assert outcomes(send(api, rival_takes)) == ["applied"]
        results = send(
            api,
            line(by_id(deck), govern.new, 3, 3),
            line(by_id(deck), govern.new, 3, 1),
        )
    else:
        results = send(
            api,
            rival_takes,
            line(by_id(deck), govern.new, 3, 3),
            line(by_id(deck), govern.new, 3, 1),
        )[1:]

    assert outcomes(results) == ["applied", "rejected:conflict"]
    assert "Exemplaires insuffisants" in results[1]["error"]["message"]
    assert composition(db, deck.id) == {key(govern.new): (3, 3)}
    assert composition(db, rival.id) == {key(govern.new): (2, 0)}


# --------------------------------------------------------------------------
# Un autre rangement, une autre impression
# --------------------------------------------------------------------------


def test_a_transfer_then_a_take_on_another_printing_lowers_the_origin_line(
    api, db, govern
):
    """« Prendre au stock » sur une ligne importée (EN, dernière extension, tout
    en proxy) avec deux exemplaires FR d'une ancienne extension rangés dans un
    classeur."""
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),  # 3 : la nouvelle ligne
        line(by_id(deck), govern.new, 1, 1),  # 3 : la ligne d'origine baisse
        transfer(govern.old, classeur, unsorted, 2, "FR"),  # 4
        line(by_id(deck), govern.old, 2, 0, "FR"),  # 5 : la prise
    )

    assert outcomes(results) == ["applied"] * 4
    assert composition(db, deck.id) == {
        key(govern.new): (1, 1),
        key(govern.old, "FR"): (2, 0),
    }
    assert free(db, govern.old, "FR") == 0
    # Le classeur s'est vidé : son entrée a disparu, rien n'y est libre.
    assert free(db, govern.old, "FR", inventory_id=classeur) == 0


def test_a_refused_transfer_then_a_refused_take_leave_the_deck_whole(
    api, db, govern
):
    """Les exemplaires du classeur ont disparu avant le rejeu (supprimés sur un
    autre appareil) : le transfert et la prise sont refusés, le deck garde ses
    trois cartes, réparties comme après l'étape 3."""
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)
    gone = op(
        "stock.delete",
        card_id=govern.old.card_id,
        language_code="FR",
        card_set_id=govern.old.card_set_id,
        inventory={"inventory_id": classeur},
    )
    assert outcomes(send(api, gone)) == ["applied"]

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, 1, 1),
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == [
        "applied",
        "applied",
        "rejected:not_found",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {
        key(govern.new): (1, 1),
        key(govern.old, "FR"): (2, 2),
    }
    assert cards_in(db, deck.id) == 3


def test_a_transfer_applied_before_a_refused_take_only_moves_the_cards(
    api, db, govern
):
    """Le transfert passe, la prise non (les exemplaires arrivés dans « Non
    rangé » sont pris plus haut dans le lot par un autre deck) : les cartes ont
    seulement changé de rangement, la ligne reste en proxy."""
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(db, "Prendre", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 2)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        drop(by_id(deck), govern.new),  # remplacée en entier : retirée
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(rival), govern.old, 2, 0, "FR"),  # un autre deck les prend
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 4 + ["rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 2)}
    assert free(db, govern.old, "FR", inventory_id=classeur) == 0


# --------------------------------------------------------------------------
# Légalité : jamais vérifiée en route, seulement à l'activation
# --------------------------------------------------------------------------


def test_a_deck_may_count_more_cards_than_its_final_list_for_a_while(
    api, db, govern
):
    """Un deck légal à 90 cartes de bibliothèque passe un temps à 92 (la nouvelle
    ligne de l'étape 3 avant la baisse de la ligne d'origine) : le serveur
    l'accepte. Le lot est coupé en deux, comme une file de plus de 200
    opérations, pour lire l'état intermédiaire. Le statut est calculé (Lot 17,
    P11) : « En préparation » à 92 cartes, et encore après, la ligne en proxy
    restant."""
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    own(db, vampire, 12)
    own(db, livre, 87)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Actif", proxy_allowed=True)
    put(db, deck, vampire, 12, 0)
    put(db, deck, livre, 87, 0)
    put(db, deck, govern.new, 3, 3)
    db.commit()
    assert api.get(f"/decks/{deck.id}/legalite").json()["is_legal"] is True

    first = send(api, line(by_id(deck), govern.old, 2, 2, "FR"))

    assert outcomes(first) == ["applied"]
    legality = api.get(f"/decks/{deck.id}/legalite").json()
    assert (legality["library_count"], legality["is_legal"]) == (92, False)
    assert api.get(f"/decks/{deck.id}").json()["status"] == "draft"

    rest = send(
        api,
        line(by_id(deck), govern.new, 1, 1),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(rest) == ["applied", "applied"]
    legality = api.get(f"/decks/{deck.id}/legalite").json()
    assert (legality["library_count"], legality["is_legal"]) == (90, True)
    # Légal, mais la ligne de « Govern » joue encore des proxies.
    assert api.get(f"/decks/{deck.id}").json()["status"] == "draft"


# --------------------------------------------------------------------------
# L'autorisation de proxy, retirée en dernier
# --------------------------------------------------------------------------


@pytest.mark.parametrize("take_refused", [False, True])
def test_removing_the_proxy_permission_last_follows_the_takes(
    api, db, govern, take_refused
):
    """Un import entièrement servi par la collection retire l'autorisation en
    dernière opération (P4) ; si une prise a été refusée, il reste un proxy et
    le retrait est refusé à son tour, le deck gardant l'autorisation."""
    own(db, govern.new, 2)
    rival = make_deck(db, "Rival")
    db.commit()
    if take_refused:
        assert outcomes(send(api, line(by_id(rival), govern.new, 1, 0))) == [
            "applied"
        ]
    deck = {"client_ref": "import-p4"}

    results = send(
        api,
        op(
            "deck.create",
            client_ref="import-p4",
            data={"name": "Importé", "proxy_allowed": True},
        ),
        line(deck, govern.new, 2, 2),
        line(deck, govern.new, 2, 0),
        patch(deck, proxy_allowed=False),
    )

    deck_id = results[0]["resource"]["deck_id"]
    if take_refused:
        assert outcomes(results) == [
            "applied",
            "applied",
            "rejected:conflict",
            "rejected:conflict",
        ]
        assert "jouent un proxy" in results[3]["error"]["message"]
        assert composition(db, deck_id) == {key(govern.new): (2, 2)}
        assert proxy_allowed(db, deck_id) is True
    else:
        assert outcomes(results) == ["applied"] * 4
        assert composition(db, deck_id) == {key(govern.new): (2, 0)}
        assert proxy_allowed(db, deck_id) is False


# --------------------------------------------------------------------------
# Un import complet
# --------------------------------------------------------------------------


def test_a_whole_import_fits_in_one_batch_and_replays_without_doubling(
    api, db, govern
):
    """Trois cartes : Govern ×3 (un EN dernière extension libre dans « Non
    rangé », un FR ancienne extension dans un classeur, le dernier en proxy),
    Vampire ×2 (deux libres dans « Non rangé »), Livre ×2 (rien de libre)."""
    vampire = make_printing(db, make_card(db, "Vampire", group_code="G1"))
    livre = make_printing(db, make_card(db, "Livre", CardCategory.LIBRARY))
    db.commit()  # avant l'écriture de l'API, comme dans la fixture `api`
    classeur = binder(api)
    own(db, govern.new, 1)
    own(db, govern.old, 1, "FR", inventory_id=classeur)
    own(db, vampire, 2)
    db.commit()
    unsorted = unsorted_inventory_id(db)
    deck = {"client_ref": "import-1"}
    batch = [
        op(
            "deck.create",
            client_ref="import-1",
            data={"name": "Importé de VDB", "proxy_allowed": True},
        ),
        # 3 : proxies restants (langue choisie, dernière extension) plus ce qui
        # sera pris sous la même clé, puis l'autre impression, tout en proxy.
        line(deck, govern.new, 2, 2),
        line(deck, govern.old, 1, 1, "FR"),
        line(deck, vampire, 2, 2),
        line(deck, livre, 2, 2),
        # 4
        transfer(govern.old, classeur, unsorted, 1, "FR"),
        # 5
        line(deck, govern.new, 2, 1),
        line(deck, govern.old, 1, 0, "FR"),
        line(deck, vampire, 2, 0),
        # 6 : rien, des proxies restent.
    ]

    results = send(api, *batch)

    assert outcomes(results) == ["applied"] * len(batch)
    deck_id = results[0]["resource"]["deck_id"]
    expected = {
        key(govern.new): (2, 1),
        key(govern.old, "FR"): (1, 0),
        key(vampire): (2, 0),
        key(livre): (2, 2),
    }
    assert composition(db, deck_id) == expected
    deck_row = db.get(Deck, deck_id)
    assert deck_row.proxy_allowed is True
    assert api.get(f"/decks/{deck_id}").json()["status"] == "draft"
    assert free(db, govern.old, "FR") == 0

    # Le même lot renvoyé (réponse perdue) : tout est rendu tel quel, le
    # transfert ne compte pas deux fois.
    again = send(api, *batch)

    assert [result["outcome"] for result in again] == ["replayed"] * len(batch)
    assert composition(db, deck_id) == expected
    db.expire_all()
    entry = db.get(
        CardCopy,
        (
            default_user_id(db),
            unsorted,
            govern.old.card_id,
            "FR",
            govern.old.card_set_id,
        ),
    )
    assert entry.quantity_owned == 1


# --------------------------------------------------------------------------
# Cas limites que le client doit respecter
# --------------------------------------------------------------------------


def test_a_raised_line_puts_only_what_enters_in_proxy(api, db, govern):
    """Mise à jour depuis VDB : une ligne qui joue deux exemplaires réels passe à
    quatre. Écrite à l'étape 3 avec deux proxies de plus (et non toute en
    proxy), elle garde ses deux réels quand la prise est refusée."""
    own(db, govern.new, 3)
    deck = make_deck(db, "Mis à jour", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.new, 1, 0)  # le troisième exemplaire est déjà pris
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.new, 4, 2),
        line(by_id(deck), govern.new, 4, 0),
    )

    assert outcomes(results) == ["applied", "rejected:conflict"]
    assert composition(db, deck.id) == {key(govern.new): (4, 2)}
    assert free(db, govern.new) == 0


def test_writing_a_line_that_holds_real_copies_all_in_proxy_frees_them(
    api, db, govern
):
    """Le piège que l'étape 3 doit éviter : la même hausse écrite toute en
    proxy rend les deux exemplaires réels de la ligne à la collection. Si la
    prise est ensuite refusée, le deck garde ses quatre cartes mais joue en
    proxy deux cartes qu'il tenait en vrai."""
    own(db, govern.new, 3)
    deck = make_deck(db, "Mis à jour", proxy_allowed=True)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.new, 1, 0)
    db.commit()

    # Entre l'étape 3 et la prise, un autre lot prend les deux libérés.
    first = send(api, line(by_id(deck), govern.new, 4, 4))
    taken = send(api, line(by_id(rival), govern.new, 3, 0))
    last = send(api, line(by_id(deck), govern.new, 4, 0))

    assert outcomes(first + taken + last) == [
        "applied",
        "applied",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {key(govern.new): (4, 4)}


@pytest.mark.parametrize(
    ("origin_after", "real_kept"),
    [
        ((1, 0), True),  # la baisse retire deux proxies : le bon geste
        ((1, 1), False),  # comme `lowerLine`, les réels d'abord : à éviter
    ],
)
def test_the_origin_line_is_lowered_by_its_proxies(
    api, db, govern, origin_after, real_kept
):
    """« Prendre au stock » sous une autre impression pour une ligne mixte (un
    réel, deux proxies) : la ligne d'origine doit perdre deux proxies. La faire
    baisser comme le `−` du deckbuilder rendrait son exemplaire réel, et le
    deck finirait avec un proxy de trop."""
    own(db, govern.new, 1)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Mixte", proxy_allowed=True)
    put(db, deck, govern.new, 3, 2)
    db.commit()

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, *origin_after),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 3
    assert cards_in(db, deck.id) == 3
    assert free(db, govern.new) == (0 if real_kept else 1)
    proxies = sum(proxy for _, proxy in composition(db, deck.id).values())
    assert proxies == (0 if real_kept else 1)


def test_a_line_replaced_in_full_is_removed_never_written_at_zero(api, db, govern):
    """Une ligne d'origine entièrement remplacée par une autre impression se
    retire (`deck_card.delete`) : `quantity` vaut au moins 1 dans le schéma, et
    une ligne à zéro fait refuser tout le lot en 422, avant toute écriture."""
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Remplacé", proxy_allowed=True)
    put(db, deck, govern.new, 2, 2)
    db.commit()

    zero = api.post(
        "/sync",
        json={
            "operations": [
                line(by_id(deck), govern.old, 2, 2, "FR"),
                line(by_id(deck), govern.new, 0, 0),
            ]
        },
    )
    assert zero.status_code == 422
    assert composition(db, deck.id) == {key(govern.new): (2, 2)}

    results = send(
        api,
        line(by_id(deck), govern.old, 2, 2, "FR"),
        drop(by_id(deck), govern.new),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == ["applied"] * 3
    assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 0)}


@pytest.mark.parametrize("with_step_one", [False, True])
def test_step_one_is_sent_even_when_the_mirror_says_proxies_are_allowed(
    api, db, govern, with_step_one
):
    """Le miroir de l'appareil est en retard : un autre appareil a converti la
    ligne en exemplaires réels et retiré l'autorisation de proxy. « Prendre au
    stock » remplace la ligne par une autre impression dont les exemplaires ont
    été pris entre-temps. Sans l'étape 1, la nouvelle ligne de l'étape 3 est
    refusée (proxy non autorisé) après le retrait de l'origine, et le deck perd
    ses deux cartes ; avec, elle passe et le deck les garde en proxy."""
    own(db, govern.new, 2)
    own(db, govern.old, 2, "FR")
    deck = make_deck(db, "Converti ailleurs", proxy_allowed=False)
    rival = make_deck(db, "Rival")
    put(db, deck, govern.new, 2, 0)
    put(db, rival, govern.old, 2, 0, "FR")
    db.commit()
    transaction = [
        drop(by_id(deck), govern.new),
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    ]
    if with_step_one:
        transaction.insert(0, patch(by_id(deck), proxy_allowed=True))

    results = send(api, *transaction)

    if with_step_one:
        assert outcomes(results) == [
            "applied",
            "applied",
            "applied",
            "rejected:conflict",
        ]
        assert composition(db, deck.id) == {key(govern.old, "FR"): (2, 2)}
    else:
        assert outcomes(results) == [
            "applied",
            "rejected:conflict",
            "rejected:conflict",
        ]
        assert "n'autorise pas les proxies" in results[1]["error"]["message"]
        assert composition(db, deck.id) == {}


def test_an_archived_deck_refuses_the_whole_transaction_and_keeps_its_list(
    api, db, govern
):
    """Le deck a été archivé sur un autre appareil avant le rejeu : chaque
    écriture du deck est refusée, sa liste ne bouge pas. Le transfert, qui ne
    vise pas le deck, passe : les cartes changent seulement de rangement."""
    classeur = binder(api)
    own(db, govern.old, 2, "FR", inventory_id=classeur)
    deck = make_deck(
        db, "Archivé", proxy_allowed=True, archived_at=datetime.now(UTC)
    )
    put(db, deck, govern.new, 3, 3)
    db.commit()
    unsorted = unsorted_inventory_id(db)

    results = send(
        api,
        patch(by_id(deck), proxy_allowed=True),
        line(by_id(deck), govern.old, 2, 2, "FR"),
        line(by_id(deck), govern.new, 1, 1),
        transfer(govern.old, classeur, unsorted, 2, "FR"),
        line(by_id(deck), govern.old, 2, 0, "FR"),
    )

    assert outcomes(results) == [
        "rejected:conflict",
        "rejected:conflict",
        "rejected:conflict",
        "applied",
        "rejected:conflict",
    ]
    assert composition(db, deck.id) == {key(govern.new): (3, 3)}
    assert free(db, govern.old, "FR") == 2
