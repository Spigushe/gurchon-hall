# Opening a deck in Gurchon Hall from another site: what the web allows

> Status: proposal, nothing is decided; note of understanding written on 2026-12-29
> Lot: none
> See also: [roadmap](../../roadmap.md), [VDB import decisions](../09-import-vdb/decisions.md), [API contract](../../reference/contrat-api.md)

The starting question: would `registerProtocolHandler`, a browser function, be useful to
the application? The answer is no. It works on no phone, and no site emits the links it
could open. Another function, `share_target`, answers the need better on Android.

The document starts from zero and gets more technical with each part.

| You are | Read |
| --- | --- |
| Curious, with no knowledge of the project or the web | parts 1 to 4 |
| Comfortable with the web, or in charge of deciding | parts 3 to 7 |
| A developer of the project | parts 5 to 9 |

## 1. The context, with no prerequisites

*Vampire: The Eternal Struggle* (VtES) is a card game. Each player builds their pack, the
“deck”, from the cards they own.

- **VDB** (`vdb.im`) is a site where players compose and publish their decks.
- **Gurchon Hall** is our application. It tracks the cards owned, the decks, the games and
  the tournaments.

A player sees a deck on VDB and wants to find it in Gurchon Hall. Today, they copy the
address of the deck, open Gurchon Hall, go to the import screen and paste the address.
That works, but on a phone one has to juggle between two applications.

```mermaid
sequenceDiagram
    actor J as Player
    participant V as VDB site
    participant G as Gurchon Hall
    J->>V: Looks at a deck
    J->>V: Copies its address
    J->>G: Opens the application, then the import screen
    J->>G: Pastes the address
    G-->>J: Shows the deck read
    J->>G: Confirms the import
```

We would like to replace the copying, the switch of application and the pasting with a
single gesture. For that, VDB, or the phone, must know how to pass information to Gurchon
Hall.

## 2. How a link finds its application

A web address begins with a word followed by a colon. That word is called the **scheme**,
or protocol. It says which type of program must take care of it.

| Address | Scheme | Who takes care of it |
| --- | --- | --- |
| `https://vdb.im/decks/abc123` | `https` | the browser |
| `mailto:lea@example.org` | `mailto` | the mail client |
| `tel:+33100000000` | `tel` | the phone |

The scheme can be compared to the note written on an envelope, which says which department
to hand it to. Your device keeps a register: “`mailto` envelopes go to the mail client”. If
no department matches, the envelope is not delivered and the link leads nowhere.

`registerProtocolHandler` lets a site ask to be entered in that register. An online mail
service can thus tell the browser: “send me the `mailto` links”. For Gurchon Hall, we would
invent a scheme, for example `web+vtes`. The `web+` prefix is imposed on schemes invented
by sites.

```mermaid
sequenceDiagram
    actor J as Player
    participant G as Gurchon Hall
    participant N as Browser
    participant S as Another site
    Note over J,N: Once, on each browser
    J->>G: Enables opening of VtES links
    G->>N: Asks to receive web+vtes links
    N->>J: May ask for confirmation
    J-->>N: Accepts
    Note over J,S: Later
    J->>S: Clicks a web+vtes link
    S->>N: Passes on the link
    N->>N: Consults its register
    N->>G: Opens Gurchon Hall with the link
```

The scheme assumes three things: a browser that has this function, a player who has enabled
it, and a site that publishes `web+vtes` links. One missing is enough for nothing to
happen.

## 3. The limits of `registerProtocolHandler`

### 3.1 No phone supports it

State observed on 2026-12-29 in the compatibility data published by MDN, the reference
documentation of the web:

| Browser | `registerProtocolHandler` | `protocol_handlers` (variant for installed application) |
| --- | --- | --- |
| Chrome, computer | yes, since version 13 | yes, since 96 |
| Edge, computer | yes, since 79 | yes |
| Firefox, computer | yes, since 2 | no |
| Safari, Mac | no | no |
| Chrome, Android | **no** | **no** |
| Firefox, Android | **no** | **no** |
| Samsung Internet | **no** | **no** |
| Safari, iPhone and iPad | **no** | **no** |

