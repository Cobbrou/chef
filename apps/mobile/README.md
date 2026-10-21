# Chef mobile (POC)

Client Expo (React Native + TypeScript) qui parle directement au daemon d'un environnement, sans relais.
Il réutilise `@chef/protocol`, `@chef/domain` et `@chef/client-runtime` (connexion, liens, transcript).
Voir la RFC 0001 (environnements distants) et la RFC 0003 (app mobile).

## Ce que fait le POC

- appairage par lien `chef://pair?env=<url>#<token>` ou par adresse + token ;
- token stocké dans le Keychain / Keystore (`expo-secure-store`, `localStorage` sur le web) ;
- `hello` à la connexion, reconnexion automatique (backoff à jitter) et relance au retour au premier plan ;
- liste des threads de tous les environnements appairés, groupés par environnement ;
- vue d'un thread : replay paginé puis events en direct, détection des trous de séquence ;
- envoi d'un prompt de suivi, arrêt du run, réponse aux approbations (autoriser une fois / refuser).

## Lancer le daemon avec le listener TCP

```sh
bun run build:daemon
export CHEF_DAEMON_TOKEN="$(openssl rand -base64 32)"
CHEF_DAEMON_TCP=127.0.0.1:8787 node apps/daemon/dist/index.js
```

| Variable                      | Rôle                                                                    |
| ----------------------------- | ----------------------------------------------------------------------- |
| `CHEF_DAEMON_TCP`             | `host:port` du listener (absent : socket Unix seule, comme avant)       |
| `CHEF_DAEMON_TOKEN`           | token obligatoire, 32 caractères minimum                                |
| `CHEF_DAEMON_TOKEN_SCOPES`    | scopes du token, `read,operate` par défaut (`git`, `terminal`, `admin`) |
| `CHEF_DAEMON_ALLOWED_ORIGINS` | origines navigateur autorisées, ex. `http://localhost:8081` pour le web |

Le lien d'appairage s'obtient avec `bun run --cwd apps/daemon pair-link [url-publique]`.

## Sur un téléphone (Expo Go + réseau overlay : NetBird ou Tailscale)

Le téléphone et la machine du daemon doivent être sur le même réseau overlay privé, par exemple
NetBird (auto-hébergé ou netbird.cloud) ou Tailscale. L'app accepte le http simple, avec le token
en clair, uniquement vers :

- localhost, `127.0.0.0/8` et `::1` ;
- la plage `100.64.0.0/10`, utilisée par NetBird et Tailscale ;
- les noms en `*.netbird.cloud` et `*.ts.net` ;
- les domaines listés dans `EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS`, séparés par des virgules
  (par exemple le domaine DNS d'un NetBird auto-hébergé : `EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS=netbird.example.org`).
  La variable est lue au lancement de Metro.

Partout ailleurs, il faut du https.

1. Installer le client NetBird ou Tailscale sur le téléphone et sur la machine du daemon (même réseau).
2. Exposer le daemon sur l'overlay, au choix :
   - `CHEF_DAEMON_TCP=<ip-overlay>:8787` (http, accepté sur une adresse 100.64/10) ;
   - ou `CHEF_DAEMON_TCP=127.0.0.1:8787` derrière un proxy https (par exemple
     `tailscale serve --bg --https=443 http://127.0.0.1:8787` avec un certificat `*.ts.net`, ou un
     reverse proxy avec certificat sur l'hôte NetBird). C'est l'option recommandée.
3. Lancer Metro joignable par le téléphone :
   `REACT_NATIVE_PACKAGER_HOSTNAME=<ip-overlay-du-poste> bun run --cwd apps/mobile start`.
4. Ouvrir le QR code d'Expo avec Expo Go (SDK 58), puis « Add environment » et coller le lien
   d'appairage ou l'adresse + le token.

Les liens `chef://` ne s'ouvrent pas depuis Expo Go (schéma `exp://`) : il faut un dev build
(`npx expo run:ios` / `run:android`) pour tester l'ouverture directe d'un lien.

## Sur le web (pour développer)

```sh
CHEF_DAEMON_ALLOWED_ORIGINS=http://localhost:8081 CHEF_DAEMON_TCP=127.0.0.1:8787 node apps/daemon/dist/index.js
bun run --cwd apps/mobile web
```
