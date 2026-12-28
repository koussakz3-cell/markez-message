# Audit technique — MARKEZ MESSAGE

Date : 2026-12-28  
Branche d'audit : `markez-message-work-2026-12-28`

## État confirmé du dépôt

Le dépôt contient un backend partiel en cours de développement ; il n'est pas encore un service de messagerie complet ni prêt pour la production.

### Routes backend actuellement montées

- `GET /api/health` — état du service et disponibilité PostgreSQL.
- `POST /api/register`, `POST /api/login`, `POST /api/refresh`, `POST /api/logout` — comptes et sessions JWT.
- `GET /api/conversations`, `POST /api/conversations/direct`, `POST /api/conversations/group`, `GET /api/conversations/:id/messages` — conversations authentifiées.
- `POST /api/messages` — envoi texte avec contrôle d'appartenance.
- `POST /api/messages/:id/receipt` — accusés de livraison/lecture par destinataire.
- `POST /api/messages/:id/delete` — suppression logique limitée aux messages directs envoyés par l'auteur dans l'heure.
- `POST /api/messages/react` — réactions emoji authentifiées.
- `GET /`, `GET /index.html`, `GET /manifest.webmanifest`, `GET /sw.js`, `GET /icon-192.png`, `GET /icon-512.png` — interface et ressources web explicitement servies.

Le serveur démarre via `server.js`, charge Express et Socket.IO, puis vérifie la base PostgreSQL. Sans `DATABASE_URL`, il démarre en mode limité ; les fonctions qui nécessitent la base ne sont pas disponibles.

### Routes appelées par le frontend mais non implémentées dans le backend actuel

Inventaire extrait de `index.html` :

```
/api/ack
/api/backup
/api/block
/api/call
/api/callpoll
/api/comment
/api/communities
/api/community
/api/community/join
/api/delmsg
/api/discover
/api/events
/api/feed
/api/file/
/api/group
/api/ice
/api/like
/api/login
/api/lookup
/api/pay/info
/api/pay/mine
/api/pay/request
/api/post
/api/post/delete
/api/prefs
/api/presence
/api/react
/api/read
/api/refresh
/api/register
/api/report
/api/send
/api/status
/api/status/delete
/api/statuses
/api/suggest
/api/sync
/api/typing
/api/updates
/api/upload
/api/visible
```

Cette liste est un inventaire de chemins trouvés dans le frontend ; elle ne définit pas encore les méthodes HTTP, les schémas de données ni les règles d'autorisation nécessaires pour chaque route.

## Risques techniques à corriger avant mise en production

1. **Authentification** : aucun endpoint d'inscription/connexion/renouvellement n'est fourni dans le backend actuel. `require-auth.js` attend un JWT RS256 déjà émis par un service externe.
2. **Autorisation des conversations** : `POST /api/messages` vérifie maintenant l'appartenance via `conversation_members`. Les autres routes privées du frontend ne sont pas encore implémentées ni protégées côté serveur.
3. **Temps réel** : `realtime.js` n'authentifie pas les connexions Socket.IO et n'autorise aucune salle privée. Ne pas y diffuser de messages privés en l'état.
4. **Base de données** : `schema.sql` contient `messages` et `conversation_members`. Les tables comptes, profils, conversations et accusés de réception restent à concevoir ; les clés étrangères devront être ajoutées dans des migrations sûres après création des tables principales.
5. **Accusés** : conserver strictement la sémantique produit :
   - en attente/échec local : le serveur n'a pas accepté le message ;
   - `accepted_by_server` : deux flèches rouges, le serveur a accepté le message, sans preuve de livraison ;
   - `delivered` : accusé authentifié du destinataire ;
   - `read` : accusé authentifié de lecture.
6. **Médias, appels et paiements** : ne pas exposer ces fonctions comme opérationnelles tant que stockage, autorisations, signalisation, prestataire et vérifications serveur ne sont pas implémentés.
7. **Confidentialité** : ne jamais ajouter de secrets, clés privées, mots de passe ou jetons au dépôt.

## Ordre de travail recommandé

