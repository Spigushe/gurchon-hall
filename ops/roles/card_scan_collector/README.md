# card_scan_collector

Installe l'outil de collecte de photos (`card-scan/collector`) : clone de la
branche, Node 24 par nvm sans changer la version par défaut, dossiers des photos
et de la configuration hors du clone, code d'accès, catalogue tiré de krcg,
unité systemd durcie et contrôle de `/healthz`.

Appelé par `ops/card_scan_collector.yml`, avec `username`, `github_token` (rôle
`github_token`), `card_scan_collector_repo` et `card_scan_collector_server_name`.
Les autres réglages sont dans `defaults/main.yml`.

`tasks/check_access_code.yml` et `tasks/check_port.yml` se lancent en
`pre_tasks`, avant toute modification du serveur.
