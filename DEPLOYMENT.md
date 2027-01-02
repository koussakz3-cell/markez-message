# Déploiement — MARKEZ MESSAGE

## Ce qui est préparé

Le dépôt contient un Dockerfile et un fichier Compose pour lancer ensemble le serveur Node.js et PostgreSQL. Le serveur sert aussi l'interface web, le manifeste, le service worker et les icônes depuis la même origine. Le déploiement Render et le démarrage Docker utilisent `scripts/start.js`, qui exécute `scripts/migrate.js` avant de lancer le serveur. Les migrations sont versionnées et vérifiées par empreinte ; si une migration échoue ou si `DATABASE_URL` manque en production, le serveur refuse de démarrer. Sur SnapDeploy, configurez une base PostgreSQL persistante et ses variables d’environnement privées avant le déploiement.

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
5. Pour permettre les inscriptions par SMS, renseigner aussi `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` et `TWILIO_VERIFY_SERVICE_SID`. Sans ces trois variables privées, l'inscription reste volontairement bloquée avant la création du compte.
5. Configurer `CORS_ORIGINS` avec les origines exactes autorisées. Si l'interface est servie par le même domaine que l'API, aucune origine navigateur supplémentaire n'est nécessaire.
6. Pour activer le compte Créateur, renseigner `CREATOR_ACCOUNT_ID` avec l'UUID exact de ce compte dans `accounts.id`. Cette valeur doit être récupérée depuis la base de données par l'administrateur autorisé; ne pas la deviner, ne pas utiliser le téléphone et ne jamais la publier dans GitHub. Sans cette variable, les connexions restent en formule normale et `/api/creator/dashboard` renvoie `CREATOR_NOT_CONFIGURED`. Après configuration, se déconnecter puis se reconnecter pour obtenir le plan Créateur dans la session.

## Premier démarrage sur un volume neuf

```sh
docker compose up -d --build
docker compose ps
```

Vérifier ensuite `https://votre-domaine/api/health`. Le résultat doit indiquer `status: ok` et `database: connected`. Vérifier également que la page d'accueil MARKEZ MESSAGE se charge.

## Migrations et données existantes

Les scripts placés dans `/docker-entrypoint-initdb.d` ne sont exécutés par PostgreSQL que lors de la création initiale d'un volume vide. Ils ne mettent pas à jour automatiquement une base déjà existante. Ne jamais supprimer le volume pour forcer une migration : cela supprimerait les données. Pour une base existante, suivre `MIGRATION_RUNBOOK.md`, sauvegarder et restaurer un essai avant toute migration manuelle.

## Limites avant d'accueillir de vrais utilisateurs

Cette configuration est une base de déploiement, pas une certification de production. Avant un usage réel, terminer et tester notamment : diffusion temps réel des messages sur deux appareils, appels audio/vidéo avec TURN réellement configuré, notifications distantes sur Android, médias, blocage/signalement, communautés, fil social, paiements via un prestataire et chiffrement de bout en bout audité. Les invitations d’appel sont stockées et récupérables à la reconnexion ; la notification ouvre l’application, mais le service worker ne peut pas négocier un appel audio/vidéo lorsque l’application est fermée. L’historique récent d’appels est visible dans l’onglet Appels. Le statut `phoneVerified` ne signifie pas qu'une vérification SMS existe : elle n'est pas encore implémentée. Les profils peuvent être créés, renommés, supprimés, dotés d'un avatar et sélectionnés comme profil actif. Les conversations privées, messages, appartenances aux conversations et discussions masquées sont rattachés au profil actif. La découverte de contacts suit ce profil ; les statuts sont désormais isolés par profil. Les blocages, préférences de confidentialité, publications sociales et communautés restent partagés au niveau du compte. Un compte ne peut avoir qu'un seul profil membre d'une conversation donnée ; changer de profil ne transfère pas l'historique, et un profil associé à des conversations ou messages ne peut pas encore être supprimé. Ne pas annoncer de chiffrement E2EE.

## Sécurité opérationnelle

- Ne jamais publier `.env`, les fichiers PEM, sauvegardes, mots de passe ou jetons.
- Mettre le service derrière HTTPS (reverse proxy ou plateforme qui fournit TLS).
- Configurer les sauvegardes PostgreSQL automatiques, privées et testées par restauration.
- Surveiller les journaux et mises à jour de sécurité.
- Ne pas ouvrir PostgreSQL à Internet.
- Le volume Docker local n'est pas une sauvegarde.

## Configuration réseau des appels (STUN et TURN)

STUN et TURN ont des rôles différents : STUN aide les téléphones à découvrir leur adresse réseau ; TURN relaie réellement les flux audio/vidéo lorsque la connexion directe échoue.

- `STUN_URLS` : liste facultative de serveurs STUN, séparés par des virgules. Si elle est vide ou invalide, l'application utilise les serveurs publics Google et Cloudflare intégrés comme secours.
- `TURN_URLS` : URL(s) `turn:` ou `turns:` d'un serveur TURN/coturn réellement hébergé, séparées par des virgules.
- `TURN_SHARED_SECRET` : secret REST partagé avec coturn, d'au moins 32 caractères, conservé uniquement côté serveur.
- `TURN_CREDENTIAL_TTL` : durée des identifiants temporaires, entre 300 et 86400 secondes (défaut 3600).

L'API `/api/ice` renvoie `turnAvailable: true` uniquement si un serveur TURN et un secret valide sont configurés. Sans TURN, les appels utilisent STUN uniquement ; certains réseaux mobiles, NAT stricts ou pare-feu peuvent bloquer la connexion. La présence d'un serveur STUN ne signifie pas qu'un relais TURN est actif. Après configuration TURN, tester des appels audio et vidéo entre deux téléphones connectés à des réseaux différents.

## Notifications à distance (Web Push)

Pour activer les notifications lorsque l'application est fermée, configurer sur l'hébergeur :
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY` (secret, ne jamais le committer)
- `VAPID_SUBJECT` (adresse de contact au format `mailto:`)

Générer une paire dédiée avec `npx web-push generate-vapid-keys`, puis enregistrer les deux clés comme variables d'environnement/secrets du service. Définir un sujet de contact valide dans `VAPID_SUBJECT`. Sans ces trois valeurs, l'API de souscription renvoie `PUSH_NOT_CONFIGURED` et aucun push distant n'est envoyé.

La migration `011_web_push_subscriptions.sql` doit être appliquée par le lanceur de migrations. Les utilisateurs doivent autoriser les notifications dans leur navigateur et activer la souscription depuis Réglages. Le navigateur et le système Android doivent autoriser les notifications pour que la livraison soit possible.

### Canaux de paiement

Les demandes peuvent référencer Orange Money, MTN MoMo, Visa, Mastercard, American Express ou PayPal. Dans cette version, tous ces canaux restent soumis à une vérification manuelle par un opérateur autorisé ; aucune API de paiement ni validation automatique n'est activée. Les reversements vers une carte virtuelle ne sont pas configurés ni garantis : ils dépendent du prestataire et de l'émetteur de la carte. Toute ouverture et gestion de compte marchand ou de paiement doit être effectuée par un parent ou représentant légal. Ne jamais collecter de numéro de carte, CVV, mot de passe ou code OTP dans MARKEZ MESSAGE.