1. Définir le modèle de données complet et une migration PostgreSQL sûre.
2. Définir les contrats API et les contrôles d'accès communs.
3. Implémenter l'authentification et les comptes avant les routes privées.
4. Corriger l'envoi, la synchronisation et les accusés de messages.
5. Sécuriser Socket.IO et les salles de conversation.
6. Implémenter ensuite les fonctions sociales, médias, appels et paiements, chacune avec tests.
7. Tester sur une base de test et un hébergement réel avant toute annonce de déploiement.

## Limites de cet audit

Cet audit est statique : il compare les fichiers du dépôt et les chemins présents dans le frontend. Aucun test d'intégration PostgreSQL, aucune vérification d'hébergement et aucun test réel entre deux appareils n'ont été effectués.


## Vérifications produit ajoutées le 2026-12-28

- Identité de marque contrôlée dans le frontend : titre **MARKEZ MESSAGE**, couleur d'en-tête bleu nuit `#071B3A`, signature `MESSAGE • CONNECT • SHARE`, logo à bulles de discussion.
- Quotas locaux corrigés dans l'interface et la logique de contrôle : 250 Mo gratuit / 700 Mo Premium.
- Durée maximale d'enregistrement vocal corrigée : 3 minutes gratuit / 5 minutes Premium.
- Fonctionnalité « connexion mémorisée » retirée de l'interface et des textes de comparaison.
- Ajout de tests Node natifs dans `test/product-contract.test.js` pour protéger ces règles contre les régressions.

Ces tests sont écrits mais leur exécution dans un environnement Node n'a pas encore été confirmée. Les quotas du frontend sont des limites locales de stockage sur l'appareil ; ils ne prouvent pas encore l'existence de quotas serveur. Les comptes, l'authentification, la synchronisation et les accusés de livraison restent à implémenter et tester avant la production.


## Contrat frontend / backend (inspection complémentaire)

Le frontend utilise les routes suivantes, qui ne sont pas toutes présentes dans le backend actuel :

- Comptes : `POST /api/register`, `POST /api/login`, `POST /api/refresh`.
- Messagerie : `POST /api/send`, `GET /api/sync?since=…`, `GET /api/events?token=…`, `POST /api/ack`, `POST /api/read`, `POST /api/delmsg`, `POST /api/react`.
- Fichiers : `POST /api/upload`, `GET /api/file/:id`.
- Contacts / présence : `GET /api/lookup`, `GET /api/suggest`, `GET /api/discover`, `POST /api/block`, `POST /api/report`, `GET /api/presence`, `POST /api/typing`.
- Groupes / communautés : `POST /api/group`, `GET /api/communities`, `POST /api/community`, `POST /api/community/join`.
- Statuts : `GET /api/statuses`, `POST /api/status`, `POST /api/status/delete`.
- Sauvegarde / préférences : `GET/POST /api/backup`, `POST /api/prefs`, `GET /api/updates`.
- Appels : `POST /api/call`, `GET /api/callpoll`, `GET /api/ice`.
- Fil : `GET /api/feed`, `POST /api/post`, `POST /api/post/delete`, `POST /api/like`, `POST /api/comment`.
- Paiement : `GET /api/pay/info`, `GET /api/pay/mine`, `POST /api/pay/request`.

L’inscription et la connexion frontend transmettent un numéro, un nom et un mot de passe, puis attendent un jeton, un plan, une date d'expiration et un nom. Le backend actuel n'émet aucun jeton : `require-auth.js` ne fait que vérifier un JWT RS256 externe. Le flux d'inscription/connexion ne peut donc pas fonctionner avec le serveur présent.

Le frontend marque actuellement un message comme `sent` dès que `/api/send` répond positivement. La future implémentation doit mapper explicitement l'acceptation serveur vers les deux flèches rouges, puis ne passer à `delivered` ou `read` qu'après un accusé authentifié du destinataire.

### Décision de sécurité

Ne pas créer des routes factices ou des réponses de succès temporaires. Avant d'ouvrir les routes de messagerie, il faut une authentification fonctionnelle, des membres de conversations vérifiés côté serveur, des validations d'entrée, des limites de débit, une autorisation par ressource et des tests. Ne pas réutiliser le schéma minimal actuel comme si les tables de comptes et de membres existaient déjà.


