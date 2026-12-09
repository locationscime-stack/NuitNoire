# 🌙 NuitNoire

## 🎮 Jouer en ligne

**https://nuitnoire-zm7t.onrender.com**

Jouable depuis n'importe quel téléphone, Wi-Fi ou 4G, sans installation. Le serveur tourne sur Render (offre gratuite) : il s'endort après 15 min d'inactivité, le premier chargement peut donc prendre ~30 s pour le réveiller. L'URL exacte figure aussi dans le dashboard Render du service.

Pour redéployer ou héberger ta propre instance : bouton ci-dessous, compte Render requis. Le fichier `render.yaml` du repo configure tout (branche `main`, `npm install`, `npm start`, chaque push sur `main` redéploie automatiquement).

[![Deploy to Render](https://render.com/images/deploy-button.svg)](https://render.com/deploy?url=https://github.com/locationscime-stack/NuitNoire)

Loup-Garou jouable en **réseau local Wi-Fi, sans internet ni cloud**. Chaque joueur rejoint depuis son téléphone ; un appareil (Mac, PC) héberge le serveur Node. Le repo est public : clone, `npm install`, `npm start`, joue.


## Démarrage (réseau local)

```bash
npm install
npm start
```

Le serveur écoute par défaut sur le port 3000 (modifiable : `PORT=8080 npm start`). Le terminal affiche toutes les adresses locales, du type `http://192.168.x.x:3000`. Les joueurs sur le même Wi-Fi ouvrent cette adresse dans le navigateur de leur téléphone, entrent un pseudo, puis :

- chaque visiteur entre d'abord le **code invité** sur l'écran d'accueil (variable d'env `NN_ACCESS_CODE`, `LOUP` par défaut ; chaîne vide = accès libre) ;
- l'hôte clique **Créer la partie** ; son salon apparaît dans la liste des **parties ouvertes** (code + nombre de joueurs) de l'écran d'entrée ;
- les autres choisissent un salon dans la liste (ou saisissent le code) puis cliquent **Rejoindre** : le créateur **accueille ou refuse** chaque demandeur ;
- les demandes sans réponse expirent au bout de 90 s.

L'hôte règle la durée de discussion (30 à 600 s, 120 par défaut) puis clique **Distribuer les rôles** dès que le salon est complet.

## Déroulé d'une partie

1. **Salon** : constitution de la table, code partagé, diaporama d'ambiance.
2. **Nuit** : narration personnalisée selon ton rôle. Les Loups votent secrètement leur victime, la Voyante espionne, la Sorcière (informée de la victime) peut sauver ou empoisonner. Un garde-fou de 45 s résout la nuit si un rôle ne répond pas. Chaque nuit tire un **événement** aléatoire annoncé à tous : *Nuit calme*, *Pleine lune* (la Sorcière ne peut pas sauver la victime), *Brume épaisse* (la Voyante reçoit une vision floue : deux candidats, un seul vrai rôle), *Bonne garde* (personne ne meurt cette nuit).
3. **Jour** : révélation de la victime, discussion minutée, chat du village ouvert.
4. **Vote** : exclusion à la majorité absolue des votes (égalité ou dispersion = personne), rôle de l'exclu révélé. Suivent **30 s de dernier souffle** : seul le condamné peut parler (canal dédié, ses derniers mots sont lus par tout le village), puis la nuit retombe.
5. **Fin** : victoire du village (plus aucun loup) ou des loups (ils dépassent strictement le nombre de villageois), rôles de tous révélés.

## Rôles

| Rôle | Équipe | Pouvoir |
|---|---|---|
| Loup-Garou | Loups | Dévore une victime chaque nuit (vote groupé secret) |
| Voyante | Village | Découvre le rôle d'un joueur chaque nuit |
| Sorcière | Village | Une potion de vie, une de mort, à usage unique chacune |
| Chasseur | Village | À sa mort (nuit, poison ou vote), élimine un joueur de son choix sous 20 s |
| Villageois | Village | Débat et vote |

## Fonctionnalités

- **4 à 18 joueurs**, ~1 loup pour 4 joueurs (5 loups à 18)
- **Multi-salons simultanés** par code à 4 caractères
- **Écran d'accueil à code invité** : l'accès au jeu est protégé par un code configurable (`NN_ACCESS_CODE`)
- **Liste des salons ouverts** : codes et nombre de joueurs visibles avant de rejoindre, rafraîchie toutes les 5 s
- **Admission par le créateur** : chaque demande d'entrée est approuvée ou refusée par l'hôte du salon
- **Narration guidée** à chaque phase, personnalisée par rôle la nuit
- **Chat du village** le jour ; la nuit, seuls les loups vivants chuchotent entre eux ; les morts lisent sans écrire
- **Illustrations embarquées** en data-URI dans `public/images.js` et `public/images2.js` : diaporama d'accueil/salon, bannière par phase, cartes de rôle Loup-Garou et Sorcière — zéro image à télécharger, fonctionne hors internet
- **Ambiance sonore Web Audio** : nappe nocturne grave + hurlements de loup la nuit ; oiseaux + ruissellement + nappe claire le jour. Bouton 🔇/🔊, désactivé par défaut (les navigateurs exigent une interaction avant tout son)
- **Pseudo et code salon** affichés à côté du rôle
- **Vibrations secrètes** : à la tombée de la nuit, seuls les Loups-Garou vivants reçoivent une vibration (signal muet de se réveiller) ; chaque mort vibre le téléphone des joueurs concernés (API Vibration, Android/compatible)
- **Anti-cache** : en-tête `no-cache` + versionnage des ressources client

## Stack

- Node.js + `ws` (WebSocket pur, seule dépendance)
- Client web statique mobile-first, aucun build, aucun framework
- Poids total des assets : ~420 Ko d'images en data-URI, sons générés à la volée

## Feuille de route

- [ ] QR code d'invitation (endpoint `/qrcode/:CODE`)
- [ ] Découverte automatique du serveur (mDNS)
- [ ] Rôles supplémentaires (Cupidon, Petite Fille, Ancien)
- [ ] Historique de partie et statistiques
- [ ] Fichiers audio réels (boucles d'ambiance)

## Licence

Projet public du compte [locationscime-stack](https://github.com/locationscime-stack). Aucune licence posée pour l'instant : toute réutilisation nécessite l'accord de l'auteur.
