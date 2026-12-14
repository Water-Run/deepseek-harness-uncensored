# DB-IP country data attribution

IP Geolocation by [DB-IP](https://db-ip.com).

The bundled `dbip-country-lite-2026-12.mmdb.gz` is the unmodified December 2026 IP to Country Lite database. It is distributed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/), independently of this package's code license. The data provider's [download page](https://db-ip.com/db/download/ip-to-country-lite) describes its reduced coverage and accuracy. Country results are estimates, not proof of a server's physical location or ownership.

Download the [original MMDB archive](https://download.db-ip.com/free/dbip-country-lite-2026-12.mmdb.gz).

DB-IP built this database on 2026-12-01 at 02:37:53 UTC. The uncompressed file matches the SHA-1 published by DB-IP (`4b021e5c70e810a04ef3eee0eafe85b4b232dd9c`). The SHA-256 values for both the archive and the MMDB file are pinned in `src/country-source.ts`.

A web composition displaying or using these results must show the linked attribution above on the relevant page. The target protection settings panel displays this attribution with the active database status.
