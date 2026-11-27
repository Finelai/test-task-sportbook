# Line service

The local stand uses the fixed player ID `player-1`. The HTTP offer endpoint
issues offers for that player. Use the same ID in gRPC confirmation requests.

The `line-check` Compose profile exposes gRPC at `127.0.0.1:9092` for manual
checks. The gRPC listener uses port 9092 inside the Compose network.

`LINE_GENERATION_INTERVAL` sets the interval between source updates as a Go
duration. The default is `5s`. Tests may set a longer interval to control
source data; source freshness remains 15 seconds.


`LINE_MAX_ODDS_CHANGE` sets the maximum absolute odds difference for reusing
and confirming an offer. The default is `0.50`; use a non-negative decimal
with up to two fractional digits. `LINE_OFFER_TTL` sets the validity period
for newly issued offers as a Go duration, such as `60s` or `2m`. The default
is `60s`. Both values are read on startup. Existing offers retain their saved
expiry; confirmation uses the current odds-difference setting.
