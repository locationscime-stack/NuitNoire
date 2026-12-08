# 🌙 NuitNoire

Loup-Garou jouable en **réseau local Wi-Fi, sans internet ni cloud**. Chaque joueur rejoint depuis son téléphone ; un appareil héberge le serveur.

## Lancer le serveur (l'hôte)

```bash
npm install
npm start
```

Le terminal affiche l'adresse locale (`http://192.168.x.x:3000`). Partage-la aux joueurs sur le même Wi-Fi, ou mieux : ils scannent un QR code.

## Règles

- **Loups-Garous** : chaque nuit, dévorent un villageois (vote groupé secret).
- **Voyante** : espionne le rôle d'un joueur chaque nuit.
- **Sorcière** : une potion de vie (sauver la victime) et une potion de mort, une seule fois chacune.
- **Chasseur** : à sa mort, élimine un joueur de son choix.
- **Villageois** : survivent et débattent le jour.

Le jour : discussion minutée puis vote d'exclusion à la majorité simple. Égalité de loups et villageois = victoire des loups ; plus aucun loup = victoire du village.

## Stack

- Node.js + `ws` (WebSocket), zéro dépendance externe au runtime
- Client web statique (mobile-first), installable en PWA
- Multi-salons simultanés par code à 4 caractères

## Feuille de route

- [ ] QR code d'invitation (endpoint `/qrcode/:CODE`)
- [ ] Découverte automatique du serveur (mDNS)
- [ ] Rôles supplémentaires (Cupidon, Petite Fille)
- [ ] Historique de partie et statistiques
