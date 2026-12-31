# Procédure de migration PostgreSQL — MARKEZ MESSAGE

Statut : procédure préparatoire. Aucune commande de migration n'est exécutée par ce document. À ce stade, aucune migration versionnée n'a été appliquée à une base distante.

## Règle absolue

Ne jamais exécuter une migration sur une base de production depuis une session de test, un terminal partagé ou une conversation. Les essais commencent sur une base jetable et sans données personnelles. Ne jamais inclure les mots de passe, chaînes de connexion ou sauvegardes dans GitHub.

## Phase 0 — identifier l'environnement

Avant toute opération, noter dans le journal de déploiement :
- nom logique de l'environnement : local, test, préproduction ou production ;
- version PostgreSQL ;
- version du dépôt et commit exact ;
- présence des extensions requises ;
- taille approximative des tables concernées ;
- responsable autorisé à valider la migration.

Si l'environnement ou la base ne sont pas identifiables avec certitude : ARRÊT.

## Phase 1 — précontrôles en lecture seule

Sur une copie ou une base de test :
1. Vérifier la connexion et la version PostgreSQL.
2. Lister les tables, colonnes, contraintes et index existants.
3. Vérifier que les noms de tables/colonnes ne sont pas déjà utilisés avec une structure différente.
4. Vérifier les lignes orphelines avant toute future clé étrangère.
5. Vérifier les doublons de numéros normalisés avant d'ajouter une contrainte unique.
6. Vérifier que les messages existants conservent leur identifiant et leur statut.
7. Exporter le résultat des contrôles sans contenu de message ni données personnelles.

Aucune correction automatique ou suppression de doublons n'est autorisée pendant cette phase.

## Phase 2 — sauvegarde et restauration testée

Avant une migration qui touche une base persistante :
- créer une sauvegarde cohérente avec l'outil PostgreSQL adapté ;
- stocker la sauvegarde dans un emplacement privé et protégé ;
- vérifier son intégrité ;
- restaurer cette sauvegarde dans une base isolée ;
- vérifier le nombre de tables, les contraintes et les volumes attendus.

Une sauvegarde non restaurée avec succès n'est pas considérée comme une protection suffisante.

## Phase 3 — migration additive sur base jetable

Les futures migrations devront :
- être des fichiers SQL versionnés dans un répertoire dédié ;
- commencer par une transaction lorsque PostgreSQL et l'opération le permettent ;
- créer les nouvelles tables et index sans supprimer les tables existantes ;
- ajouter les contraintes après vérification des données ;
- être idempotentes lorsque cela est pertinent, sans masquer une structure incompatible ;
- utiliser une table de suivi des migrations avec version et empreinte ;
- ne jamais contenir de données personnelles, secrets ou identifiants réels.

Les changements qui nécessitent une opération non transactionnelle (par exemple certains index concurrents) doivent être isolés dans une migration clairement documentée.

## Phase 4 — tests obligatoires

Sur une base PostgreSQL de test, exécuter au minimum :
- création d'un compte et refus d'un numéro normalisé dupliqué ;
- hachage de mot de passe et authentification incorrecte ;
- rotation et révocation des sessions ;
- limite de trois profils par compte, y compris deux créations concurrentes ;
- création d'une conversation directe et prévention des doublons ;
- refus d'envoi par un non-membre ;
- acceptation d'un message par un membre ;
- répétition du même `clientMessageId` avec même contenu : résultat idempotent ;
- réutilisation de ce même identifiant avec un contenu différent : conflit ;
- accusé de livraison par le destinataire autorisé uniquement ;
- lecture qui ne fait pas régresser l'état de livraison ;
- isolation entre deux conversations ;
- restauration de sauvegarde et redémarrage du serveur.

Les tests doivent utiliser au moins deux comptes fictifs et des identifiants générés pour le test. Aucun numéro réel n'est requis.

## Phase 5 — validation avant préproduction

