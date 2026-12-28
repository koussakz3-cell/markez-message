# Audit technique — MARKEZ MESSAGE

Date : 2026-12-28  
Branche d'audit : `markez-message-work-2026-12-28`

## État confirmé du dépôt

Le dépôt est un squelette backend, pas encore un service de messagerie complet.

### Routes backend actuellement montées

- `GET /api/health` — état du service et disponibilité PostgreSQL.
- `POST /api/messages` — insertion d'un message texte, protégée par JWT.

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
2. **Autorisation des conversations** : `messages.js` ne vérifie pas encore l'appartenance de l'expéditeur à la conversation avant l'insertion.
3. **Temps réel** : `realtime.js` n'authentifie pas les connexions Socket.IO et n'autorise aucune salle privée. Ne pas y diffuser de messages privés en l'état.
4. **Base de données** : `schema.sql` ne contient actuellement que la table `messages`; les tables comptes, profils, conversations, membres et accusés de réception restent à concevoir.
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
