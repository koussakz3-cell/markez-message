# Déploiement — MARKEZ MESSAGE

## Ce qui est préparé

Le dépôt contient un Dockerfile et un fichier Compose pour lancer ensemble le serveur Node.js et PostgreSQL. Le serveur sert aussi l'interface web, le manifeste, le service worker et les icônes depuis la même origine. Le déploiement Render applique `schema.sql` puis les migrations versionnées 001 à 019 via `scripts/migrate.js`. Le Dockerfile seul démarre le serveur sans exécuter les migrations ; sur un hébergeur qui utilise directement le Dockerfile, configurez explicitement une étape de migration avant le démarrage ou utilisez une base déjà migrée.

## Prérequis

- Un hôte compatible Docker Engine et Docker Compose v2.
- Un nom de domaine et HTTPS pour un usage public.
- Des variables secrètes saisies directement sur l'hôte, jamais dans GitHub.
- Une sauvegarde et une procédure de restauration avant de stocker des données réelles.

## Préparer les secrets

1. Copier `.env.example` en `.env` sur l'hôte de déploiement.
2. Remplacer `POSTGRES_PASSWORD` par un mot de passe aléatoire long composé de caractères URL sûrs (lettres et chiffres).
3. Générer une paire de clés RSA 3072 bits avec OpenSSL :
   ```sh
   openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out jwt-private.pem
   openssl pkey -in jwt-private.pem -pubout -out jwt-public.pem
   ```
4. Renseigner `JWT_PRIVATE_KEY` et `JWT_PUBLIC_KEY` dans l'environnement du serveur. Pour les valeurs PEM sur une seule ligne, remplacer chaque retour à la ligne par les deux caractères `\\n`. Garder la clé privée hors du dépôt et limiter strictement son accès.
5. Configurer `CORS_ORIGINS` avec les origines exactes autorisées. Si l'interface est servie par le même domaine que l'API, aucune origine navigateur supplémentaire n'est nécessaire.

## Premier démarrage sur un volume neuf

```sh
docker compose up -d --build
docker compose ps
```

Vérifier ensuite `https://votre-domaine/api/health`. Le résultat doit indiquer `status: ok` et `database: connected`. Vérifier également que la page d'accueil MARKEZ MESSAGE se charge.

## Migrations et données existantes

Les scripts placés dans `/docker-entrypoint-initdb.d` ne sont exécutés par PostgreSQL que lors de la création initiale d'un volume vide. Ils ne mettent pas à jour automatiquement une base déjà existante. Ne jamais supprimer le volume pour forcer une migration : cela supprimerait les données. Pour une base existante, suivre `MIGRATION_RUNBOOK.md`, sauvegarder et restaurer un essai avant toute migration manuelle.

## Limites avant d'accueillir de vrais utilisateurs

Cette configuration est une base de déploiement, pas une certification de production. Avant un usage réel, terminer et tester notamment : appels, médias, notifications distantes, blocage/signalement, communautés, fil social, paiements, diffusion temps réel des messages (à valider sur deux appareils en production), appels audio/vidéo et relais TURN, médias, notifications distantes, blocage/signalement, communautés, fil social, paiements et chiffrement de bout en bout audité. Le statut `phoneVerified` ne signifie pas qu'une vérification SMS existe : elle n'est pas encore implémentée. Les profils peuvent être créés, renommés, supprimés, dotés d'un avatar et sélectionnés comme profil actif. Les conversations privées, messages, appartenances aux conversations et discussions masquées sont rattachés au profil actif. La découverte de contacts suit ce profil ; les statuts sont désormais isolés par profil. Les blocages, préférences de confidentialité, publications sociales et communautés restent partagés au niveau du compte. Un compte ne peut avoir qu'un seul profil membre d'une conversation donnée ; changer de profil ne transfère pas l'historique, et un profil associé à des conversations ou messages ne peut pas encore être supprimé. Ne pas annoncer de chiffrement E2EE.

## Sécurité opérationnelle

- Ne jamais publier `.env`, les fichiers PEM, sauvegardes, mots de passe ou jetons.
- Mettre le service derrière HTTPS (reverse proxy ou plateforme qui fournit TLS).
- Configurer les sauvegardes PostgreSQL automatiques, privées et testées par restauration.
- Surveiller les journaux et mises à jour de sécurité.
- Ne pas ouvrir PostgreSQL à Internet.
- Le volume Docker local n'est pas une sauvegarde.

## Notifications à distance (Web Push)

Pour activer les notifications lorsque l'application est fermée, configurer sur l'hébergeur :
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY` (secret, ne jamais le committer)
- `VAPID_SUBJECT` (adresse de contact au format `mailto:`)

Générer une paire dédiée avec `npx web-push generate-vapid-keys`, puis enregistrer les deux clés comme variables d'environnement/secrets du service. Définir un sujet de contact valide dans `VAPID_SUBJECT`. Sans ces trois valeurs, l'API de souscription renvoie `PUSH_NOT_CONFIGURED` et aucun push distant n'est envoyé.

La migration `011_web_push_subscriptions.sql` doit être appliquée par le lanceur de migrations. Les utilisateurs doivent autoriser les notifications dans leur navigateur et activer la souscription depuis Réglages. Le navigateur et le système Android doivent autoriser les notifications pour que la livraison soit possible.


### Canaux de paiement

Les demandes peuvent référencer Orange Money, MTN MoMo, Visa, Mastercard, American Express ou PayPal. Dans cette version, tous ces canaux restent soumis à une vérification manuelle par un opérateur autorisé ; aucune API de paiement ni validation automatique n'est activée. Ne jamais collecter de numéro de carte, CVV, mot de passe ou code OTP dans MARKEZ MESSAGE.
