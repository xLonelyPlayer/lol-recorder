# Check results

## 1. League client (2026-12-28)

All endpoints answer with status 200: current summoner, gameflow session, champion summary, champion icons, queues, match list and match detail.

- **Only the 20 newest matches are available.** The list ignores `begIndex` and `endIndex`, for `current-summoner` and for a `puuid`, up to a range of 0 to 199. The older v3 path does not accept the request. On this account, 20 matches reach back to 2026-12-06.
- A list entry contains one participant, the account's own player. The detail at `/lol-match-history/v1/games/<gameId>` contains all ten, with the same statistics fields.
- `participantIdentities[].player.puuid` exists in both.
- A remake is expected as `gameEndedInEarlySurrender: true` in the player's statistics. None of the 20 matches is a remake, so this is not confirmed.
- Queue names are in Portuguese, for example "Ranqueada Solo/Duo". Champions have a language-independent `alias`.
- In champion select, `gameData.gameId` is 0.
