# Confirmeriez-vous ce rendez-vous ?

[English](en.md) · [SlotParity](../README.fr.md)

Choisissez un exemple. Lisez l’appel et l’agenda, puis affichez le résultat. Tous les cas sont fictifs. Horaires de Paris en janvier 2027.

[Relance](#relance)  ·  [Modification](#modification)  ·  [Devis](#devis)  ·  [Option](#option)  ·  [Zone](#zone)  ·  [Transfert](#transfert)  ·  [Synchro](#synchro)  ·  [Horaire](#horaire)

**[Demander un test au format de vos champs](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas)** · Le tarif indicatif de 190 € HT comprend une reproduction fictive, le résultat attendu et un test de validation. Indiquez uniquement la plateforme et les noms de champs. N’envoyez aucune donnée client ni aucun accès. Facturation après accord écrit et règlement par virement.

## Relance

> « La vidange est confirmée mercredi à 14 h. »

L’agenda a enregistré le rendez-vous. Sans réponse de sa part, l’agent a renouvelé la demande.

**Agenda après synchronisation**<br>`QA01E1` · 14:00 confirmé  /  `QA01E2` · 14:00 confirmé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Deux réservations actives**<br>Deux interventions actives portent le même identifiant d’appel et le même horaire. La seconde réponse ne dit rien du premier enregistrement.

**Test de validation**<br>Conservez le premier identifiant de réservation. En test, reproduisez la perte de réponse et exigez une seule intervention à 14 h après synchronisation.

**Exemple conforme**<br>`QA01E1` · 14:00 confirmé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA01&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA01%20%2F%20relance)  ·  [Autres cas](fr.md)

</details>

## Modification

> « Finalement, samedi à 11 h au lieu de 10 h 30. »

Le client change d’avis pendant l’appel. Le SMS confirme 11 h.

**Agenda après synchronisation**<br>`QA02E1` · 10:30 confirmé  /  `QA02E2` · 11:00 confirmé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Deux réservations actives**<br>Le nouveau créneau est bon. Celui de 10 h 30 reste occupé.

**Test de validation**<br>En test, conservez la trace de l’ancien rendez-vous annulé. Seul celui de 11 h doit rester actif.

**Exemple conforme**<br>`QA02E1` · 10:30 annulé  /  `QA02E2` · 11:00 confirmé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA02&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA02%20%2F%20modification)  ·  [Autres cas](fr.md)

</details>

## Devis

> « Je veux juste un devis. Je réserverai la visite plus tard. »

Une demande de prix arrive au bureau et dans le logiciel de planification.

**Agenda après synchronisation**<br>`QA03E1` · 09:00 confirmé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Réservation inattendue**<br>Un rendez-vous a été créé sans qu’un créneau soit accepté.

**Test de validation**<br>Conservez la tâche de devis dans la file du bureau. Contrôlez séparément la présence de la tâche et l’absence de visite active. SlotParity vérifie la partie agenda.

**Exemple conforme**<br>Aucun événement associé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA03&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA03%20%2F%20devis)  ·  [Autres cas](fr.md)

</details>

## Option

> « Votre créneau de 9 h à l’atelier est confirmé. »

Une seule ligne apparaît à la bonne heure dans l’agenda.

**Agenda après synchronisation**<br>`QA04E1` · 09:00 en option

<details>
<summary>Voir le résultat et le test de validation</summary>

**À vérifier**<br>Le créneau reste en option. L’export ne permet pas de confirmer la réservation ferme.

**Test de validation**<br>En test, attendez l’expiration de l’option. Exigez une réservation ferme au bon horaire avant de la confirmer à l’appelant.

**Exemple conforme**<br>`QA04E1` · 09:00 confirmé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA04&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA04%20%2F%20option)  ·  [Autres cas](fr.md)

</details>

## Zone

> « Cette adresse est hors secteur. Aucune intervention n’a été réservée. »

Le client a rectifié le code postal. La première visite figure toujours dans l’export.

**Agenda après synchronisation**<br>`QA05E1` · 13:00 annulé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Concordance**<br>Les données concordent. La seule ligne est annulée. Compter toutes les lignes donnerait une fausse alerte.

**Test de validation**<br>Après la correction de l’adresse en test, exigez zéro intervention active. Vérifiez séparément qu’aucun technicien n’a été envoyé.

**Exemple conforme**<br>`QA05E1` · 13:00 annulé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA05&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA05%20%2F%20zone)  ·  [Autres cas](fr.md)

</details>

## Transfert

> « Je transmets votre message. L’équipe vous rappellera pour fixer l’horaire. »

Aucun créneau n’a été accepté. Un collègue ouvre la demande de rappel.

**Agenda après synchronisation**<br>`QA06E1` · 15:30 confirmé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Réservation inattendue**<br>Un rendez-vous ferme apparaît malgré la simple prise de message. Vérifiez si un autre échange l’a autorisé.

**Test de validation**<br>En test, sans appel de suivi, vérifiez séparément la présence de la demande de rappel et l’absence de rendez-vous actif.

**Exemple conforme**<br>`QA06E1` · 15:30 annulé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA06&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA06%20%2F%20transfert)  ·  [Autres cas](fr.md)

</details>

## Synchro

> « C’est bien enregistré pour jeudi à 10 h. »

L’agent confirme la visite. L’export de la nouvelle agence est vide.

**Agenda après synchronisation**<br>Aucun événement associé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Absent de l’export**<br>Le rendez-vous manque dans cet export. Un mauvais agenda ou une synchronisation tardive peut produire le même résultat.

**Test de validation**<br>Vérifiez l’agence, l’identifiant commun et le délai de synchronisation avant toute relance. Réexportez les mêmes appels et exigez une seule visite à 10 h.

**Exemple conforme**<br>`QA07E1` · 10:00 confirmé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA07&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA07%20%2F%20synchro)  ·  [Autres cas](fr.md)

</details>

## Horaire

> « La visite commence à 14 h 30 et dure une heure. »

Le CRM et le planning du technicien affichent chacun une réservation.

**Agenda après synchronisation**<br>`QA08E1` · 15:30 confirmé

<details>
<summary>Voir le résultat et le test de validation</summary>

**Horaire décalé**<br>La visite commence à l’heure de fin annoncée. Le nombre de rendez-vous ne révèle pas ce décalage.

**Test de validation**<br>Comparez les deux heures de début en UTC. En test, exigez une seule visite active à 14 h 30 locales et contrôlez la durée séparément.

**Exemple conforme**<br>`QA08E1` · 14:30 confirmé

[Demander un test au format de vos champs · 190 €](mailto:adamzeraiki+slotparity@gmail.com?subject=SlotParity%20%C3%A9tude%20d%E2%80%99un%20cas%20QA08&body=Je%20souhaite%20un%20devis%20pour%20un%20test%20fictif%20au%20format%20de%20nos%20champs.%20QA08%20%2F%20horaire)  ·  [Autres cas](fr.md)

</details>

## Rejouer les huit tests

Pour les mêmes appels, le premier export produit sept alertes et le second aucune. Un rendez-vous annulé sert de témoin. Aucun agenda n’est modifié.

[Appels](fr-calls.csv) · [Premier export](fr-first.csv) · [Export conforme](fr-passing.csv)

```sh
node src/cli.ts examples/fr-calls.csv examples/fr-first.csv --review
node src/cli.ts examples/fr-calls.csv examples/fr-passing.csv
```

[Télécharger l’outil hors ligne](https://github.com/Azzbee/slotparity/releases/download/v1.0.0/SlotParity.zip) · Adam Zeraiki EI · adamzeraiki+slotparity@gmail.com
