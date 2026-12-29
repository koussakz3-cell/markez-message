# MARKEZ MESSAGE — serveur (base de départ)

Ce dépôt contient le backend en construction de MARKEZ MESSAGE. Il n'est **pas encore prêt pour la production**.
Il fournit le démarrage Express, les protections HTTP de base, PostgreSQL, Socket.IO,
un endpoint de santé, l'inscription/connexion par jeton, les conversations directes et de groupe,
l'envoi de texte, les accusés, la suppression logique et les réactions emoji.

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
- vérification de numéro de téléphone et procédure de récupération de compte ;
- synchronisation temps réel privée avec authentification Socket.IO et autorisations de salles ;
- pagination frontend de l'historique et synchronisation fiable des réactions ;
- tests d'intégration PostgreSQL et tests de sécurité multi-comptes ;
- chiffrement de bout en bout avec protocole audité et gestion des clés ;
- gestion complète des profils multiples et discussions verrouillées ;
- stockage média privé, analyse des fichiers et URL temporaires ;
- authentification Socket.IO, autorisations de salles et limites d'événements ;
- appels audio/vidéo opérationnels, TURN avec identifiants temporaires, quotas et surveillance ;
- paiements via prestataire, vérification serveur des webhooks ;
- sauvegardes chiffrées côté serveur, journalisation sans secrets et tests de sécurité.

Les messages texte sont diffusés par Socket.IO dans les salles privées après vérification de l'appartenance. Les migrations 001 à 004 sont versionnées et testées sur une base PostgreSQL jetable par GitHub Actions. Elles ne sont **pas appliquées à une base de production**. Avant d'utiliser un vrai serveur, lire `MIGRATION_RUNBOOK.md` et `AUDIT_BACKEND.md`.

Ne jamais mettre `.env`, clés privées, mots de passe, jetons ou secrets dans GitHub.
GitHub Pages ne peut pas exécuter ce serveur Node.js : il faut un hébergeur Node.js et une base PostgreSQL.


## Déploiement Docker

Une configuration de lancement avec PostgreSQL est disponible dans `compose.yaml`. Lire d'abord [DEPLOYMENT.md](DEPLOYMENT.md) : elle décrit les secrets, les migrations sur volume neuf, HTTPS et les limites qui restent avant la production. Ne pas lancer le service public avec les valeurs d'exemple.
