# Setbook

Review missing Magic cards one set at a time. Open **Collection & backup** to import a Moxfield collection CSV on your device. Choose a set and view, or review the entire backlog. Swipe right to like, left to pass, or use the buttons. Skip keeps a card available. Undo returns to your previous card during the current review session.

**Copy liked cards** copies the selected set’s complete entry. Replace that entry inside the saved discovery task’s `reviewed_set_likes` object. Likes from the entire backlog use the earliest paper set (alphabetical set code breaks simultaneous-release ties). A decision follows the Oracle ID across printings. A newer CSV replaces ownership and preserves decisions. Download a progress backup to transfer between devices or before clearing browser storage.

## Deploy

Use a public repository with a `main` branch. In Settings → Pages select **GitHub Actions**. The Pages workflow builds the public Scryfall catalog on pushes to main, weekly, and on manual dispatch. Only the contents of `public/` are deployed. The app stores collection IDs, decisions, and positions in IndexedDB. The only external requests from the reviewer are for the current card’s image from Scryfall.

## Local build

Use Python 3.12 and Node 20 or later.

```sh
python -m pip install ijson==3.4.0.post0
python -m unittest discover -s tests
node --test tests/*.test.mjs
python scripts/catalog.py
python -m http.server 3000 --directory public
```

Card data and images are supplied by Scryfall. Setbook is an unofficial fan project, unaffiliated with Scryfall or Wizards of the Coast.