La migration est bloquée si :
- un test échoue ;
- un compte peut lire ou modifier la conversation d'un autre ;
- une réponse API prétend une livraison sans accusé destinataire ;
- un secret apparaît dans les journaux ;
- le temps de verrouillage ou la durée estimée est inconnue ;
- la sauvegarde ne peut pas être restaurée.

La préproduction doit utiliser des identifiants et données fictifs et reproduire la configuration de production sans secrets partagés.

## Phase 6 — production (validation humaine requise)

La production n'est pas une étape automatique. Elle exige :
1. une sauvegarde récente et restaurable ;
2. le commit et l'empreinte exacte des migrations validés ;
3. une fenêtre de maintenance et un plan de surveillance ;
4. une approbation explicite du responsable du service ;
5. un plan de retour arrière adapté à chaque migration.

Ne pas demander ni transmettre de mot de passe, clé privée ou URL de base de données dans une conversation. Les secrets doivent être saisis directement dans le gestionnaire de secrets de l'hébergeur.

## Retour arrière

- Une migration additive qui crée une table vide peut parfois être annulée par une migration inverse dédiée.
- Ne pas supprimer une table ou une colonne qui contient des données pour « revenir en arrière ».
- Si une migration a écrit des données, préférer une correction vers l'avant ou une restauration contrôlée plutôt qu'une suppression improvisée.
- Documenter l'état avant et après l'opération.
- Ne jamais annoncer un retour arrière avant d'avoir vérifié l'application et les données.

## État actuel de MARKEZ MESSAGE

À la date de ce document :
- `schema.sql` contient `messages`, `conversation_members`, `message_receipts` et `message_reactions` ;
- la migration 001 crée les fondations `accounts`, `profiles`, `conversations` et `refresh_sessions` ; la migration 002 ajoute `message_receipts`, la migration 003 ajoute `messages.deleted_at` pour la suppression logique et la migration 004 ajoute `message_reactions` et la migration 005 ajoute le stockage des pièces jointes aux messages ;
- les migrations versionnées 001 à 019 sont exécutées dans la base PostgreSQL jetable de CI ; cela ne prouve pas qu'une base distante a été migrée ;
- la CI vérifie le schéma et les migrations sur PostgreSQL jetable, y compris le plafond de trois profils, le profil actif, l'association profil/conversation/message, le masquage par profil et les statuts associés aux profils ; les tests d'intégration complets et l'isolation des fonctions sociales restent à terminer ;
- aucun déploiement ni test entre deux téléphones n'est déclaré.

Les migrations 014 à 017 ajoutent le profil actif, l'association des conversations/messages au profil, les salles temps réel par profil, la découverte de contacts par profil, le masquage indépendant et les statuts associés aux profils. Un compte ne peut être membre d'une conversation qu'avec un seul de ses profils ; les profils ayant des messages ou des appartenances sont protégés contre la suppression. Les préférences de compte, blocages, statuts, publications et communautés restent partagés. Des tests d'intégration multi-comptes et multi-profils ainsi que des essais sur deux appareils restent obligatoires avant toute préproduction.


## Migration 004 — réactions aux messages

Le fichier `migrations/004_message_reactions.sql` ajoute une table de réactions par message et par utilisateur. La migration est additive et réexécutable. Elle doit être appliquée après les migrations 001 à 003, sur une base sauvegardée et d'abord testée sur une base jetable. Aucune migration distante n'est exécutée par ce dépôt.


## Migration 005 — pièces jointes persistantes

La migration 005 ajoute les colonnes de pièces jointes à la table messages sans supprimer ni réécrire les messages existants. Le contenu binaire est conservé dans PostgreSQL avec une limite de 3 Mo par fichier et un quota serveur de 250 Mo par compte gratuit. La récupération d’un fichier exige une session valide et l’appartenance à la conversation. La suppression logique d’un message efface aussi ses octets de pièce jointe afin de libérer le quota. La migration est testée deux fois sur la base jetable de CI. Aucune migration distante n’est exécutée par ce dépôt.
