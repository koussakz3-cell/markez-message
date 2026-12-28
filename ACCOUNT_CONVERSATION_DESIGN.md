# Conception — comptes, conversations et accusés

Projet : MARKEZ MESSAGE  
Branche : `markez-message-work-2026-12-28`  
Statut : fondations SQL ajoutées au dépôt ; aucune migration distante ni donnée de compte réelle créée.

## Objectif

Définir les fondations nécessaires pour relier l'interface actuelle au serveur sans fabriquer de faux succès, sans exposer les conversations et sans casser les données déjà présentes.

## Principes non négociables

1. Chaque compte et chaque conversation possède un identifiant UUID généré côté serveur.
2. Un numéro de téléphone sert d'identifiant de connexion/annuaire après normalisation ; il ne remplace jamais l'autorisation par identifiant interne.
3. Un utilisateur ne peut lire, envoyer, modifier ou supprimer que les ressources auxquelles il a explicitement accès.
4. Les mots de passe ne sont jamais stockés en clair. Utiliser une fonction de hachage adaptée aux mots de passe (Argon2id recommandé) avec paramètres vérifiés et versionnés.
5. Les jetons d'actualisation sont aléatoires, stockés uniquement sous forme de hachage, renouvelés à chaque utilisation et révocables par appareil/session.
6. Aucun jeton ne doit être placé dans une URL, un journal ou une réponse d'erreur.
7. Les accusés sont écrits par le serveur après authentification et vérification de l'appartenance à la conversation.
8. Les migrations sont additives, versionnées, testées sur une base jetable et sauvegardées avant toute application distante.
9. Le statut « accepté par le serveur » n'est jamais présenté comme une livraison au destinataire.
10. Les limites de stockage et de durée vocale affichées dans l'application ne sont pas des quotas serveur tant que le serveur ne les applique pas.

## Modèle de données proposé

### accounts

- `id UUID PRIMARY KEY`
- `phone_e164 TEXT NOT NULL UNIQUE` : numéro normalisé, jamais utilisé comme clé étrangère publique.
- `password_hash TEXT NOT NULL`
- `status TEXT NOT NULL` : états contrôlés (par exemple actif, suspendu, fermeture en attente).
- `phone_verified_at TIMESTAMPTZ NULL` : nul tant qu'une vraie vérification n'a pas eu lieu.
- `created_at`, `updated_at` en `TIMESTAMPTZ`.

Ne pas prétendre qu'un numéro est vérifié sans intégration réelle d'un fournisseur de vérification. Ne pas mettre un mot de passe ou un code secret dans les journaux.

### profiles

- `id UUID PRIMARY KEY`
- `account_id UUID NOT NULL REFERENCES accounts(id)`
- `display_name TEXT NOT NULL`
- `avatar_key TEXT NULL` : référence de stockage privé, pas une URL publique permanente.
- `created_at`, `updated_at`.
- Une contrainte et/ou une transaction doit faire respecter le maximum produit de trois profils par compte. Une simple validation frontend ne suffit pas.

La sélection du profil ne doit pas donner de nouveaux droits : les permissions restent attachées au compte authentifié.

### conversations

- `id UUID PRIMARY KEY`
- `kind TEXT NOT NULL CHECK (kind IN ('direct', 'group'))`
- `created_by UUID NOT NULL REFERENCES accounts(id)`
- `created_at TIMESTAMPTZ NOT NULL`
- `updated_at TIMESTAMPTZ NOT NULL`

Une conversation directe doit être unique pour une paire de comptes, selon une règle déterministe côté serveur. Ne pas faire confiance à un identifiant de groupe créé uniquement dans le téléphone.

### conversation_members

La table existe dans le schéma et reste volontairement sans clé étrangère dans cette première étape, afin de ne pas bloquer une base existante contenant d'éventuelles lignes orphelines. Lors d'une migration ultérieure :
- relier `conversation_id` à `conversations(id)` ;
- relier `user_id` à `accounts(id)` ;
- conserver la clé primaire composée `(conversation_id, user_id)` ;
- ajouter les règles de rôle, d'ajout/retrait et d'historique nécessaires.

Avant d'ajouter les clés étrangères, vérifier et traiter les lignes orphelines sur une copie de la base. Ne pas supprimer automatiquement des lignes pour faire passer une migration.

### messages

Conserver les colonnes et la contrainte d'idempotence déjà présentes. Ajouter ensuite, dans une migration séparée et après vérification :
- une clé étrangère de `conversation_id` vers `conversations(id)` ;
- une clé étrangère de `sender_user_id` vers `accounts(id)` ;
- des index adaptés à la pagination chronologique et à la recherche des messages d'une conversation.

Le contenu du message ne doit pas être copié dans les journaux applicatifs. Le chiffrement de bout en bout ne peut pas être annoncé tant qu'un protocole approprié, la gestion des clés et les vérifications nécessaires ne sont pas implémentés.

### delivery_receipts

Table proposée, distincte du contenu :
- `message_id UUID NOT NULL REFERENCES messages(id)`
- `recipient_user_id UUID NOT NULL REFERENCES accounts(id)`
- `status TEXT NOT NULL CHECK (status IN ('delivered', 'read'))`
- `delivered_at TIMESTAMPTZ NULL`
- `read_at TIMESTAMPTZ NULL`
- contrainte unique `(message_id, recipient_user_id)`.

