# Politique de sécurité

- Ne pas publier de secrets dans le dépôt.
- Utiliser HTTPS en production.
- Restreindre CORS aux origines exactes de l'application.
- Utiliser des clés JWT RS256 protégées, avec rotation et révocation.
- Vérifier côté serveur chaque droit d'accès à chaque conversation.
- Ne jamais faire confiance à un userId fourni par le client.
- Ne jamais considérer l'état affiché par le client comme preuve de livraison ou de paiement.
- Faire auditer le chiffrement et les flux d'authentification avant lancement.
- Signaler les vulnérabilités de manière responsable au mainteneur.