## Renforcement de l'autorisation des messages

- Ajout d'une table `conversation_members` dans `schema.sql`, avec clé primaire composée et index par utilisateur.
- `POST /api/messages` vérifie désormais l'appartenance de l'émetteur à la conversation avant toute insertion. Un utilisateur non membre reçoit `403 NOT_CONVERSATION_MEMBER`.
- Le middleware JWT refuse désormais un sujet `sub` qui n'est pas un UUID, cohérent avec les identifiants UUID attendus par PostgreSQL.
- Des tests statiques couvrent la présence de ces protections.

Limites : cette migration doit encore être appliquée à une base de test puis testée en intégration. Le backend ne fournit toujours pas de routes publiques de création de comptes, de conversations ou de membres ; un administrateur ou un futur flux d'API sécurisé devra provisionner les membres. Aucune donnée de production n'a été modifiée et aucune migration distante n'a été lancée.


## Politique CORS partagée

- Ajout de `cors-policy.js` pour lire et normaliser la liste explicite `CORS_ORIGINS`.
- L'API HTTP et Socket.IO utilisent maintenant la même liste d'origines autorisées.
- Les requêtes sans en-tête `Origin` restent acceptées pour les clients mobiles natifs et les appels serveur-à-serveur.
- Une origine navigateur non listée est refusée.
- Tests automatiques ajoutés pour la normalisation, l'autorisation/refus et l'utilisation partagée par HTTP et Socket.IO.

La configuration de production devra contenir les origines exactes du frontend dans `CORS_ORIGINS`. Cette modification ne remplace pas l'authentification Socket.IO : aucun événement privé ni aucune salle de conversation ne doit être activé avant l'ajout de cette authentification et de l'autorisation des membres.


## Contrôle CORS complémentaire

Le middleware HTTP renvoie maintenant un statut **403** avec le code `CORS_ORIGIN_FORBIDDEN` lorsqu'une origine web n'est pas autorisée, au lieu de transformer ce refus en erreur interne générique. Un test de contrat vérifie ce comportement.

## Point de vigilance sur les jetons du temps réel

Le frontend actuel place le jeton dans l'URL de l'EventSource (`/api/events?token=…`). Les jetons dans les URL peuvent se retrouver dans des journaux, outils de surveillance ou historiques intermédiaires. Avant d'implémenter cette route, privilégier un mécanisme d'authentification qui évite les jetons dans l'URL (par exemple un cookie sécurisé adapté au déploiement, ou une stratégie de connexion temps réel conçue pour les clients mobiles). Ne pas activer le flux actuel sans traiter ce risque.


## Vérification détaillée de compatibilité — 2026-12-28

### Résultat : incompatibilité confirmée, aucun raccordement à déclarer

La comparaison directe du code frontend et des routes Express confirme plusieurs incompatibilités bloquantes :

1. **Envoi de message** : le frontend appelle `POST /api/send` avec des champs comme `to`, `text` et `cid` (ou `gid`). Le backend expose `POST /api/messages` et exige `conversationId` (UUID), `clientMessageId` (UUID) et `body`. Ce ne sont ni le même chemin, ni le même format.
2. **Identité de conversation** : le frontend identifie actuellement le destinataire principalement par numéro de téléphone ou identifiant de groupe local. Le backend exige un identifiant UUID de conversation et vérifie une ligne correspondante dans `conversation_members`. Il manque donc le mécanisme serveur sécurisé qui résout un destinataire autorisé en conversation et provisionne ses membres.
3. **Inscription et connexion** : le frontend appelle `POST /api/register` et `POST /api/login`, puis attend un jeton et des informations de compte. Ces routes n'existent pas. Le middleware backend vérifie seulement des JWT RS256 déjà émis.
4. **Synchronisation et accusés** : le frontend attend `/api/sync`, `/api/events`, `/api/ack` et `/api/read`. Ces routes ne sont pas montées. Aucun accusé de livraison ou de lecture ne peut donc être garanti.
5. **Temps réel** : l'EventSource transmet actuellement le jeton dans la query string. Ce mécanisme ne doit pas être branché tel quel ; une méthode d'authentification SSE plus sûre doit être décidée avant l'implémentation.

