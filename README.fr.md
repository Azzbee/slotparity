# SlotParity

**Votre agent vocal a confirmé un rendez-vous mardi à 10 h. Que dit l’agenda ?**

SlotParity compare les créneaux annoncés au téléphone aux rendez-vous enregistrés après synchronisation. Il repère notamment les réservations absentes, les doublons et les décalages horaires. La comparaison s’exécute sur votre ordinateur, sans compte, clé d’API, enregistrement audio ni connexion réseau.

**[Voir un exemple d’audit](audit.fr.md)** · [Essayer huit contrôles sans téléchargement](examples/fr.md) · [English examples](examples/en.md)

Dans cet exemple fictif, l’agent confirme quatre rendez-vous et l’agenda en affiche quatre. Pourtant, il manque une réservation, une autre apparaît en double et une troisième commence une heure trop tard.

**Vous déployez un agent vocal ?** L’audit indépendant d’un parcours comprend la correspondance des champs, l’analyse des écarts, une liste de tests en préproduction et un nouveau contrôle après correction. Tarif indicatif de **2 500 € HT**. [Demander un devis](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20audit%20de%20r%C3%A9servation&body=Plateforme%20d%27agenda%20%3A%20%0D%0AVolume%20mensuel%20approximatif%20d%27appels%20%3A%20%0D%0AIdentifiant%20opaque%20commun%20%28oui%2Fnon%2Finconnu%29%20%3A%20) ou écrire à `adamzeraiki+slotparity@gmail.com`. Indiquez uniquement la plateforme d’agenda, le volume mensuel approximatif d’appels et si les deux systèmes partagent un identifiant d’appel opaque. Aucune donnée client ni pièce jointe. Le périmètre, le calendrier et le tarif doivent être validés par écrit avant facturation et règlement par virement.

### Lancer le contrôle gratuit en local

