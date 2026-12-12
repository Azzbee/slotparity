# Le bon créneau dans le mauvais atelier

[English](network.md) · [Télécharger le contrôle multisite (ZIP)](https://github.com/Azzbee/slotparity/raw/refs/heads/main/public/pack/SlotParity-Network.zip)

Dans cet exemple fictif, les trois clients ont obtenu l’horaire demandé. La première visite a été inscrite dans le mauvais atelier. Deux autres véhicules mobilisent le même poste de 10 h 15 à 10 h 30.

![Le rendez-vous de 9 h est au site 2 au lieu du site 1. Sur le site 1, les interventions de 10 h et de 10 h 15 occupent le même poste pendant 15 minutes.](examples/branches-fr.svg)

## Vérifier la correction

Décompressez l’archive, ouvrez **SlotParity-Network.html** et choisissez **FR**. Cliquez sur **Vérifier l’exemple corrigé**. Le rendez-vous de 9 h revient au site 1 et celui de 10 h 15 passe au poste 2. Les trois horaires restent inchangés. Le contrôle s’exécute localement sans compte ni connexion à votre agenda.

[Premier export](integrations/network.json) · [Export corrigé](integrations/network-corrected.json) · [Huit autres tests sans téléchargement](examples/fr.md)

## Tester un parcours de réservation

1. Choisissez un parcours où chaque appel aboutit à un seul rendez-vous confirmé. Relevez le site et l’horaire annoncés indépendamment de l’agenda. Pour une simple demande sans confirmation, utilisez le [contrôle classique](README.fr.md).
2. Après le délai de synchronisation prévu, constituez un fichier JSON à partir de la structure fournie. Prenez un seul état par événement et incluez les annulations, les options et tous les rendez-vous qui se partagent les mêmes postes.
3. Utilisez des codes opaques, sans noms, coordonnées, notes, enregistrements ni données personnelles. Le résultat renvoie au rang des lignes dans chaque liste, en commençant par 1. Gardez les fichiers et la correspondance des codes chez vous.
4. Si un écart apparaît, examinez les modifications manuelles, les transferts entre sites et la capacité effective. Rejouez le test sur un nouvel export en conservant les mêmes engagements de départ.

| Liste | Champs requis |
| --- | --- |
| `calls` | `callId` unique, `site` promis, `promisedAt` pour l’horaire convenu |
| `events` | `callId`, `eventId` unique, `site` effectif, `resource` pour le poste, `status`, `startsAt`, `endsAt` |

Les identifiants sont sensibles à la casse. Commencez par une lettre latine sans accent, suivie de lettres, de chiffres, de tirets ou de traits de soulignement, dans la limite de 48 caractères. Précisez le décalage UTC pour chaque horaire, par exemple `2027-01-05T10:00:00+01:00`. Le fichier UTF-8 peut contenir de 1 à 25 000 appels et jusqu’à 25 000 événements, pour un maximum de 10 Mio.

Seules les visites confirmées (`confirmed`) entrent dans le calcul des chevauchements. Une visite annulée (`cancelled`) libère sa place. Une option (`tentative`) nécessite une vérification. Les rendez-vous consécutifs qui se touchent sont autorisés. Un groupe peut réunir plusieurs visites qui se chevauchent de proche en proche.

Un poste doit correspondre à une ressource exclusive sur un site. Si l’agenda regroupe plusieurs places sous un seul code, les chevauchements peuvent être légitimes. Un export incomplet peut masquer un conflit. Un écart ne prouve ni incident client ni manque à gagner.

## Faire vérifier un parcours

[Demander un périmètre à Adam Zeraiki EI](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20-%20atelier%20multisite) en indiquant uniquement l’outil de planning, le volume approximatif et l’existence éventuelle d’un identifiant d’appel commun. N’envoyez aucun fichier client.

L’audit d’un parcours comprend la correspondance des champs, l’analyse des écarts, une série de tests et une nouvelle vérification. Tarif indicatif de **2 500 € HT**. [Voir les autres formats et les modalités](README.fr.md). Périmètre, calendrier et prix à valider par écrit avant facturation par virement.
