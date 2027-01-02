# MARKEZ MESSAGE — cahier des charges consolidé

Ce document rassemble les décisions produit et les demandes de conception communiquées au fil du projet. Il sert de référence commune pour les prochaines intégrations. Les exigences marquées « à vérifier » ne doivent pas être présentées comme déjà livrées.

## 1. Identité et principes non négociables

- Nom public : **MARKEZ MESSAGE seulement**.
- Conserver le logo original, sa forme, ses proportions et ses couleurs de marque. Ne jamais le remplacer, le redessiner ou le recolorer.
- Conserver l'identité bleu nuit / turquoise existante. La personnalisation concerne les surfaces de conversation et les préférences de l'utilisateur, pas le logo.
- Ne pas refaire l'application en un produit visuellement différent : améliorer l'interface existante et préserver les fonctions déjà présentes.
- Interface mobile-first, adaptée aux petits écrans Android, avec navigation basse toujours visible.
- Ne pas annoncer une fonction comme opérationnelle avant vérification réelle côté client, serveur et base de données.

## 2. Structure de navigation et écrans

La maquette validée le 1er janvier 2027 devient la référence visuelle de cette interface.

Navigation basse unique, toujours limitée à quatre rubriques, dans cet ordre :
1. Discussions
2. Statuts
3. Communautés
4. Appels

Règles anti-doublons :
- Chaque rubrique principale apparaît une seule fois sur un écran.
- Ne jamais ajouter une seconde rangée de navigation ni répéter Statuts, Communautés ou Appels dans le menu.
- Chaînes est un écran dédié accessible depuis le menu à trois points ; ce n'est pas un cinquième onglet de navigation.
- Le menu ne répète pas Communautés, déjà disponible dans la navigation basse.
- Les écrans secondaires conservent la même barre basse à quatre rubriques, sans onglet supplémentaire.
- L'icône Appels est un combiné téléphonique classique et immédiatement reconnaissable.

Le menu à trois points donne accès aux fonctions secondaires distinctes : BitChat Premium, Contacts, Chaînes, Espace privé, Mon profil, Paramètres, Aide et support, À propos et Déconnexion. Les options non encore implémentées ne doivent pas être affichées comme opérationnelles.

## 3. Discussions, discussions masquées et espace privé

- Liste normale des discussions avec avatar, nom, aperçu du dernier message, heure et compteur de non-lus.
- Recherche des conversations.
- Les discussions masquées ne doivent jamais apparaître dans la liste normale.
- Les discussions masquées constituent un espace distinct de l'Espace privé : ne jamais utiliser l'entrée « Espace privé » pour ouvrir les discussions masquées.
- Aucun raccourci visible « Discussions masquées » dans le menu, la liste ou la navigation.
- L'accès aux discussions masquées doit être discret, difficile à découvrir et protégé par un code secret, avec un écran de verrouillage dédié.
- Le menu de conversation permet de masquer ou réafficher une discussion.
- L'Espace privé reste une fonction séparée avec son propre écran et ses propres règles.
- Synchroniser le masquage avec le compte et le serveur lorsqu'une session valide est disponible. En cas d'échec de synchronisation, afficher l'échec et restaurer l'état local précédent.
- Les données des profils doivent rester isolées : un profil ne doit pas voir les discussions privées ou masquées d'un autre profil.
- Ne pas présenter une simple protection d'interface comme un chiffrement des données locales.

## 4. Conversation et messagerie

