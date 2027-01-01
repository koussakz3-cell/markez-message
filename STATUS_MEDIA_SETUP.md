# Stockage des médias de statuts

Les fichiers photo/vidéo des statuts sont stockés dans un stockage objet privé compatible S3. PostgreSQL conserve uniquement les métadonnées et la clé opaque de l'objet.

## Variables serveur

Configurer uniquement côté serveur, jamais dans le navigateur :

- `STATUS_MEDIA_S3_ENDPOINT` : endpoint HTTPS du fournisseur S3-compatible.
- `STATUS_MEDIA_S3_REGION` : région fournie par le service.
- `STATUS_MEDIA_S3_BUCKET` : nom du bucket privé.
- `STATUS_MEDIA_S3_ACCESS_KEY_ID` : identifiant d'accès.
- `STATUS_MEDIA_S3_SECRET_ACCESS_KEY` : secret d'accès.
- `STATUS_MEDIA_S3_FORCE_PATH_STYLE` : optionnel, `false` seulement si le fournisseur utilise le style virtual-host.

Ne pas réutiliser des clés d'administration globales : créer un identifiant dédié avec les droits minimaux sur ce bucket.

## CORS du bucket

Autoriser uniquement l'origine HTTPS de l'application, la méthode `PUT` et l'en-tête `Content-Type`. Ne pas utiliser `*` en production. Le navigateur doit envoyer exactement le type MIME signé par l'API.

## Flux implémenté

1. Le client authentifié demande une URL d'envoi avec type, MIME, taille et destinataires.
2. L'API vérifie le profil actif et les contacts directs, puis renvoie une URL PUT valable 5 minutes.
3. Le client envoie directement le fichier au stockage objet.
4. Le client appelle `POST /api/status/media/complete`. Le serveur vérifie la clé liée au compte/profil, la taille réelle et le MIME via HEAD avant de créer le statut.
5. Un destinataire autorisé appelle `GET /api/status/:id/media-url` pour obtenir une URL de lecture temporaire valable 2 minutes.
6. La suppression d'un statut appartenant à l'utilisateur supprime aussi son objet quand le stockage est configuré.

## Limites et tâches d'exploitation

- Limite initiale : 100 Mio par média, indépendante de la durée vidéo.
- Formats autorisés : JPEG, PNG, WebP, GIF, MP4, WebM et QuickTime.
- Les URL signées sont temporaires ; le bucket doit rester privé.
- Les statuts expirés doivent être purgés régulièrement : exécuter `npm run cleanup:statuses` avec une tâche planifiée (cron) au moins toutes les heures. Le script traite au maximum 100 statuts par exécution ; répéter jusqu'à ce qu'il n'en reste plus.
- Les objets envoyés mais jamais finalisés peuvent rester orphelins. Configurer une règle de cycle de vie du bucket pour supprimer les objets sous `status-media/` après 1 jour, si le fournisseur prend en charge cette règle.
- La publication photo/vidéo n'est pas utilisable en production tant que le fournisseur, les identifiants, le CORS du bucket, la migration 021 et le client mobile/web ne sont pas configurés et testés.
