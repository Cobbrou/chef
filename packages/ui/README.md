# UI de Chef

Primitives React détenues par Chef, générées avec **shadcn 4.21.0**, **Base UI** et le preset **`b37ZhrPZw`** (`base-nova`, neutral/indigo, Outfit ; les icônes Lucide du preset sont remplacées par Central Icons, voir plus bas). Le CSS Tailwind v4 est partagé avec les consommateurs. Storybook est le seam de démonstration et de test ; aucun daemon ou Electron n'est nécessaire.

## Lancer et vérifier

Prérequis : **Node ≥ 22.12**, **Bun ≥ 1.3.14**. Bun gère les dépendances et lance les scripts ; les CLI Storybook/Vitest utilisent Node. Versions résolues dans le lockfile racine.

Depuis la racine du dépôt :

```sh
bun install --frozen-lockfile
bun run --cwd packages/ui playwright install chromium
bun run storybook
```

Storybook s'ouvre sur `http://localhost:6006`. Le bouton de thème bascule clair/sombre. Les contrôles permettent de choisir variante, taille et état désactivé. La story **Toggle / Text Style** utilise un état React réel : cliquer sur Bold modifie le texte d'aperçu et son statut ; Espace désactive de nouveau le formatage. Les icônes et la police sont locales.

```sh
# Vérification ciblée pendant le développement
bun run --cwd packages/ui typecheck
bun run --cwd packages/ui test:storybook src/stories/toggle.stories.tsx

# Toutes les stories, sans mode watch, depuis le monorepo
bun run test:storybook

# Construire puis ouvrir le catalogue statique
bun run build:storybook
bun run --cwd packages/ui preview:storybook
```

Les mêmes scripts existent directement dans le workspace UI. Arrêter le serveur de développement avant d'utiliser le preview statique sur le même port. Le script `test:storybook:watch` est disponible pour itérer. Les fonctions `play` s'exécutent aussi dans l'interface Storybook ; les exécutions non interactives utilisent Vitest avec le fournisseur Playwright et un vrai Chromium. Le runner est limité à ce workspace.

Un test doit observer une intention et son résultat (valeur, état pressé, désactivation, focus), jamais les wrappers ou classes CSS internes. Avant livraison, ouvrir aussi le catalogue construit et inspecter les thèmes, Outfit, les icônes et le focus clavier : un test vert n'est pas une preuve visuelle.

## Consommer le package

Déclarer `@chef/ui` comme dépendance workspace et utiliser ses exports, sans alias vers les sources :

```tsx
import { Button } from "@chef/ui/components/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@chef/ui/components/collapsible";
import { Input } from "@chef/ui/components/input";
import { Toggle } from "@chef/ui/components/toggle";
import { Sidebar, SidebarProvider, SidebarTrigger } from "@chef/ui/components/sidebar";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@chef/ui/components/sheet";
import { Toaster } from "@chef/ui/components/sonner";
import "@chef/ui/styles.css";
```

Le consommateur React/Vite active Tailwind v4. La feuille partagée déclare ses sources de composants pour que leurs classes soient générées même depuis un autre workspace. Une classe `dark` sur un ancêtre active le thème sombre. React est une peer dependency ; Storybook et le runner sont des outils de développement et ne font pas partie des exports.

