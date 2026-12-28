# MARKEZ MESSAGE — serveur (base de départ)

Ce dépôt est un **squelette backend**, pas encore un serveur de messagerie prêt pour la production.
Il fournit le démarrage Express, les protections HTTP de base, PostgreSQL, Socket.IO,
un endpoint de santé et un premier endpoint d'envoi de texte protégé par JWT.

## Prérequis
- Node.js 20+
- PostgreSQL 14+
- Une paire de clés JWT RS256 émise et gérée par un service d'authentification fiable.

## Installation
1. Copier `.env.example` vers `.env` et renseigner les valeurs réelles.
2. Créer une base PostgreSQL.
3. Exécuter le fichier `schema.sql` situé à la racine du dépôt dans cette base.
4. Installer et démarrer :

```bash
npm install
npm start
```

Vérifier `GET /api/health`.

Le fichier `.env.example` ne contient que des valeurs d'exemple. Il ne faut jamais publier
les vraies clés, mots de passe, jetons ou URL de base de données.

## État du message
- `accepted_by_server` : le serveur a accepté le message. Dans l'interface MARKEZ, cela correspond aux **deux flèches rouges**. Cela ne prouve pas encore la livraison au téléphone destinataire.
- `delivered` : un accusé authentifié confirme la livraison au destinataire.
- `read` : un accusé authentifié confirme la lecture.
- Échec ou attente locale : gérés par le client tant que le serveur n'a pas accepté le message.

## Avant toute mise en production — obligatoire
Ce projet n'est pas prêt à recevoir de vrais utilisateurs. Il manque notamment :
- service d'inscription/connexion et émission/rotation/révocation des jetons ;
- vérification d'appartenance à une conversation dans chaque endpoint ;
- accusés de livraison/lecture authentifiés et idempotents ;
- chiffrement de bout en bout avec protocole audité et gestion des clés ;
- gestion sécurisée des profils multiples et discussions verrouillées ;
- stockage média privé, analyse des fichiers et URL temporaires ;
- authentification Socket.IO, autorisations de salles et limites d'événements ;
- TURN avec identifiants temporaires, quotas et surveillance ;
- paiements via prestataire, vérification serveur des webhooks ;
- sauvegardes chiffrées, journalisation sans secrets et tests de sécurité.

Ne jamais mettre `.env`, clés privées, mots de passe, jetons ou secrets dans GitHub.
GitHub Pages ne peut pas exécuter ce serveur Node.js : il faut un hébergeur Node.js et une base PostgreSQL.