- Écran de conversation lisible avec en-tête du contact, avatar, état de présence, menu contextuel et zone de saisie ancrée en bas.
- Messages texte, réponses/citations, réactions, traduction, suppression pour soi et suppression pour tous dans les conditions autorisées.
- Pièces jointes et photos ; audio/notes vocales ; affichage et lecture des médias pris en charge.
- Transfert de vidéos sans limite artificielle de durée, y compris des vidéos de 2 à 3 heures. La prise en charge doit reposer sur un téléversement de gros fichiers (envoi par blocs, reprise après coupure, progression, contrôle d'intégrité), un stockage adapté et des limites techniques/configurables de taille ou de quota clairement distinctes de la durée. Ne pas annoncer cette fonction comme disponible tant que l'ensemble client, serveur et stockage n'est pas implémenté et testé.
- Accusés d'envoi, de réception et de lecture distincts.
- Les doubles flèches rouges indiquent uniquement que le serveur a accepté le message ; elles ne signifient pas que le destinataire l'a reçu ou lu.
- Les messages éphémères doivent proposer les durées déjà prévues dans l'application (désactivé, 1 heure, 24 heures, 7 jours) et supprimer localement les médias associés à l'expiration.
- Les messages en attente doivent rester visibles et être réessayés lorsque la connexion revient, sans doublons.
- Les conversations de groupe doivent afficher les membres et leur état de façon claire ; vérifier séparément les pièces jointes et les fonctions qui restent limitées en groupe.

## 5. Palette et personnalisation

- Garder le bleu nuit et le turquoise comme identité de base de MARKEZ MESSAGE.
- Proposer une palette sensiblement plus large que les cinq couleurs initiales pour les préférences d'interface et les bulles de conversation : turquoise, bleus, orange/ambre, roses, violets/lavande, rouge corail, verts, ardoise et tons chauds.
- Le choix de couleur doit être persistant après fermeture et réouverture.
- Chaque conversation doit pouvoir conserver sa propre couleur, choisie depuis le menu de la conversation, avec retour possible à la couleur par défaut.
- Le changement de couleur ne doit jamais modifier le logo officiel, l'écran de lancement de marque ou les éléments fixes de l'identité.
- Permettre de choisir la taille du texte des messages.
- La personnalisation des couleurs de statut est distincte de la couleur principale de l'application.

## 6. Statuts

- L'écran Statuts doit être plus ample, aéré et facile à parcourir, avec des cartes plus grandes et une hiérarchie proche d'une application de messagerie moderne.
- Distinguer clairement « Mes statuts » et « Mises à jour de mes contacts ».
- Chaque statut affiche l'auteur, son contenu, son ancienneté et une durée de visibilité de 24 heures.
- Afficher un anneau visuel autour de l'avatar pour les statuts.
- Permettre de publier un statut texte, une photo choisie depuis le téléphone, une vidéo choisie depuis le téléphone ou un lien vidéo TikTok valide. Les liens TikTok restent une option supplémentaire : ils ne remplacent pas l’envoi direct de photos et de vidéos.
- Pour les photos : accepter les formats image courants, afficher un aperçu avant publication et permettre de supprimer/remplacer le média sélectionné.
- Pour les vidéos : accepter les formats vidéo courants, afficher un aperçu/une lecture avant publication et ne pas imposer de durée artificielle de 5 ou 10 minutes. La limite réelle doit dépendre d'une taille maximale configurable, du stockage disponible et des capacités réseau, pas de la durée seule.
- Chaque statut média expire après 24 heures comme les statuts texte. Afficher l'auteur, l'ancienneté, le média et les commandes de lecture adaptées. Préserver la visibilité réservée aux contacts autorisés et l'isolation stricte par profil.
- L'interface de sélection et d'aperçu ne suffit pas : l'envoi direct nécessite une API média authentifiée, un stockage persistant privé, des contrôles de type/taille, des URL de lecture sécurisées, une suppression à l'expiration et des tests entre comptes. Ne pas annoncer la publication photo/vidéo comme opérationnelle avant que toute cette chaîne soit terminée.
- Les liens TikTok sont partagés comme liens externes et ouverts sur TikTok ; ils restent compatibles avec les statuts texte et médias.
- Respecter les autorisations et paramètres de confidentialité de visibilité des statuts.

## 7. Chaînes

- Les chaînes sont distinctes des communautés et doivent permettre de suivre les publications d'un créateur ou d'une organisation.
- L'accès aux Chaînes se fait depuis le menu à trois points ; Chaînes ne doit pas être ajouté à la barre basse principale.
- Ne jamais répéter Chaînes dans plusieurs zones du même écran.
- Le service serveur, la création, l'abonnement, la publication et la modération des chaînes restent à construire. Ne pas afficher de faux contenu.

## 8. Appels audio et vidéo

- Navigation et icône d'appel avec un combiné classique.
- Historique d'appels clair : appel entrant/sortant, contact, état (connecté, manqué, refusé) et date/heure.
- Appels audio et vidéo/visio via WebRTC, avec signalisation serveur et configuration ICE/STUN/TURN.
- Rétablir et tester les invitations, acceptations, refus, annulations et fins d'appel depuis les deux participants.
- Afficher l'état de l'appel et les commandes essentielles de façon compréhensible.
- **Aucune limite de durée d'appel**, ni pour les comptes gratuits ni pour les comptes payants.
- Ne pas prétendre que les appels fonctionnent réellement avant un test entre deux appareils et deux comptes distincts, sur réseaux différents, avec TURN si nécessaire.

## 9. Profils, compte et sessions

- Jusqu'à trois profils maximum.
- Isolation stricte des profils : conversations, messages, statuts, préférences et discussions masquées doivent être rattachés au profil actif.
- Avatar visible dans les conversations et chez les contacts, sous réserve d'une synchronisation serveur correcte.
- Sélection du profil actif et stockage des avatars.
- Une session expirée doit conduire à une reconnexion claire, sans effacer tout le profil, les contacts ou les données locales.
- La fonction « connexion mémorisée » est supprimée et ne doit pas être réintroduite.
- Inscription et connexion doivent fonctionner côté serveur avec validation et stockage sécurisé des mots de passe.

## 10. Réseau, mode local et SMS

- Fonctionnement aussi réactif que possible sur connexion faible, avec envoi priorisé et synchronisation adaptative.
- Sur bonne connexion, synchronisation rapide ; sur connexion faible, réduire les opérations lourdes et reprendre proprement les envois.
- Mode local : conserver les messages en attente sans consommer de données mobiles.
- Mode SMS : ouvrir l'application SMS du téléphone pour que l'utilisateur confirme et envoie le message ; ne pas prétendre envoyer ou lire automatiquement les SMS.
- Prévoir une sélection internationale des indicatifs, pas uniquement le Cameroun.
- Le mode local entre téléphones par Bluetooth/Wi-Fi direct est une ambition du produit et ne doit pas être présenté comme disponible tant qu'il n'est pas implémenté et testé.
- Ne pas promettre une communication satellite ou un relais universel sans infrastructure réellement intégrée.

## 11. Notifications et confidentialité

- Notifications persistantes autant que les API et le système d'exploitation le permettent, avec suppression par l'utilisateur.
- Notifications de messages entrants, appels et événements pertinents ; éviter les doublons.
- Paramètres de confidentialité pour accusés de lecture et présence.
- Blocage et signalement des contacts.
- Respecter les permissions du navigateur et les limites des notifications Web/PWA sur Android.

## 12. Paiements et abonnements

Moyens de paiement à prévoir :
- MTN Mobile Money
- Orange Money
- Cartes bancaires et cartes virtuelles compatibles
- Visa, Mastercard et American Express lorsque le prestataire les prend en charge
- PayPal

Offres Extra et Ultra à définir et à afficher clairement, sans réintroduire la fonction de connexion mémorisée. Les quotas et prix doivent rester configurables et cohérents avec les décisions les plus récentes du propriétaire du produit.

Les paiements doivent être confirmés par un prestataire et un webhook vérifié côté serveur. Ne jamais activer un abonnement sur la seule base d'une capture d'écran ou d'une réponse client. Les recettes ne peuvent être transférées vers une carte virtuelle que si le prestataire de paiement et l'émetteur de cette carte autorisent effectivement ce versement ; ne pas garantir cette destination sans intégration et vérification.

## 13. Qualité, sécurité et déploiement

- Préserver les fonctions existantes lors des modifications.
- Vérifier les routes API, validations, migrations SQL, permissions et isolation des profils.
- Tester les migrations sur une base PostgreSQL jetable et confirmer leur idempotence.
- Exécuter les tests produit, la validation Docker Compose et la construction de l'image de production.
- Vérifier les fonctionnalités sur deux appareils Android et plusieurs comptes.
- Le dépôt GitHub de référence est `koussakz3-cell/markez-message`, branche de production attendue : `main`.
- Vérifier dans SnapDeploy la branche réellement surveillée, le commit déployé, les journaux de build et l'URL de production. Un commit GitHub ne prouve pas à lui seul que SnapDeploy a terminé le déploiement.
- Après chaque mise à jour, vérifier visuellement les écrans et les interactions sur la version déployée, pas seulement les tests automatisés.

## 14. État de livraison

Ce cahier des charges est une référence consolidée, pas une déclaration que tout est déjà construit. Chaque exigence doit être classée et suivie comme :
- **Livré et vérifié**
- **Présent mais à tester**
- **Partiellement implémenté**
- **À construire**

Toute fonction non testée en production reste non vérifiée.


## 14. Frais des transferts entre utilisateurs

- Le barème s'applique de la même façon à tous les comptes gratuits, avec un taux de base de 5 %.
- Le taux augmente de 0,25 point de pourcentage par tranche complète de 1 000 km entre les pays des deux comptes, calculée à partir de leurs indicatifs téléphoniques vérifiés et des centroïdes nationaux.
- Le taux gratuit est plafonné à 8 %. Le taux et le montant exact des frais sont calculés côté serveur.
- Les comptes Premium et Créateur bénéficient d'une réduction de 25 % sur les frais calculés. Cette réduction ne diminue jamais le montant destiné au destinataire.
- Avant toute confirmation de transfert, l'expéditeur doit voir le montant envoyé, les frais, la réduction éventuelle et le total débité.
- Les pays dont l'indicatif téléphonique ne permet pas d'identifier un pays sans ambiguïté doivent être refusés plutôt que tarifés au hasard.
- Le devis des frais n'est pas un transfert de fonds : ne pas annoncer l'envoi ou le règlement entre utilisateurs comme disponible tant que l'exécution, la conservation sécurisée des fonds, les contrôles et le prestataire de paiement ne sont pas intégrés et testés.