Les icônes viennent de [Central Icons](https://iconists.co/central), variante trait `@central-icons-react/round-outlined-radius-3-stroke-2` (licence payante d'iconists), déclarée dans `packages/ui` et `apps/desktop`. La variante pleine `@central-icons-react/round-filled-radius-3-stroke-2`, déclarée dans `packages/ui`, sert aux icônes d'état, comme le bouton de la sidebar. Importer chaque icône par son chemin (`@central-icons-react/round-outlined-radius-3-stroke-2/IconSettingsGear2`), jamais le barrel `CentralIcon`. Les icônes sont décoratives par défaut (`aria-hidden`) et se dimensionnent en CSS comme les autres SVG (`size-4`, `[&_svg]:size-*`). Préférer `IconCrossMedium` et `IconPlusMedium` pour les croix et plus ; les chevrons `Small` sont trop petits sous 16 px, utiliser `IconChevronRight`/`IconChevronLeft`. Le CLI shadcn génère encore des imports `lucide-react` (le preset déclare `iconLibrary: "lucide"`) : remplacer chaque icône par son équivalent Central avant de livrer un composant ajouté, sans réintroduire `lucide-react`. Le script `preinstall` du paquet vérifie `CENTRAL_LICENSE_KEY`, mais Bun bloque les scripts des dépendances non approuvées : la licence reste à fournir par l'équipe.

`SidebarProvider` entoure `Sidebar` et le contenu associé ; `SidebarTrigger` ouvre la navigation, y compris en petit écran. Le package exporte aussi `TooltipProvider` depuis `@chef/ui/components/tooltip` pour les libellés des boutons repliés. Placer `Toaster` une seule fois à la racine du renderer, sous `ThemeProvider` de `next-themes` ; les actions appellent `toast` depuis `sonner`. Le desktop conserve le thème clair/sombre dans le stockage local d'Electron et signale avec Sonner la perte puis le retour de connexion au service local.

`Sheet` compose le vrai dialogue Base UI (focus modal, Escape et retour au déclencheur). `SheetContent` accepte `side`, `closeLabel` pour traduire l’action de fermeture et `instant` pour supprimer la transition de cette ouverture/fermeture, sans modifier le comportement des autres consommateurs. La durée, le mouvement réduit et la politique clavier/pointeur appartiennent à l’appelant. La story **Sheet / Editing** vérifie son cycle de focus et un formulaire contrôlé ; les choix de dépôt restent dans le renderer.

`Collapsible` compose le Collapsible de Base UI sans style : le déclencheur porte `aria-expanded` et `data-panel-open`, le panneau expose `--collapsible-panel-height` avec `data-starting-style`/`data-ending-style` pour animer sa hauteur. Comme pour `Sheet`, durée, mouvement réduit et politique clavier/pointeur appartiennent à l’appelant. La story **Collapsible / Folder** vérifie l’ouverture au pointeur, la fermeture au clavier et le focus conservé sur le déclencheur.

Les sources générées et `components.json` appartiennent au package. Storybook consomme les exports publics, sans alias de résolution spécial ni tokens dupliqués. Les compositions métier de Chef restent dans le renderer, pas dans les primitives.

## Inventaire figé et lots suivants

[registry-inventory.json](registry-inventory.json) est l'inventaire de référence du registre officiel **base-nova**, relevé le 23 septembre 2026 : **61 entrées installables**, chacune attribuée à un seul ticket. Il contient les URL, SHA-256 des réponses et dépendances de registre par composant.

| Ticket                                                | Famille                                          | Entrées |
| ----------------------------------------------------- | ------------------------------------------------ | ------: |
| [#19](https://github.com/Romariin/chef-new/issues/19) | Button et Toggle, livrés ici                     |       2 |
| [#21](https://github.com/Romariin/chef-new/issues/21) | Saisie et sélection                              |      14 |
| [#22](https://github.com/Romariin/chef-new/issues/22) | Dialogues et menus                               |      11 |
| [#20](https://github.com/Romariin/chef-new/issues/20) | Présentation, navigation, agencement et feedback |      25 |
| [#23](https://github.com/Romariin/chef-new/issues/23) | Composants avancés et entrées restantes          |       9 |

Sidebar, Sonner et Collapsible, avec les dépendances techniques de Sidebar, sont déjà disponibles pour le parcours desktop ; cela ne livre pas les autres entrées du ticket #20. Leurs stories `Sidebar / Local Navigation`, `Sonner / Feedback` et `Collapsible / Folder` montrent l'interaction et les deux thèmes dans le catalogue.

`Input`, déjà présent comme dépendance technique de Sidebar, est exporté pour les formulaires Project. Sa composition métier est vérifiée dans le parcours desktop ; cela ne livre pas le catalogue de saisie/sélection du ticket #21. `Sheet`, également déjà présent pour Sidebar, est exporté et documenté dans sa propre story sans livrer les autres dialogues du ticket #22.

**Native Select est exclu**, y compris s'il réapparaît comme dépendance indirecte ; **Select reste prévu**. L'entrée `form` du registre est un marqueur vide, sans fichiers ni dépendances : elle n'est pas un composant installable. Les blocs, templates, recettes documentaires et utilitaires ne sont pas des composants supplémentaires à inventer.

Pour ajouter un composant attribué à son ticket :

1. Consulter son entrée dans l'inventaire, ses dépendances et la variante Base UI. Le registre distant est mutable même avec une version du CLI fixée : comparer la réponse à son SHA-256 et expliciter toute évolution avant de changer le périmètre figé.
2. Utiliser le CLI **4.21.0** depuis ce workspace, avec la configuration existante. Prévisualiser l'ajout (`shadcn add <nom> --dry-run`) avant de l'appliquer. Ne pas réinitialiser le preset ni forcer l'écrasement des adaptations.
3. Générer les dépendances techniques manquantes si nécessaire, sans attendre le ticket de leurs stories ; réutiliser les sources déjà présentes. La propriété des stories reste celle de l'inventaire. Les modifications partagées du manifest/lockfile doivent être intégrées ensemble, pas résolues en perdant les dépendances d'un autre lot.
4. Ajouter les exports explicites nécessaires et une story de composition utilisant cette interface. Ajouter des interactions `play` lorsqu'elles protègent une transition observable pertinente ; les variantes purement visuelles peuvent rester des stories de rendu, sans assertion artificielle. Ne pas exporter les stories, configurations ou chemins internes arbitraires.

Initialisation de cette livraison : `shadcn init --preset b37ZhrPZw --base base --no-monorepo --no-reinstall`, puis `shadcn add button toggle`. Les composants et tokens viennent du générateur ; l'intégration locale ajoute les exports, la découverte CSS inter-workspace et le consommateur Storybook.
