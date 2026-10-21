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

## Sur un téléphone (Expo Go + Tailscale)

1. Installer Tailscale sur le téléphone et sur la machine du daemon (même tailnet).
2. Exposer le daemon dans le tailnet, au choix :
   - `CHEF_DAEMON_TCP=<ip-tailscale>:8787` (http, accepté sur une adresse 100.x) ;
   - ou `CHEF_DAEMON_TCP=127.0.0.1:8787` puis `tailscale serve --bg --https=443 http://127.0.0.1:8787`
     (https avec un vrai certificat `*.ts.net`, recommandé).
3. Lancer Metro joignable par le téléphone :
   `REACT_NATIVE_PACKAGER_HOSTNAME=<ip-tailscale-du-poste> bun run --cwd apps/mobile start`.
4. Ouvrir le QR code d'Expo avec Expo Go (SDK 58), puis « Add environment » et coller le lien
   d'appairage ou l'adresse + le token.

Les liens `chef://` ne s'ouvrent pas depuis Expo Go (schéma `exp://`) : il faut un dev build
(`npx expo run:ios` / `run:android`) pour tester l'ouverture directe d'un lien.

## Sur le web (pour développer)

```sh
CHEF_DAEMON_ALLOWED_ORIGINS=http://localhost:8081 CHEF_DAEMON_TCP=127.0.0.1:8787 node apps/daemon/dist/index.js
bun run --cwd apps/mobile web
```