Yet Gurchon Hall was designed for entering a game at the club, phone in hand. The gain
would only exist on a computer, where copying and pasting an address costs the least.

No code on our side gets around this limit. The entry in the register is made by the
browser: if it does not offer the function, a site cannot add it.

### 3.2 Nobody emits these links

VDB publishes `https://vdb.im/…` addresses. A handler registered for `web+vtes` will never
see them go by.

One might want to register for `https`. The standard forbids it, rightly: a site that
received all `https` links would see all of the person's browsing. Nor can a site ask for
“only the links from `vdb.im`”, because registration covers a whole scheme, never a site
name.

```mermaid
flowchart TD
    A["Click on a link"] --> B{"Which scheme?"}
    B -->|"https, as on VDB"| C["The browser opens the original site"]
    C --> D["Gurchon Hall is not called"]
    B -->|"web+vtes"| E{"Compatible browser?"}
    E -->|"No: phones, Safari"| F["The link leads to nothing"]
    E -->|"Yes: some computers"| G{"Handler registered?"}
    G -->|"No"| F
    G -->|"Yes"| H["Gurchon Hall opens"]
```

We would therefore have to convince VDB to add a `web+vtes` link. If VDB agreed to add a
link for us, a plain `https` link to Gurchon Hall would be preferable: it would work
everywhere, without registration.

### 3.3 An invented link shares badly

An `https` link received in a message opens for everyone. A `web+vtes` link has no effect
for anyone who has not registered Gurchon Hall, and the message received does not explain
why. Many messaging apps would probably not recognise the address as a clickable link.

The application already has `https` share links: `#/liste/<jeton>` for a list and
`#/compte-rendu/<jeton>` for a tournament. They open without an account or installation.
Doubling them with an invented scheme would lose that quality.

## 4. The other way: receiving a share

On a phone, we all know the “Share” button, which displays a list of applications.
`share_target` lets an installed web application appear in that list.

The change lies in the starting point. With a protocol handler, the **link** must designate
Gurchon Hall. With sharing, it is the **player** who chooses it: VDB's address does not have
to change, and VDB has nothing to do.

```mermaid
sequenceDiagram
    actor J as Player
    participant C as Chrome on Android
    participant A as Android share menu
    participant G as Installed Gurchon Hall
    J->>C: Looks at a deck on VDB
    J->>C: Taps Share
    C->>A: Passes on the deck address
    A-->>J: Shows the applications
    J->>A: Chooses Gurchon Hall
    A->>G: Opens the application with the address
    G-->>J: Shows the prefilled import
    J->>G: Checks, then confirms
```

This way has its limits too:

| Browser | `share_target` |
| --- | --- |
| Chrome, Android | yes, since version 76 |
| Samsung Internet | yes |
| Chrome and Edge, computer | yes, since 89 |
| Firefox, Android and computer | no |
| Safari, iPhone, iPad and Mac | **no** |

The application must be **installed**: a plain tab does not appear in the share menu. On
iPhone, copy and paste therefore remains the normal route.

## 5. The solutions side by side

| Solution | Android | iPhone | Computer | Depends on VDB | Opinion |
| --- | --- | --- | --- | --- | --- |
| Copy and paste (existing) | yes | yes | yes | no | keep, it is the common fallback |
| `registerProtocolHandler` | no | no | Chrome, Edge, Firefox | yes | rule out |
| `protocol_handlers` | no | no | Chrome, Edge | yes | rule out |
| `share_target` | yes, if installed | no | Chrome, Edge, if installed | no | keep if the need is confirmed |
| `https` link to the prefilled import, placed by VDB | yes | yes, in the browser | yes | yes | good complement, to propose to VDB |
| `scope_extensions` | experimental | no | experimental | yes | rule out for now |