### Décision de compatibilité

Ne pas remplacer simplement `/api/send` par `/api/messages` dans le frontend : les schémas et les identifiants ne correspondent pas. Ne pas fabriquer de réponses pour `register`, `login`, `sync` ou `events`. Le raccordement correct dépend d'abord du modèle de comptes, des conversations et de leur adhésion, puis de l'émission et de la vérification des jetons. Cette étape doit être conçue avec des migrations PostgreSQL sûres et des tests d'intégration avant toute activation dans l'application.


## API conversations ajoutée sur la branche de travail

Les routes authentifiées `GET /api/conversations`, `POST /api/conversations/direct`, `POST /api/conversations/group` et `GET /api/conversations/:id/messages` sont maintenant présentes dans `conversations.js`. La création privée vérifie l'existence du compte et réutilise une conversation directe existante ; la création de groupe vérifie les comptes inscrits et ajoute le créateur comme administrateur. La lecture d'historique vérifie l'appartenance avant de renvoyer les messages. Les noms de groupe sont stockés dans `conversations.title` avec une migration additive. Ces routes ne rendent pas encore l'ancienne interface compatible avec le nouveau format d'envoi ; la connexion frontend des discussions reste à faire. Aucune base distante n'a été migrée.


## État du raccordement frontend — 28 décembre 2026

La branche de travail contient maintenant un premier raccordement de la messagerie texte directe :
- l'ajout d'un contact connecté crée ou retrouve une conversation privée via `POST /api/conversations/direct` ;
- l'envoi d'un texte utilise `POST /api/messages`, un UUID stable `clientMessageId` et l'identifiant UUID de conversation ;
- la liste des conversations est récupérée via `GET /api/conversations` et l'historique via `GET /api/conversations/:id/messages` ;
- le frontend synchronise les conversations par requêtes authentifiées périodiques. L'ancien flux EventSource avec jeton dans l'URL n'est plus utilisé ;
- l'acceptation serveur est affichée avec les deux flèches rouges. Elle ne signifie pas que le destinataire a reçu ou lu le message ;
- les jetons d'accès expirés peuvent être renouvelés pendant que l'application reste ouverte, grâce au jeton de renouvellement gardé en mémoire.

### Limites restantes — ne pas annoncer une messagerie complète

- Les accusés authentifiés de livraison et de lecture ne sont pas encore implémentés dans le nouveau modèle.
- La création de groupes, l'envoi de texte et la synchronisation de leur historique sont maintenant raccordés à l'API. Les pièces jointes et les accusés de livraison/lecture restent absents.
- Les pièces jointes, notes vocales, appels, statuts, communautés, fil social, paiements, présence et saisie en temps réel utilisent encore d'anciens contrats API ou ne sont pas disponibles côté backend.
- La synchronisation est périodique, pas instantanée.
- Les jetons de renouvellement ne sont pas conservés après fermeture/rechargement de la page ; une reconnexion peut être nécessaire.
- Aucun test réel entre deux téléphones, aucun hébergement de production et aucune base distante ne sont configurés.

Le raccordement décrit ci-dessus est une étape de développement sur la branche de travail, pas une validation de production. Les résultats CI doivent être vérifiés sur le dernier commit avant de déclarer les tests verts.


## Mise à jour — accusés et suppression logique (2026-12-28)

Les éléments ci-dessous complètent les sections historiques de cet audit, qui décrivaient un état antérieur du dépôt :

- Les routes de compte et de conversation sont désormais montées dans `app.js`.
- Les accusés individuels de livraison/lecture sont gérés par `POST /api/messages/:id/receipt`, avec vérification du destinataire et de son appartenance à la conversation.
- La suppression « pour tous » est maintenant gérée par `POST /api/messages/:id/delete`. Elle est réservée à l'auteur d'un message d'une conversation directe, dans l'heure suivant l'envoi.
- La suppression est logique : le texte est vidé et `deleted_at` est renseigné. La ligne du message et ses relations d'accusé ne sont pas supprimées.
- La migration additive `003_message_soft_delete.sql` ajoute la colonne `deleted_at`. Le frontend appelle cette route et synchronise l'état supprimé lors du chargement de l'historique.