**[Télécharger l’outil hors ligne (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity.zip)** · **[Exemple de rapport (PDF)](reports/sample-fr.pdf)**

Décompressez `SlotParity.zip` et ouvrez `SlotParity.html` dans un navigateur récent. Le dossier contient des exemples, cinq PDF et un guide de démarrage en français et en anglais. Dans l’interface en anglais, sélectionnez **Try a sample**, puis **Recheck with corrected sample**. Les trois écarts disparaissent une fois les données corrigées. Pour tester tous les scénarios, choisissez **Run all 40**. Aucune installation requise.

[Télécharger les 40 scénarios de test (.zip)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/slotparity-40.zip) · [Télécharger le code (.zip)](https://github.com/Azzbee/slotparity/archive/refs/heads/main.zip) · [English](README.md)

### Plusieurs ateliers ou plusieurs postes ?

[Voir comment trois horaires corrects masquent deux écarts](network.fr.md) · [Télécharger le contrôle multisite (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity-Network.zip)

Ce second outil bilingue repère une erreur d’atelier ou deux véhicules affectés au même poste en même temps. Le fichier JSON contient les codes des sites et des postes ainsi que les horaires de fin. Les deux exemples fonctionnent hors ligne.

## Rejouer les 40 scénarios fictifs

Depuis le dossier du code, lancez `node check/replay.mjs` avec Node.js 24.5 ou une version ultérieure. Le script compare le résultat attendu à celui du moteur pour chaque cas, puis pour l’ensemble. Le jeu de test contient 10 cas conformes et 30 écarts volontaires. Il sert à vérifier le moteur. Il ne mesure pas les performances d’un agent en production. [Détail des contrôles](pack.md).

## Tester cinq appels fictifs dans un terminal

Décompressez l’archive du code. Avec Node.js 24.5 ou une version ultérieure, ouvrez un terminal à la racine du dossier extrait. Exécutez les deux commandes séparément. Aucune autre installation n’est nécessaire pour lancer la comparaison.

```sh
node src/cli.ts integrations/vapi.json integrations/google.json --review
node src/cli.ts integrations/vapi.json integrations/google-reconciled.json
```

La première commande renvoie volontairement le code de sortie `1`. Elle produit une liste de trois écarts à vérifier.

| Appel | Événements dans l’agenda | Constat | Première vérification |
| --- | --- | --- | --- |
| 2 | Aucun | Rendez-vous absent | La synchronisation est-elle terminée ? Le système a-t-il confirmé la création ? |
| 3 | 2 et 3 | Doublon | Une seconde tentative a-t-elle créé un autre rendez-vous ? |
| 4 | 4 | Horaire différent | Le fuseau est-il correct ? Le client a-t-il déplacé son rendez-vous après l’appel ? |

La seconde commande utilise les mêmes appels et un autre export de l’agenda. Les cinq résultats concordent, y compris celui de l’appel qui n’a donné lieu à aucune réservation. Le code de sortie est `0`. SlotParity ne modifie aucun rendez-vous.

## Comparer vos propres fichiers CSV

Choisissez un parcours où chaque appel peut aboutir à **un seul nouveau rendez-vous au maximum**. Pour chaque appel, relevez ce qui a été confirmé à l’appelant indépendamment du résultat technique de la réservation. Attendez la fin de la synchronisation et incluez les rendez-vous futurs issus des appels sélectionnés.

Utilisez le même identifiant pseudonymisé dans les deux exports. Retirez les noms, coordonnées, transcriptions, notes et identifiants de connexion. Enregistrez les fichiers en UTF-8 avec **la virgule comme séparateur**, même si votre tableur propose le point-virgule par défaut. Conservez les en-têtes et leur ordre.

### Appels · `calls.csv`

```csv
call_id,outcome,promised_at
c_001,booked,2026-12-15T10:00:00+01:00
c_002,booked,2026-12-15T13:00:00Z
c_003,not_booked,
c_004,unknown,
```

Utilisez `booked` avec l’heure de début convenue pour une réservation ferme, `not_booked` si aucun rendez-vous n’a été convenu et `unknown` si l’issue reste incertaine. Un créneau simplement proposé ne suffit pas pour renseigner `booked`.

### Agenda · `calendar.csv`

```csv
call_id,event_id,status,starts_at
c_001,e_01,confirmed,2026-12-15T09:00:00Z
c_003,e_02,cancelled,2026-12-16T13:00:00Z
```

Conservez une ligne par événement avec son identifiant unique, son dernier état (`confirmed`, `cancelled` ou `tentative`) et son heure de début. Précisez le décalage UTC en vigueur à la date du rendez-vous, y compris en cas de changement d’heure.

### Lire le résultat

```sh
node src/cli.ts calls.csv calendar.csv
node src/cli.ts calls.csv calendar.csv --review
```

La première commande donne un bilan JSON. Dans cet exemple, deux résultats concordent. Pour `c_001`, 10 h à Paris en décembre et 9 h UTC désignent le même instant. Pour `c_003`, aucun rendez-vous actif ne subsiste. Il reste une réservation absente (`c_002`) et une issue incertaine (`c_004`).

L’option `--review` produit un CSV limité aux écarts. Les numéros indiquent la position des enregistrements à partir de 1, hors en-têtes. Conservez les fichiers d’origine dans le même ordre pour retrouver chaque ligne. Le code de sortie `0` indique que tous les résultats concordent, `1` signale des points à vérifier et `2` indique une commande ou une entrée invalide.

Un écart peut provenir d’un export incomplet, d’une synchronisation tardive ou d’une annulation après l’appel. Vérifiez la source avant toute intervention. L’outil ne peut ni écouter l’appel, ni établir la cause d’un écart, ni chiffrer une perte de chiffre d’affaires.

## Préparer une mise en production

- **Formats et limites.** Le [guide CSV](engine.md) détaille les règles de comparaison. Chaque fichier CSV accepte jusqu’à 25 000 lignes de données et 5 Mio.
- **Vapi, Retell et Google Agenda.** Le [guide des exports JSON](adapters.md) précise les champs personnalisés à configurer, notamment `slotparity_outcome` et `slotparity_promised_at`. La commande lit les fichiers locaux sans accéder à vos comptes.
- **Tests en environnement isolé.** Le [kit de 40 scénarios](pack.md) contient les entrées, les résultats attendus et une feuille de suivi. Le lot complet regroupe 37 appels et 42 événements pour 40 résultats, dont trois identifiants d’agenda sans appel associé. Ces cas synthétiques ne permettent pas d’estimer un taux d’erreur en production.

## Suivi mensuel

[Voir le rapport mensuel en anglais (PDF)](reports/monthly.pdf) · [Configurer le suivi](monthly.md)

Exécutez `node src/monthly.ts integrations/monthly-demo.json > monthly-demo.html` pour reproduire le rapport fictif. Le bilan distingue chaque nouvelle période des contrôles répétés sur les mêmes appels. Il compare le volume des exports aux totaux que vous déclarez. Un second contrôle des mêmes cinq appels laisse le total à cinq.

## Faire vérifier un parcours de réservation

[Consulter le périmètre et les livrables (PDF)](reports/scope-fr.pdf) · [English scope (PDF)](reports/scope-en.pdf)

Pour demander un devis professionnel, [écrivez à Adam Zeraiki](mailto:adamzeraiki+slotparity@gmail.com?subject=Audit%20SlotParity). Indiquez uniquement l’agenda utilisé, le volume approximatif d’appels et la présence éventuelle d’un identifiant commun aux deux exports. Gardez les données clients dans votre environnement.

| Prestation | Tarif indicatif | Contenu |
| --- | ---: | --- |
| [Étude d’un cas](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20etude%20de%20cas) | **190 € HT** | Reproduction d’un cas avec des données fictives au format de vos champs, résultat attendu et un test de validation à exécuter dans votre environnement de test. |
| Audit ponctuel | **2 500 € HT** | Un parcours de réservation, correspondance des champs, examen des écarts, liste de tests adaptée et un nouveau contrôle après correction. |
| Suivi mensuel facultatif | **2 000 € HT par mois** | Jusqu’à quatre cycles de vérification du même parcours et un rapport mensuel sur les évolutions constatées. |

Les parties conviennent par écrit du périmètre, du calendrier et du tarif avant facturation. Le règlement s’effectue par virement bancaire. L’audit ponctuel n’entraîne aucun abonnement automatique.

## Développement

Avec Node.js 24.5 ou une version ultérieure et Bun, exécutez `bun install --frozen-lockfile`, puis `bun run verify` pour les contrôles de types et de style, les tests, la compilation et les interactions avec l’interface. N’incluez aucune donnée client dans les tickets, les contributions ou l’historique Git. Consultez les [conditions d’utilisation](LICENSE).