`scope_extensions` lets an installed application handle the addresses of another site,
provided that site authorises it. VDB would therefore have to entrust us with opening its
own links, which it has little reason to do.

`share_target` and the link placed by VDB lead to the same prefilled screen. The work on
the Gurchon Hall side would be largely shared.

## 6. What happens after opening

Opening the application is not enough to get the deck. VDB has two forms of address, which
[`parseDecklist.ts`](../../../frontend/src/features/decks/import/parseDecklist.ts)
already knows how to distinguish:

- `https://vdb.im/decks/deck?…#…` carries the whole card list. It is read on the device,
  even without a network.
- `https://vdb.im/decks/<id>` only carries an identifier. The list must be requested from
  VDB, hence a network and an open session.

```mermaid
sequenceDiagram
    participant G as Application
    participant B as Gurchon Hall server
    participant V as VDB API
    G->>G: Analyses the text received
    alt The address carries the list
        G->>G: Reads the cards on the device
    else The address carries an identifier, online
        G->>B: GET /vdb/decks/abc123
        B->>V: GET /api/deck/abc123
        V-->>B: Deck content
        B-->>G: Name, author and cards
    else The address carries an identifier, offline
        G-->>G: Explains that this link is read online
    end
    G->>G: Shows the preview, waits for confirmation
```

No opening mechanism lifts this constraint. Offline, a share should keep the address in the
import field, so that the player can continue once the network is back.

## 7. Security and privacy

Information arriving from outside is not reliable. Any page can manufacture a link, and any
application can share any text.

1. **No write without confirmation.** A share prefills the import, it never creates a deck.
   Without this rule, a booby-trapped link would modify a player's data.
2. **The server only receives the identifier.** This is already the case: the pattern
   `^[A-Za-z0-9:_-]{1,64}$` is checked on both sides, and the VDB host is fixed in the
   code. Relaying a whole address would allow our server to be made to call any machine
   (the flaw known as SSRF).
3. **The shared text may be private.** A player can make a mistake and share a personal
   message. Placed in the page address, that text can enter the history and the web server
   logs if the request reaches it. It must be removed from the address as soon as it is
   read.

The HTML standard also asks browsers to resist sites that would register for many schemes,
and never to change a default choice without the person's agreement.

## 8. Details for experts

### 8.1 Constraints of `registerProtocolHandler(scheme, url)`

- `scheme` belongs to a closed list (`mailto`, `tel`, `magnet`, `matrix`…) or matches
  `web+` followed by one or more lowercase ASCII letters. `web+vtes` is valid;
  `web+vtes-deck` and `web+vtes2` are not. A refusal raises `SecurityError`.
- `url` contains `%s`, otherwise `SyntaxError`. It is HTTP(S) and of the same origin as the
  page, otherwise `SecurityError`. The function requires a secure context.
- The first occurrence of `%s` is replaced by the **whole** URL, scheme included, encoded
  as a component.
- The standard leaves the browser to choose the timing and form of consent. The call
  returns nothing: the page does not know whether the registration succeeded.
- `unregisterProtocolHandler` exists in the standard, but not in Firefox.

Our hash router does not stand in the way: the standard only excludes `%s` from the host
and port.

```js
navigator.registerProtocolHandler("web+vtes", "/#/decks?action=importer&lien=%s");
// web+vtes:deck/abc123 would open
// /#/decks?action=importer&lien=web%2Bvtes%3Adeck%2Fabc123
```

The `lien` parameter is imagined for the example, the application does not read it today.

`protocol_handlers` declares the same thing in the manifest. Registration happens at
installation, the operating system can then pass on links coming from other programs, and
Chrome asks for confirmation at the first launch by this route.

### 8.2 Sketch for `share_target`

The manifest of `frontend/vite.config.ts` declares no target today. The addition would look
like this:

