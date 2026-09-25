# Interface desktop

À lire pour ajouter un écran, un panneau, un composant partagé ou un état UI. [Architecture](architecture.md) définit la propriété Feature-Sliced Design ; [Technologies](technology.md) définit le protocole et la stack.

## Composer à partir du propriétaire

- Construire l'écran Projet ou Thread dans son slice `pages`. Garder le formulaire ou l'action spécifique à l'écran dans cette page. Extraire une `feature` pour une action réellement réutilisée, un `widget` pour un grand bloc indépendant/réutilisé, ou une `entity` pour une représentation de domaine utilisée par plusieurs écrans.
- Les appels à une autre slice passent par son interface publique. Le client protocole partagé transporte des commandes et événements typés ; les slices n'importent jamais un module Node/Electron du daemon.
- Partir des composants shadcn/ui détenus par Chef dans `packages/ui`, construits sur Base UI. Tailwind CSS v4 porte les tokens et le style du preset `b37ZhrPZw`. Les consommateurs importent les exports publics et la feuille de styles partagée ; les compositions métier restent dans leur page, widget ou feature.
- Les containers possèdent la mise en page, les appelants fournissent contenu et actions. Préférer `children` ou des slots nommés aux composants universels à nombreux drapeaux. Des props de données et variantes finies restent appropriées ; ne pas extraire chaque élément en composant.
- Pour ajouter une primitive ou sa story, suivre le [guide du package UI](../../packages/ui/README.md) et l'inventaire figé du registre. Storybook utilise le même thème et les mêmes exports que le renderer ; Native Select est exclu, Select reste inclus. Ajouter les stories dans le package, pas un second catalogue dans l'application.
- La création et la modification d’un Project réutilisent `features/manage-project` et la primitive publique `Sheet`, toujours à droite. Le renderer fournit les choix Local/Git/New project et la politique de mouvement ; la primitive ne connaît ni Project ni mode métier. La sidebar et la barre supérieure (futurs onglets) partagent la couleur `sidebar`, le contenu est un panneau inset ; la barre ne porte que le bouton de la sidebar. Les entrées de la sidebar sont compactes (`size="sm"`). En haut : New thread (désactivé avec une infobulle tant que les Threads n’existent pas) et Settings. Chaque Project est un accordéon (`Collapsible`) qui contiendra ses Threads : un clic le déplie, une action au survol ou au focus ouvre ses réglages ; son compteur montrera le nombre de Threads quand ils existeront, jamais le nombre de dépôts. En mode compact, un clic rouvre la navigation avec ce Project déplié. Un avatar ne représente que le Repository unique d’un Project ; un groupe vide ou multi-dépôts garde une icône de dossier.
- Sous `/settings/*`, la sidebar remplace son contenu par les sections de `pages/settings` (retour, recherche, General, Appearance, Projects, Tools). La gestion des Projects vit dans Settings : liste à `/settings/projects`, détail à `/settings/projects/$projectId`, qui sert aussi de dernière destination restaurée. Le thème se règle dans Appearance, l’identifiant de Machine s’affiche dans General. Les écrans de réglages composent `SettingsPage`, `SettingsSection` et `SettingsRow` du slice plutôt que des mises en page ad hoc.

## Choisir le propriétaire de l'état

| État                                                                      | Propriétaire                                                                                                   |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Écran actif, identifiants Project/Thread et paramètres d'URL partageables | TanStack Router ; valider les paramètres de route et de recherche.                                             |
| Projects, Threads, Runs, événements, diff Git et Sessions restaurables    | Daemon/SQLite ; le renderer souscrit aux changements et demande un snapshot lors de la reconnexion.            |
| Disposition persistée des panneaux                                        | Daemon via le protocole ; le renderer peut conserver un brouillon transitoire pendant le redimensionnement.    |
| Panneau actif dans le Thread et transitions coordonnées de l'interface    | Store Zustand dans le slice ou widget propriétaire, seulement si plusieurs composants doivent se synchroniser. |
| Champ de formulaire, ouverture d'un menu, focus temporaire                | État local React ou état du composant Base UI.                                                                 |
| PTY et exécution d'agent                                                  | Daemon ; xterm.js et les vues de Run ne sont que des clients de leur flux.                                     |

Ne pas recopier les Projects ou Runs entiers dans Zustand en tant que seconde source de vérité. Écrire des actions de store qui nomment les transitions et mettent à jour ensemble les valeurs dépendantes ; éviter les setters génériques et les instances globales de store quand la durée de vie appartient à un panneau. Une réponse asynchrone devenue obsolète après changement de Thread ne doit pas modifier le panneau suivant.

## Navigation et URL

- TanStack Router possède la navigation entre Projects et Threads. Utiliser un historique `hash` pour que les routes fonctionnent aussi depuis la page locale packagée d'Electron, sans réécriture par un serveur web. La route contient des identifiants opaques, jamais des chemins locaux, prompts ou secrets.
- Une route explicite prime. Au lancement sans route explicite, rétablir la dernière destination depuis la préférence conservée par le daemon en naviguant une seule fois ; le routeur reste ensuite l'unique propriétaire de l'écran actif. Retour/avance et rafraîchissement doivent conserver la même destination.
- Naviguer vers l’identifiant explicite d’une réponse `project-created`, jamais vers `snapshot.lastProjectId`. Une création ne modifie pas elle-même la préférence de navigation. Invalider les réponses de formulaire lorsque son tiroir se ferme ou se rouvre : un clone peut se terminer dans le daemon, mais sa réponse tardive ne doit ni fermer un nouveau brouillon ni détourner la navigation.
- Valider les paramètres de route et de recherche avec TanStack Router. Pour les filtres URL simples, utiliser son `validateSearch` ; ajouter nuqs seulement si un besoin réel dépasse cette interface, après vérification de son adaptateur TanStack expérimental dans Electron. Ne pas synchroniser le même filtre dans l'URL et Zustand.

## Détails d'interaction

- xterm.js affiche le terminal ; `node-pty` et le shell vivent dans le daemon. Détacher un panneau de sa Session n'équivaut pas nécessairement à terminer le shell : définir cette intention dans l'action utilisateur.
- Monaco affiche un diff de Git ; nettoyer abonnements, modèles et instances lorsque le panneau change de Thread ou se ferme. Les panneaux et onglets gardent une identité de Session stable pour permettre la restauration.
- Préserver navigation clavier, ordre de focus, libellés accessibles des actions à icône, contraste et taille utilisable des cibles dans les panneaux redimensionnables. Toute l’interface (renderer, messages du daemon et du main, stories) est en anglais ; garder les messages cohérents et distinguer absence de données, reconnexion et erreur récupérable.
- Pour les tiroirs Project et l’accordéon d’un Project, une ouverture/fermeture clavier est immédiate ; au pointeur, privilégier une entrée de 200 ms et une sortie de 150 ms sans rebond. Avec `prefers-reduced-motion`, supprimer la translation ou l’animation de hauteur. Les erreurs indiquent le champ concerné, le décrivent avec `aria-describedby` et lui rendent le focus.
- Lors d'un changement visible, vérifier le vrai écran et ses états chargement, vide, erreur et succès ; ne pas se satisfaire d'un typecheck. Voir [Testing](testing.md).
