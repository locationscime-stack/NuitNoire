# 🌙 NuitNoire

Loup-Garou jouable en **réseau local Wi-Fi, sans internet ni cloud**. Chaque joueur rejoint depuis son téléphone ; un appareil (Mac, PC, box) héberge le serveur.

## Lancer le serveur (l'hôte)

```bash
npm install
npm start
```

Le terminal affiche l'adresse locale (`http://192.168.x.x:3000`). Les joueurs sur le même Wi-Fi ouvrent cette adresse dans leur navigateur, entrent un pseudo, puis rejoignent avec le code à 4 lettres affiché à l'écran de l'hôte.

## Fonctionnalités

- **Parties de 4 à 18 joueurs** (loups automatiquement ~1 pour 4 joueurs)
- **Multi-salons simultanés** par code à 4 caractères
- **Narration guidée** : chaque phase est expliquée, texte personnalisé selon le rôle à la nuit
- **Chat du village** : visible par tous le jour ; la nuit, seuls les loups vivants chuchotent entre eux ; les morts lisent sans écrire
- **Discussion minutée** (durée réglable par l'hôte, 30 à 600 s) puis vote à la majorité
- **Illustrations embarquées** en data-URI : diaporama sur l'accueil et le salon, bannière par phase, cartes de rôle Loup-Garou et Sorcière — aucune image à télécharger, tout fonctionne hors internet
- **Ambiance sonore** générée en Web Audio : nappe nocturne grave + hurlements de loup le jour venu nappe claire ; bouton 🔇/🔊 (les navigateurs exigent un tap avant tout son)

## Rôles

- **Loups-Garous** : chaque nuit, dévorent un villageois (vote groupé secret entre loups).
- **Voyante** : espionne le rôle d'un joueur chaque nuit.
- **Sorcière** : deux potions, une de vie (sauver la victime) et une de mort, une seule fois chacune. Elle découvre la victime des loups avant de décider.
- **Chasseur** : à sa mort, élimine un joueur de son choix.
- **Villageois** : survivent et débattent le jour.

Le jour : discussion minutée puis vote d'exclusion à la majorité simple. Égalité de loups et villageois = victoire des loups ; plus aucun loup = victoire du village. Les rôles de tous sont révélés à la fin.

## Stack

- Node.js + `ws` (WebSocket pur, aucune dépendance externe au runtime)
- Client web statique mobile-first, aucun build
- Illustrations en data-URI, sons en Web Audio : zéro asset à servir
- En-têtes anti-cache + versionnage des ressources

## Feuille de route

- [ ] QR code d'invitation (endpoint `/qrcode/:CODE`)
- [ ] Découverte automatique du serveur (mDNS)
- [ ] Rôles supplémentaires (Cupidon, Petite Fille)
- [ ] Historique de partie et statistiques
- [ ] Musique de vrais fichiers audio (loop ambiances)