La migration 003 est exécutée deux fois sur la base PostgreSQL jetable dans CI. Cela ne signifie pas qu'une base distante ou de production a été migrée. Les tests de contrat ne remplacent toujours pas un test complet à deux appareils.


## Mise à jour — réactions (migration 004)

Le backend expose maintenant `POST /api/messages/react`, authentifié, réservé aux membres de la conversation. Les réactions sont limitées aux six emojis présents dans l'interface et stockées par utilisateur et par message. Retaper le même emoji retire sa réaction ; choisir un autre emoji la remplace. Le serveur renvoie l'ensemble des réactions du message. La migration 004 est additive et doit encore être appliquée manuellement à la base de production après sauvegarde. La synchronisation temps réel des réactions n'est pas encore garantie : l'interface actualise immédiatement l'état retourné à l'utilisateur qui réagit.


## Préparation du déploiement Docker

Le dépôt comprend maintenant `Dockerfile`, `.dockerignore`, `compose.yaml` et `DEPLOYMENT.md`. Compose prévoit un PostgreSQL privé, un volume persistant, l'application web et les migrations 001 à 004 sur une base neuve. Ce fichier n'a pas été exécuté sur un hébergeur distant. Les clés RSA et le mot de passe PostgreSQL doivent être créés et fournis comme secrets sur l'hôte ; aucun secret n'est stocké dans GitHub.

Le serveur sert maintenant la page web et ses ressources depuis la même origine. Cela ne signifie pas que les fonctionnalités médias, appels, paiements, communautés, fil social, notifications distantes ou temps réel privé sont terminées. Les routes Socket.IO privées ne sont pas activées.


## Mise à jour — authentification Socket.IO et salles privées (2026-12-28)

Le temps réel refuse maintenant les connexions Socket.IO sans jeton d'accès JWT RS256 valide. Le jeton est transmis dans les données d'authentification Socket.IO (`handshake.auth.token`), pas dans l'URL. Le serveur vérifie la signature, l'algorithme, l'émetteur, l'audience et le sujet UUID avant d'accepter la connexion.

L'événement `conversation:join` valide le format UUID puis vérifie dans PostgreSQL que l'utilisateur authentifié est membre de la conversation avant de rejoindre la salle correspondante. `conversation:leave` permet de quitter une salle. Une indisponibilité de la base ou une absence d'appartenance refuse l'accès.

Cette étape sécurise la porte d'entrée et l'autorisation des salles ; elle ne signifie pas que les messages sont déjà diffusés en temps réel. Aucun événement privé de message, de présence ou de saisie n'est encore émis et l'interface n'a pas encore été raccordée à ces événements. Les tests de contrat incluent maintenant la validation d'un jeton RS256 et le contrôle de l'autorisation des salles.


## Mise à jour — diffusion des messages en temps réel (2026-12-28)

Après l'enregistrement réussi d'un message par l'API, le serveur émet maintenant `message:new` uniquement dans la salle Socket.IO de la conversation concernée. L'accès à cette salle reste conditionné au JWT valide et à l'appartenance vérifiée dans PostgreSQL.

Le navigateur charge le client Socket.IO depuis le serveur de même origine, transmet le jeton via `auth.token`, rejoint les salles des conversations auxquelles il appartient et déclenche une synchronisation authentifiée de l'historique lorsqu'un événement arrive. La synchronisation HTTP existante reste disponible comme mécanisme de secours.

Les tests de contrat vérifient la diffusion limitée à la salle et le raccordement du client. Il reste à exécuter des essais d'intégration réels avec deux comptes et deux appareils, sur une instance hébergée et une base PostgreSQL persistante. Les accusés et réactions ne sont pas encore diffusés en direct par événements dédiés.
