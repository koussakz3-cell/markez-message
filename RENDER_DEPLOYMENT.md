# Déploiement gratuit de MARKEZ MESSAGE (branche de préparation)

## Architecture retenue

- Un seul service Node.js pour l'interface web, l'API et Socket.IO.
- PostgreSQL externe pour conserver les comptes, profils, conversations et messages.
- Aucun secret ni identifiant de base de données dans GitHub.
- Le service Render Free accepte les WebSockets, mais il s'endort après 15 minutes sans trafic entrant et peut prendre environ une minute à redémarrer. Il dispose aussi de 750 heures d'instance gratuites par mois au niveau du workspace. Ce mode est destiné aux essais et à une préversion, pas à garantir une disponibilité 24 h/24.
- La base Neon Free est également limitée : 100 heures de calcul par projet et 1 Go de stockage ; elle s'endort après 5 minutes d'inactivité. Les limites peuvent interrompre les essais si elles sont dépassées.

## Étapes nécessaires dans les tableaux de bord

1. Créer un projet PostgreSQL gratuit sur Neon.
2. Copier la chaîne de connexion **directe** (pas l'adresse pooler) et la conserver privée.
3. Dans Render, créer un Blueprint à partir de ce dépôt et sélectionner la branche `main` après fusion de la préparation.
4. Renseigner les variables demandées par le Blueprint :
   - `DATABASE_URL` : chaîne PostgreSQL directe de Neon ;
   - `JWT_PRIVATE_KEY` et `JWT_PUBLIC_KEY` : paire RSA 3072 bits, au format une seule ligne avec les retours de ligne représentés par `\\n`.
5. Laisser `DATABASE_SSL=true`. Ne jamais publier ces valeurs dans GitHub, une capture d'écran ou une conversation.
6. Attendre le déploiement et vérifier `/api/health/ready`. Il doit répondre avec `status: "ready"` et `database: "connected"`.

## Préparation de la base

Le démarrage Render exécute `scripts/migrate.js` avant le serveur. Le script applique `schema.sql` puis les migrations 001 à 017 dans l'ordre, dont les notifications Web Push (011), les avatars (013), le profil actif (014), l'isolation des conversations et messages (015) et le masquage par profil (016) et les statuts par profil (017). Ces fichiers sont conçus pour être réexécutables et additifs ; ils ne suppriment pas les données existantes. Il utilise un verrou consultatif PostgreSQL pour éviter deux exécutions simultanées.

Pour la première mise en service, utiliser une base Neon neuve. Ne pas pointer le script vers une base contenant des données importantes avant d'avoir une sauvegarde restaurable et d'avoir contrôlé son schéma.

## Limites à connaître

- Render Free s'endort après 15 minutes sans trafic entrant ; le premier accès peut attendre environ une minute.
- Render Free ne fournit pas de disque persistant. Les données de l'application doivent rester dans PostgreSQL ou un stockage objet dédié.
- Neon Free s'endort après 5 minutes d'inactivité et impose des quotas mensuels.
- Cette configuration ne garantit donc pas un service de messagerie public toujours disponible. Elle permet de tester l'application et les WebSockets sans abonnement obligatoire.
- Les appels WebRTC nécessitent encore une validation sur deux appareils et un relais TURN correctement configuré. Ce déploiement ne prouve pas que les appels fonctionnent partout.
- Les notifications Web Push nécessitent les trois variables VAPID et l'autorisation du navigateur. Les paiements restent une vérification manuelle Orange Money/MTN MoMo ; les cartes et PayPal ne sont pas intégrés. La vérification SMS et le chiffrement de bout en bout audité ne sont pas implémentés. Les conversations privées, messages et discussions masquées sont associés au profil actif ; la découverte de contacts utilise aussi le profil actif. Les statuts sont désormais isolés par profil ; les blocages, préférences de confidentialité, publications sociales et communautés restent partagés au niveau du compte. Un compte ne peut avoir qu'un profil membre d'une conversation donnée ; les profils utilisés dans des conversations ou messages sont protégés contre la suppression.

## Contrôles après déploiement

1. `GET /api/health` : le processus Node.js répond.
2. `GET /api/health/ready` : la base est connectée et le schéma est prêt.
3. Créer deux comptes de test distincts.
4. Créer une conversation entre eux.
5. Envoyer un message depuis le premier appareil et vérifier sa réception sur le second.
6. Redémarrer le service puis vérifier que comptes et messages sont toujours présents.
7. Tester l'appel audio/vidéo séparément ; ne pas le déclarer fonctionnel sans essai réel.

Ne pas supprimer le projet SnapDeploy existant avant que ces tests soient réussis.
