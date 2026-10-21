# Chef mobile (POC)

Client Expo (React Native + TypeScript) qui parle directement au daemon d'un environnement, sans relais.
Il réutilise `@chef/protocol`, `@chef/domain` et `@chef/client-runtime` (connexion, liens, transcript).
Voir la RFC 0001 (environnements distants) et la RFC 0003 (app mobile).

## Ce que fait le POC

- « Add environment » : scan du QR code (`expo-camera`), lien collé, ou saisie à la main de
  l'adresse et d'un code court `XXXX-XXXX` ou du token ; confirmation (machine, adresse, réseau,
  scopes) avant de stocker quoi que ce soit ;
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

## Appairer un iPhone avec Expo Go et NetBird

Le téléphone et le Mac doivent être sur le même réseau NetBird (auto-hébergé ou netbird.cloud ;
Tailscale marche pareil). L'app accepte le http simple, avec le code ou le token en clair,
uniquement vers :

- localhost, `127.0.0.0/8` et `::1` ;
- la plage `100.64.0.0/10`, utilisée par NetBird et Tailscale ;
- les noms en `*.netbird.cloud` et `*.ts.net` ;
- les domaines listés dans `EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS`, séparés par des virgules, par
  exemple le domaine DNS d'un NetBird auto-hébergé :
  `EXPO_PUBLIC_CHEF_OVERLAY_DOMAINS=netbird.example.org`. La variable est lue au lancement de Metro.

Partout ailleurs, il faut du https : l'écran « Enter by hand » bloque l'adresse avant tout envoi,
et la même règle (`routeSendsTokenInClear`) s'applique à un lien scanné ou collé.

1. Installer NetBird sur l'iPhone et sur le Mac, connectés au même réseau. Noter l'IP NetBird du
   Mac (`netbird status`, une adresse en `100.x.y.z`).
2. Faire écouter le daemon sur cette IP : dans Chef, Settings › Devices (« Listen on the
   network ») ou, pour un daemon lancé à la main, `CHEF_DAEMON_TCP=<ip-netbird>:8787`
   (`CHEF_DAEMON_TCP` reste prioritaire sur les réglages). Alternative recommandée hors overlay :
   `CHEF_DAEMON_TCP=127.0.0.1:8787` derrière un proxy https (par exemple
   `tailscale serve --bg --https=443 http://127.0.0.1:8787`).
3. Lancer Metro joignable depuis le téléphone :
   `REACT_NATIVE_PACKAGER_HOSTNAME=<ip-netbird> bun run --cwd apps/mobile start`.
4. Scanner le QR code d'Expo avec l'appareil photo de l'iPhone (ou depuis Expo Go, SDK 58).
5. Dans l'app : « Add environment », puis scanner le QR code Chef affiché sur le Mac dans
   Settings › Devices › Pair a device, ou « Enter by hand » avec l'adresse et le code court. Le
   champ « Code or token » accepte aussi un `CHEF_DAEMON_TOKEN` (daemon en variables
   d'environnement) ; minuscules, tiret absent et confusions `I`/`L`→`1`, `O`→`0` sont corrigés.
6. Vérifier la confirmation (machine, adresse, réseau, scopes), puis « Pair this phone ».

Caméra : au premier scan, iOS demande l'autorisation (texte défini par le plugin `expo-camera`
dans `app.json`). Si elle a été refusée, l'écran propose « Open Settings » ; « Paste link » et
« Enter by hand » restent disponibles. Sur le web, sans caméra, seul l'écran « No camera here »
s'affiche à la place du viseur.

Les liens `chef://` ne s'ouvrent pas depuis Expo Go (schéma `exp://`) : il faut un dev build
(`npx expo run:ios` / `run:android`) pour tester l'ouverture directe d'un lien.

### Ce qui dépend de la branche daemon (remote-04)

Aujourd'hui, seul le token long fonctionne de bout en bout : aperçu réel (`hello` du daemon :
nom, plateforme, scopes), stockage, connexion. Le reste passe par l'adaptateur
`src/model/pairing.ts`, dont les fonctions `todoRemote04*` attendent la branche
`feat/remote-04-qr-pairing` :

- code court et secret à usage unique `cps_…` : aperçu sans consommer le code et échange contre
  un token d'appareil (« Shown there as » est le nom envoyé au daemon) ; en attendant, l'app
  répond « This computer can't take codes yet » ;
- message unique pour un code expiré ou déjà utilisé ;
- « Access revoked » distinct de « Token refused » sur l'écran Environments.

Pour voir ces écrans sans le daemon, en dev uniquement :
`EXPO_PUBLIC_CHEF_PAIRING_FIXTURES=1 bun run --cwd apps/mobile web`, puis « Enter by hand » avec
`7KQM-4XPD` (confirmation), `7KQM-7ERM` (scope terminal), `7KQM-0000` (code expiré) ou
`DEAD-0000` (injoignable) ; un token refusé s'y affiche comme révoqué. Ces données ne sont jamais
incluses dans un bundle de production (`__DEV__`).

## Sur le web (pour développer)

```sh
CHEF_DAEMON_ALLOWED_ORIGINS=http://localhost:8081 CHEF_DAEMON_TCP=127.0.0.1:8787 node apps/daemon/dist/index.js
bun run --cwd apps/mobile web
```

Le web lit la caméra si le navigateur en a une ; sinon « Paste link » et « Enter by hand » suffisent.

## Vérifier

```sh
bun run --cwd apps/mobile typecheck
bun run --cwd apps/mobile test   # saisie du code, liens scannés, réseau
```
