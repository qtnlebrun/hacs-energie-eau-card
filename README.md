# Carte Énergie & Eau

Carte Lovelace pour Home Assistant qui montre, dans le style de la carte officielle **Energy distribution** :

- le **solaire** et le **réseau**, avec la part **bas carbone** du réseau (anneau vert, d'après un capteur de part fossile comme Electricity Maps) ;
- la **maison**, avec un anneau en trois couleurs : solaire, réseau bas carbone, réseau fossile ;
- l'**eau** : débit instantané et volume de la période ;
- les **3 plus gros consommateurs** parmi autant d'appareils que vous voulez, puis un cercle **« Autres »** = maison − ces 3 appareils.

Elle occupe 12 colonnes × 6 lignes d'une vue Sections (taille recommandée). Elle se redimensionne : de 9 à 12 colonnes en largeur, et de 6 à 12 lignes en hauteur, chaque ligne en plus affichant un appareil de plus avant « Autres ». Les colonnes de gauche et du milieu gardent leur place en haut de la carte.

Retours et suggestions bienvenus dans les [issues](https://github.com/qtnlebrun/hacs-energie-eau-card/issues).

![Aujourd'hui, avec solaire et voiture en charge](https://raw.githubusercontent.com/qtnlebrun/hacs-energie-eau-card/main/docs/apercu-jour.png)

| Semaine passée, thème sombre | Mobile |
| --- | --- |
| ![Semaine passée avec plusieurs couleurs Tempo](https://raw.githubusercontent.com/qtnlebrun/hacs-energie-eau-card/main/docs/apercu-semaine-sombre.png) | ![Vue étroite](https://raw.githubusercontent.com/qtnlebrun/hacs-energie-eau-card/main/docs/apercu-mobile.png) |

Les points animés vont d'autant plus vite que la puissance (ou le débit d'eau) est forte ; désactivables avec `animation: false`, masqués si le système demande de réduire les animations. Captures faites avec des données fictives.

## Appareils

Par défaut, la carte affiche les appareils du tableau Énergie (**Paramètres → Tableaux de bord → Énergie → Consommation individuelle des appareils**) et relit cette liste chaque heure : un appareil ajouté ou retiré là-bas apparaît ou disparaît sans toucher aux cartes. Le nom est celui du tableau Énergie, sinon celui de l'entité ; l'icône, celle choisie dans les réglages de l'entité (puissance, sinon énergie). Pour changer le nom, l'icône ou la couleur d'un appareil, ajoutez-le dans `devices` avec le même capteur (éditeur visuel : « Personnaliser un appareil »). Un appareil qui n'est pas encore affiché reste compté dans « Autres ».

Pour choisir soi-même les appareils, désactivez « Suivre les appareils du tableau Énergie » dans l'éditeur (`devices_source: list`) : la liste reprend alors les appareils suivis jusque-là, à modifier librement. Les cartes configurées avant la v1.3 gardent leur liste.

### Bulles ou camembert

Avec `devices_display: pie` (éditeur : « Affichage des appareils »), les appareils forment un camembert à droite de la maison, aux mêmes couleurs, avec une légende (nom et valeur). Comme dans le tableau Énergie, un flux va de la maison au centre, puis un rayon animé part vers chaque part. « Autres » garde toujours son segment. Sur une carte plus haute, le camembert grandit, la légende s'aère et les colonnes de gauche se centrent verticalement. Cliquer sur une part ou une ligne de la légende ouvre l'appareil ; le survol donne sa part en %.

![Camembert](docs/apercu-camembert.png)

## Couleurs des appareils

Chaque appareil prend la même couleur que dans les cartes Énergie de Home Assistant (graphique des appareils, Sankey) : celle de sa position dans la liste des appareils du tableau Énergie, retrouvé par son entité d'énergie (sinon de puissance). Le thème peut les changer avec `--graph-color-N` ou `--color-N`, comme pour ces cartes. Un appareil absent du tableau Énergie garde la couleur par défaut de la carte (`--energie-eau-device-color`), sauf s'il a un `color` (toute couleur CSS). « Autres » est en gris.

## Calculs

- Les cumuls viennent des statistiques longue durée (`recorder/statistics_during_period`, période horaire), depuis minuit dans le fuseau de Home Assistant, rafraîchies toutes les 5 minutes et à chaque nouvelle heure. L'heure en cours, pas encore compilée, est ajoutée à partir de l'état actuel des compteurs.
- Période : si la vue contient une carte « Sélecteur de dates Énergie » (`energy-date-selection`), la carte suit la période choisie (jour, semaine, mois…), sinon elle affiche aujourd'hui. Le titre indique la période (« Aujourd'hui », « Hier », « 1–7 déc. »). Quand la période ne contient pas l'instant présent, la carte n'affiche aucune valeur instantanée : les cercles montrent l'énergie (ou le volume d'eau) de la période, les flux restent colorés là où il y a eu consommation mais sans points animés, et les appareils sont classés par énergie, même avec `devices_sort: power`.
- Énergie bas carbone = Σ des heures de l'énergie réseau de l'heure × (1 − part fossile moyenne de l'heure / 100). Une heure sans part fossile est comptée avec la dernière valeur connue ; la carte le signale par un astérisque et une infobulle.
- Les entités d'énergie et de volume doivent donc avoir des statistiques (`state_class: total` ou `total_increasing`), comme pour le tableau Énergie.

## Installation

### HACS (dépôt personnalisé)

1. HACS → menu ⋮ → **Dépôts personnalisés** → URL de ce dépôt, catégorie **Dashboard**.
2. Installez **Carte Énergie & Eau**, puis rechargez le navigateur. Les versions de test (`-beta.1`…) sortent en pré-version : cochez « Afficher les versions bêta » dans HACS pour les recevoir.

### Manuelle

Copiez `energie-eau-card.js` (depuis la dernière release) dans `config/www/`, puis ajoutez la ressource `/local/energie-eau-card.js` (type module) dans **Paramètres → Tableaux de bord → Ressources**.

## Configuration

Ajoutée depuis le sélecteur de cartes, la carte se pré-remplit avec les préférences du tableau Énergie : index et puissance du réseau, solaire, eau, et le capteur de part fossile s'il en trouve un (unité %, « fossil » dans son nom). L'anneau Tempo est activé si des index de jours blancs ou rouges sont présents. Les appareils ne sont pas recopiés : la carte suit ceux du tableau Énergie (voir [Appareils](#appareils)). Tout se règle ensuite dans l'éditeur visuel, ou en YAML :

```yaml
type: custom:energie-eau-card
title: Énergie           # optionnel
grid:
  power: sensor.grid_power
  energy:                # une entité ou une liste (index sommés)
    - sensor.index_hc_bleu
    - entity: sensor.index_hp_bleu
      name: Jour bleu      # optionnel
      color: "#1f5fbf"     # optionnel
tariffs:                 # optionnel : anneau des tarifs autour du réseau
  preset: tempo          # ou none
solar:                   # optionnel
  power: sensor.solar_power
  energy: sensor.solar_energy
low_carbon:
  fossil_percentage: sensor.grid_fossil_fuel_percentage
water:
  flow: sensor.water_flow
  volume: sensor.water_volume
devices_source: energy   # appareils du tableau Énergie (défaut sans liste devices)
devices:                 # optionnel ici : personnalise un appareil suivi
  - energy: sensor.water_heater_energy
    icon: mdi:water-boiler
  - energy: sensor.heat_pump_energy
    name: Pompe à chaleur
    icon: mdi:heat-pump
```

| Clé | Requis | Rôle |
| --- | --- | --- |
| `grid.power` | oui | Puissance tirée du réseau |
| `grid.energy` | oui | Index d'énergie du réseau (une entité ou une liste, sommés) ; chaque index peut être un objet `entity`, `name`, `color` |
| `tariffs.preset` | non | Avec un bloc `tariffs`, un anneau découpe l'énergie réseau par index. `tempo` déduit noms et couleurs (HC/HP, Bleu/Blanc/Rouge) des noms d'entités ; `none` utilise le nom de l'entité et une palette |
| `solar.power`, `solar.energy` | non | Production solaire ; sans ce bloc, le cercle Solaire est masqué |
| `low_carbon.fossil_percentage` | oui | Part fossile du réseau en % |
| `low_carbon.co2_intensity` | non | Intensité carbone (gCO2eq/kWh) |
| `water.flow`, `water.volume` | oui | Débit et compteur de volume d'eau |
| `water.unit` | non | `L` ou `m3` (défaut : unité de l'entité) |
| `devices_source` | non | `energy` : les appareils du tableau Énergie, relus chaque heure (défaut quand il n'y a pas de liste `devices`). `list` : la liste `devices` seule (défaut quand elle est présente, comme avant la v1.3) |
| `devices` | selon `devices_source` | Appareils : `name`, `icon`, `power`, `energy`, `color` (optionnel). Avec `list`, ce sont les appareils affichés (au moins un). Avec `energy`, chaque entrée personnalise l'appareil du tableau Énergie qui a le même capteur d'énergie (sinon de puissance) |
| `devices_sort` | non | `energy` (défaut) ou `power`. Décide aussi de la valeur en gros dans tous les cercles : l'énergie de la période (puissance dessous) avec `energy`, la puissance instantanée (énergie dessous) avec `power`. Hors présent, l'énergie seule |
| `period` | non | `auto` (défaut : suit le sélecteur de dates Énergie de la vue, sinon aujourd'hui) ou `today` (toujours aujourd'hui) |
| `collection_key` | non | Pour suivre un sélecteur de dates précis : la même valeur que son `collection_key` (commence par `energy_`) |
| `devices_display` | non | `bubbles` (défaut) : un cercle par appareil. `pie` : un camembert des parts de chaque appareil (énergie de la période, ou puissance avec `devices_sort: power`), avec une légende dessous qui affiche autant d'appareils qu'elle peut en contenir, puis « Autres » |
| `home_tap_action` | non | Action au clic sur la maison, comme le `tap_action` des cartes de Home Assistant : `more-info` (défaut, puissance du réseau ; `entity` pour en choisir une autre), `none`, `navigate` avec `navigation_path`, `url` avec `url_path`, `perform-action`… |
| `animation` | non | `false` pour couper les points animés |
| `title` | non | Titre affiché en haut à gauche |

Cliquer sur un cercle ouvre la fenêtre d'informations de son entité. Pour la maison, l'action se règle avec `home_tap_action` (éditeur : « Clic sur la maison »), par exemple pour ouvrir une autre page :

```yaml
home_tap_action:
  action: navigate
  navigation_path: /lovelace/energie
```
 Le survol du cercle Réseau donne les kWh de chaque tarif.

## Développement

```bash
npm ci
npm run check        # typecheck + tests + build → dist/energie-eau-card.js
npm run watch        # rebuild à chaque modification
```

`dev/index.html` affiche la carte hors de Home Assistant avec des entités fictives (servez la racine du dépôt avec n'importe quel serveur statique). `node dev/screenshot.mjs` en fait des captures (Playwright requis, via `NODE_PATH`).

## Licence

MIT
