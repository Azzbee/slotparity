# Quatre rendez-vous annoncés, quatre dans l’agenda, trois écarts

[English](audit.md) · [SlotParity](README.fr.md) · [Périmètre sur une page](reports/scope-fr.pdf)

**Décision en préproduction — suspendre la mise en service de cette version.** Sur cinq appels, l’agent vocal confirme quatre rendez-vous. Le total dans Google Agenda semble juste car un doublon masque une réservation absente. Un troisième rendez-vous commence une heure trop tard. Toutes les données sont fictives.

## Résultat du second contrôle

Horaires du 5 janvier 2027 en UTC. Un appel peut donner lieu à un seul rendez-vous au maximum.

| Appel | Créneau annoncé | Premier relevé | Constat | Relevé corrigé |
| --- | --- | --- | --- | --- |
| a001 | 14:00 | 14:00 | Conforme | 14:00 |
| a002 | 15:00 | — | Absent | 15:00 |
| a003 | 16:00 | 16:00 + 16:00 | Doublon | 16:00 |
| a004 | 17:00 | 18:00 | Décalé | 17:00 |
| a005 | — | — | Conforme | — |

**Second contrôle — cinq résultats conformes.** Le relevé corrigé satisfait ces cinq tests. Aucun agenda réel n’a été modifié. Ce résultat ne permet pas de mesurer la fiabilité d’un agent en production.

## Tests à exécuter en préproduction

1. **Relier les champs.** Après le délai de synchronisation prévu, comparer l’engagement relevé indépendamment à l’agenda. Rapprocher l’identifiant d’appel Vapi ou le champ Retell `call_id` de `extendedProperties.private.call_id`. Comparer les instants indiqués par `slotparity_promised_at` et `start.dateTime`. Pour a001, 9 h à UTC−05:00 correspond à 14 h UTC. [Détail des champs et limites, en anglais](adapters.md).
2. **Vérifier a002 avant de réserver à nouveau.** Retarder l’écriture jusqu’au premier relevé. Contrôler l’accusé de réception, l’agenda cible et le relevé final. Après synchronisation, exiger un seul rendez-vous confirmé à 15 h. Le premier relevé seul ne permet pas de distinguer un retard d’un échec.
3. **Simuler la perte de réponse pour a003.** Dans un agenda simulé, enregistrer le premier événement, supprimer l’accusé de réception et rejouer la même demande. Le relevé initial contient deux événements distincts, `e0002` et `e0003`. Après la relance, exiger un seul rendez-vous actif à 16 h. [Google Agenda accepte un identifiant d’événement fourni par l’application](https://developers.google.com/workspace/calendar/api/guides/create-events?hl=fr) pour limiter les doublons. Conserver le même identifiant valide lors des nouvelles tentatives pour une même réservation. L’identifiant d’appel sert au rapprochement.
4. **Tester les fuseaux horaires pour a004.** Répéter le test avec 17 h UTC puis son équivalent, 18 h à Paris ce jour-là. Exiger le même instant dans les deux cas. Vérifier les modifications ultérieures avant d’attribuer l’écart à l’agent.
5. **Garder a005 comme témoin.** Un appel sans réservation ne doit laisser aucun rendez-vous actif.

## Reproduire les deux contrôles

Depuis le dossier du [code source](https://github.com/Azzbee/slotparity/archive/refs/heads/main.zip), avec Node.js 24.5 ou version ultérieure, lancer séparément les deux commandes. Remplacer `vapi.json` par `retell.json` pour tester le second format.

```sh
node src/cli.ts integrations/vapi.json integrations/google.json --review
node src/cli.ts integrations/vapi.json integrations/google-reconciled.json
```

La première commande signale trois écarts et renvoie le code 1. La seconde valide les cinq cas et renvoie le code 0. [Contrôler aussi les erreurs de site et les conflits de postes d’atelier](network.fr.md).

## Demander un audit indépendant

Le tarif indicatif de **2 500 € HT** couvre un parcours, la correspondance des champs, l’analyse des écarts, une liste de tests en préproduction et un nouveau contrôle. Pour un seul cas, le tarif indicatif de **190 € HT** couvre une reproduction fictive au format de vos champs, le résultat attendu et un test reproductible.

[Demander un devis](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20exemple%20audit) à `adamzeraiki+slotparity@gmail.com`. Indiquez uniquement la plateforme d’agenda, le volume mensuel approximatif d’appels et si les deux systèmes partagent un identifiant d’appel opaque. Gardez vos données et vos accès chez vous. Aucune pièce jointe. Le périmètre, le calendrier et le tarif doivent être validés par écrit avant facturation et règlement par virement.

Adam Zeraiki EI · SlotParity
