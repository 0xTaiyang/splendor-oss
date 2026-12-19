# Splendor for LAN play

An unofficial variant for 2–4 players on a trusted local network. One computer runs the game and everyone plays in a browser. This edition uses a custom deck and fictional patrons, with room chat and manual saves.

## Start a game

Use Python 3.12 or 3.13. The server uses only the standard library.

```sh
git clone https://github.com/0xTaiyang/splendor-oss.git
cd splendor-oss
python3 server.py
```

On Windows use `py server.py`. Open the printed LAN link and share it with the group. The first player hosts the table. Once everyone joins, the host starts the game and the lobby locks. To reconnect, open the same address in the same browser profile.

The server listens on all interfaces over plain HTTP by default. Keep it off the public internet. For a single computer, use `python3 server.py --host 127.0.0.1` and separate browser profiles. Use `--port 9000` if port 8000 is busy. Press Ctrl+C to stop.

## Save and resume

The host can save one checkpoint. After a restart, players can reclaim their seats from their original browsers and the host can resume or start fresh. Changes after the last save are lost on restart.

Keep `checkpoint.json` private. It contains the board, player names, session tokens and recent chat in plain text. The file and temporary saves are ignored by Git.

## How to play (quick reference)

Choose one action per turn.

| Action | Details |
|---|---|
| **Take 3 gems** | Three tokens of different colors. |
| **Take 2 gems** | Two of the same color — only if the bank has at least 4. |
| **Reserve a card** | Take a face-up card (or blind from a deck) plus 1 gold if available. Max 3 reserved. |
| **Buy a card** | Pay its cost with tokens and/or your permanent bonuses. Gold is wild. |

- Cards give a **permanent gem bonus** and sometimes **prestige points**.
- **Nobles** are worth 3 points and visit you automatically when your bonuses
  meet their requirement (you choose if several qualify).
- The game ends when someone reaches **15 prestige**; finish the round so
  everyone has had the same number of turns.

## Tests

```sh
python3 test_game.py
python3 test_playthrough.py
python3 test_server.py
python3 test_sse.py
```

## Credits and licenses

Based on [Srivar’s Splendor Local Network Edition](https://github.com/Srivar-Burla/splendor), released under the [MIT license](LICENSE). The same license applies to this edition’s code. The patron tiles show initials. No commercial game artwork is bundled.

- [QR Code Generator](static/qrcode.js) by Kazuhiko Arase, copyright 2009, uses the [MIT license](LICENSE). The original notice is in the source.
- [Fraunces](static/fonts/fraunces-OFL.txt) and [Public Sans](static/fonts/publicsans-OFL.txt) are distributed under the SIL Open Font License 1.1.

Splendor is a trademark of Space Cowboys / Asmodee. This independent project has no affiliation with or endorsement from the publisher.
