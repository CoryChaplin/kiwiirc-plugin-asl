# Tests

Two kinds: Node suites that import the plugin's modules directly, and Playwright probes that
drive a running Kiwi IRC.

## Node suites — `tests/unit/`

```bash
yarn test
```

No browser, no server. Each suite stubs what it needs (`window`, `document`, `localStorage`,
`kiwi`); `env.mjs` holds the shared stubs of the `parcours` suites.

| Suite | Covers |
|---|---|
| `safespace-core` | exposure by mode and profile, forcing, minors, the draw, server modes, refusals |
| `safespace-gate` | the gate of strangers' private messages: hold, WHO, verdicts, account, operators |
| `safespace-masks` | links, photos and crude messages masked in the opening, masked words |
| `safespace-ui-state` | what the rail and the view derive from the settings |
| `safespace-network` | the network it lives on (`safeSpace.network`): direct and bouncer, at the 001 and the 005 |
| `safespace-bnc-modes` | server modes from what the server has; behind KiwiBNC, after the account settings, one letter at a time |
| `safespace-catchup` | behind a bouncer: its conversations taken out of the list, their history kept from Kiwi, passed or deleted |
| `parcours-journey` | `pv_inconnu_recu`, `salon_retrouve` |
| `parcours-rank` | `rang_10min` |
| `parcours-returns` | newcomers and returns, per identifier |
| `parcours-bots` | bots kept out of the journey |

## Probes — `tests/probes/`

They need Python 3 with Playwright and Chromium, and a Kiwi dev server (`KIWI_URL`, default
`http://localhost:8080/`) serving this plugin's build from `static/plugins/`; the `games-*`
probes also need the games plugin. Build and copy first: a probe tests what the server serves.

Each probe rewrites `static/config.json` on the fly to set its own `safeSpace` block (a local
`safeSpace` block is renamed so it does not win), builds a fake network fed with raw IRC
lines, and prints a JSON report to read: they check by eye, they do not assert.
Screenshots go to `tests/probes/shots/` (`SHOTS_DIR` to change it).

| Probe | Arguments | Covers |
|---|---|---|
| `dry-mode.py` | `MODE [AGE]` — `absent`, `off`, `dry`, `trial`, `all` | nothing visible in `dry`, simulated counts, the group (minor under 18) |
| `server-modes.py` | `MODE [FORCED] [noclick]` | modes at registration, refusals explained to the sender |
| `gate.py` | — | hold, WHO, release, drop; adult channels |
| `masks.py` | — | masks in an open conversation, reveal, allow, block from a masked word |
| `surfaces.py` | `FORCED VIEWPORT THEME` — `habituee`/`test`, `desk`/`mob`, `light`/`dark` | rail, view, scroll, discovery card, cut note, layout |
| `keyboard.py` | same as `surfaces.py` | Tab order and focus in the view |
| `games-cut.py` | — | game invites refused, pause and resume when the shared channel goes |
| `games-invites.py` | — | the refusal note in every game, Pictionary included |

```bash
python3 tests/probes/dry-mode.py dry
python3 tests/probes/dry-mode.py trial 16
python3 tests/probes/surfaces.py habituee mob dark
```

The probes pick the plugin's own `irc.registered` listener by a fragment of the built code:
after a change to that listener, update the fragment if a probe reports no listener.