Un destinataire ne peut déposer un accusé que pour un message d'une conversation dont il est membre et qui lui a effectivement été destiné. Les transitions sont monotones : une lecture implique une livraison ; un accusé ancien ne doit pas faire régresser l'état. Pour les groupes, l'état global du message doit être calculé à partir des accusés individuels, pas inventé comme un unique « livré ».

## Contrat de statut visible dans l'interface

| Situation réelle | État serveur | Présentation |
|---|---|---|
| En attente locale / requête non confirmée | aucun | en attente |
| Serveur a accepté et enregistré | `accepted_by_server` | deux flèches rouges |
| Destinataire a confirmé la réception | `delivered` | livré selon le visuel produit validé |
| Destinataire a confirmé la lecture | `read` | lu selon le visuel produit validé |

Une réponse HTTP positive ne doit être traduite en « livré » que si elle contient une preuve serveur correspondant à l'état exact. Une erreur réseau ne permet pas de deviner si le serveur a accepté : réessayer avec le même `clientMessageId`.

## Authentification — séquence à implémenter

1. Normaliser et valider le numéro de téléphone.
2. Inscrire un compte avec un hachage de mot de passe ; gérer explicitement la vérification du numéro, sans la simuler.
3. À la connexion, vérifier le hachage et l'état du compte, puis émettre un jeton d'accès de courte durée.
4. Émettre un jeton de renouvellement aléatoire par session/appareil ; ne conserver que son hachage.
5. Renouveler par rotation atomique ; détecter la réutilisation d'un ancien jeton et révoquer la session concernée.
6. Prévoir déconnexion et révocation de session.
7. Limiter les tentatives par compte et par origine, sans révéler si un numéro existe.
8. Garder les secrets dans les variables d'environnement du fournisseur d'hébergement, jamais dans Git.

Le backend possède maintenant des routes d'inscription, de connexion, de renouvellement et de déconnexion. Elles utilisent des JWT RS256 signés par le serveur, des mots de passe hachés avec scrypt et des jetons de renouvellement aléatoires stockés sous forme de hachage. Elles nécessitent encore une paire de clés RSA et une base PostgreSQL configurées sur l'hébergement avant de pouvoir fonctionner en production.

## Contrat API à construire ensuite

- `POST /api/register` : validation et création de compte ; ne pas confirmer le téléphone si la vérification n'a pas réellement eu lieu.
- `POST /api/login` : authentification et émission de session.
- `POST /api/refresh` : rotation du jeton de renouvellement.
- `POST /api/logout` : révocation de session.
- `POST /api/conversations/direct` : créer ou retrouver une conversation directe après résolution serveur du destinataire.
- `POST /api/conversations/group` : créer un groupe et ses membres dans une transaction.
- `POST /api/messages` : accepter un message seulement si l'émetteur est membre.
- Routes d'accusés : vérifier le destinataire et l'appartenance avant toute mise à jour.
- Synchronisation : pagination bornée, autorisée par conversation, sans exposer les messages d'autres membres.

Les contrats exacts (champs, réponses, codes d'erreur, limites) doivent être spécifiés et testés avant d'activer les routes dans le frontend.

## Temps réel et confidentialité

Le frontend utilise actuellement EventSource avec un jeton dans la query string. Ne pas activer cette route telle quelle. Choisir une stratégie SSE adaptée (par exemple cookie sécurisé si l'architecture web le permet) ou une stratégie temps réel mobile avec authentification dans le canal prévu, puis vérifier l'autorisation de chaque conversation. Socket.IO ne doit pas diffuser de contenu privé tant que son middleware d'authentification et ses contrôles d'appartenance ne sont pas opérationnels.

## Ordre d'implémentation et critères de validation

1. Migration additive des tables comptes/profils/conversations/sessions, sur base de test uniquement.
2. Tests de contraintes, doublons, profils maximum, suppression/révocation et rollback.
3. Service d'authentification avec hachage de mot de passe et rotation des sessions.
4. Création sécurisée des conversations et membres.
5. Contrat d'envoi compatible avec l'interface, sans faux succès.
6. Accusés individuels authentifiés et transitions monotones.
7. Tests d'intégration avec PostgreSQL et deux comptes de test.
8. Seulement après réussite : adapter le frontend puis tester deux appareils.

## Hors périmètre de cette étape

Aucune migration distante, aucun compte réel, aucun SMS, aucun paiement, aucun média, aucun appel, aucun chiffrement de bout en bout et aucun déploiement ne sont créés ou déclarés ici. Les choix de fournisseur et les secrets d'hébergement seront demandés uniquement au moment où ils seront réellement nécessaires.


## Mise en œuvre SQL — première tranche

Le fichier `schema.sql` définit maintenant les tables `accounts`, `profiles`,
`conversations` et `refresh_sessions`, en plus des tables de messagerie déjà
présentes. Les mots de passe sont représentés uniquement par un champ de hachage ;
les jetons de renouvellement sont représentés par un champ de hachage unique,
jamais par le jeton brut.

Un déclencheur PostgreSQL verrouille la ligne du compte avant de compter les
profils et refuse une création qui dépasserait trois profils. Cette limite est
donc contrôlée par la base, pas seulement par l'interface.

Cette tranche est une fondation de schéma, pas encore une authentification
utilisable : aucune route d'inscription, de connexion, de renouvellement ou de
déconnexion n'a été créée. Aucun algorithme de hachage de mot de passe, aucune
émission de jeton et aucune migration sur une base distante ne sont déclarés.
