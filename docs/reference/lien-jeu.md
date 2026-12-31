# Link with Master of the Night

> Status: current state from v2.7.0 onwards
> Lot: 20
> See also: [../lots/20-lien-jeu/plan.md](../lots/20-lien-jeu/plan.md), [../lots/20-lien-jeu/decisions.md](../lots/20-lien-jeu/decisions.md), [sync.md](sync.md)

This format binds a partner: Master of the Night reads the first link and produces the
second. Any change is decided with them; an incompatible change requires a
new value of `v`.

## Gurchon Hall to the game

Copied by “Copy for Master of the Night” on a deck.

```text
https://gurchon.spigushe.com/#/decks/id:42?vdb=7ba857a1c&nom=Guruhi%20Powerbleed&deck=100059=1;100131=3
```

| Parameter | Presence | Contents |
| --- | --- | --- |
| `id:42` (path) | required | server identifier of the deck |
| `vdb` | optional | identifier of the deck at VDB |
| `nom` | optional | deck name, encoded with `encodeURIComponent` |
| `deck` | required | `VEKN=quantity`, separated by `;`, each card only once, sorted by number |

## The game to Gurchon Hall

```text
https://gurchon.spigushe.com/#/parties?action=nouvelle&v=1&id=85e4d8d6ff1bb3d1&le=2026-12-29T20:15:00Z&joueurs=5&siege=3&pv=2.5&gw=1&ref=g-h:42&vdb=7ba857a1c&deck=100059=1;100131=3
```

| Parameter | Contents | Absent or unreadable |
| --- | --- | --- |
| `v` | format version, `1` | absent: ordinary “New game” link; other value: a message, no field filled in |
| `id` | 16 hexadecimal characters, stable for one game and one player | no exact duplicate check |
| `le` | start of the game, UTC, `Z` suffix | now |
| `joueurs` | 2 to 5 | 5 |
| `siege` | 1 = first to play | seat not chosen |
| `pv` | half points, with a dot | VP not entered |
| `gw` | `1` or `0`, never `1` under 2 VP | GW not entered |
| `ref` | `g-h:42` (Gurchon Hall deck) or `vdb:7ba857a1c` (deck that came from VDB) | matching by the list |
| `vdb` | VDB identifier, in addition to `ref=g-h:…` | ignored |
| `deck` | list played, crypt and library | list not compared |

An unreadable field stays empty without cancelling the others. A damaged list is ignored as
a whole: truncated, it would designate the wrong deck. The domain of a pasted link is not
checked, since nothing is loaded from that address.

## Opening

On the web, the game opens the link in a new tab with `noopener`, a condition for
Chrome to hand it to the installed PWA. Its Windows and Android versions go through the
system's default browser. When the application is not opened by the link, the
player pastes it on the Games page.