```ts
share_target: {
  action: "/",
  method: "GET",
  params: { title: "partage_titre", text: "partage_texte", url: "partage_url" },
},
```

The points to deal with:

1. **The `url` field arrives empty on Android.** The sharing system does not have this
   field: the address is most often found in `text`, sometimes in `title`. All three must
   be read.
2. **The address may be surrounded by text.** `parseImportInput` only recognises an address
   if the text has no space. “My deck https://vdb.im/decks/abc123” would be read as a card
   list. The address must be extracted before calling it.
3. **The parameters arrive in `location.search`,** whereas the router only reads
   `location.hash`. They must be converted at start-up, then the address cleaned with
   `history.replaceState`, which also avoids replaying the share on a reload.
4. **`GET` suits better than `POST`.** A `POST` must be intercepted by custom code in the
   service worker, whose current configuration is generated by Workbox. It is only needed
   to receive files.
5. **The `action` path must not be that of an API route.** The prefixes of
   `API_ROUTE_PREFIXES`, `/decks` among them, escape the service worker's navigation
   fallback and would not open offline. The root `/` does not pose this problem.
6. **The session may have expired.** The share must survive going through the sign-in
   screen.
7. **The application may already be open,** with an entry in progress. It must be checked
   that the share does not lose it. `launch_handler` partly settles this behaviour, on
   Chromium only.

```mermaid
flowchart TD
    A["Share received in location.search"] --> B["Read text, title and url"]
    B --> C["Extract a VDB address"]
    C --> D["Clean the page address"]
    D --> E{"Session open?"}
    E -->|"No"| F["Keep the share, ask to sign in"]
    F --> G
    E -->|"Yes"| G{"VDB address found?"}
    G -->|"No"| H["Show the received text in the import field"]
    G -->|"Yes"| I["Prefill the import"]
    H --> J["The player checks and confirms"]
    I --> J
```

This change requires no new table, route or `/sync` operation type. It touches the manifest
and the start-up of the application: the four offline guarantees therefore have to be
checked again.

### 8.3 What remains to be tried on a device

These points have not been tested for this note:

- the exact content passed on by Chrome on Android when a VDB deck page is shared;
- the delay before an already installed application appears in the share menu after its
  manifest is updated;
- what happens to an entry in progress when a share arrives;
- the behaviour on iPhone of an `https` link to Gurchon Hall when the application is
  installed: if it opens in Safari, the player may have to sign in there again.

## 9. Recommendation

Rule out `registerProtocolHandler` and `protocol_handlers`. Re-examine this choice if
Chrome on Android supports them **and** if a VtES site publishes links in a common scheme;
one of the two conditions without the other is not enough.

Keep `share_target` as a lead, outside v2.5.1. It would touch deck import and would find
its place near Lot 15b. Before committing to it, a trial of a minimal page on an Android
phone would answer the first three questions of part 8.3.

In all cases, keep copy and paste, the only route common to all devices.

## Glossary

| Term | Meaning |
| --- | --- |
| API | set of requests that one program accepts from another |
| Chromium | base common to Chrome, Edge, Opera and Samsung Internet |
| Hash | part of an address after `#`, which the browser does not send to the server |
| Manifest | file that describes a web application: name, icons, capabilities |
| Origin | scheme, site name and port of an address, for example `https://vdb.im` |
| PWA | site that can be installed and used like an application |
| Service worker | program kept by the browser, which lets the application open without a network |

## Sources

Consulted on 2026-12-29.

- [HTML standard, scheme handlers](https://html.spec.whatwg.org/multipage/system-state.html#custom-handlers)
- [MDN, `registerProtocolHandler`](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/registerProtocolHandler)
- [MDN compatibility data](https://github.com/mdn/browser-compat-data), for the tables of parts 3 and 4 and the `scope_extensions` row
- [Chrome, protocol handlers of a PWA](https://developer.chrome.com/docs/web-platform/best-practices/url-protocol-handler)
- [Chrome, Web Share Target](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)
