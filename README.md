<p align="center"><img src="assets/logo-512.png" width="110" alt="Logo di LogBuoy"></p>

# LogBuoy · download

Pagina pubblica per scaricare **LogBuoy**, il programma che porta le immersioni del tuo Garmin nel logbook SSI.

**Sito:** https://matteomascia02.github.io/logbuoy-download/

Gli installer sono nella cartella `files/`, **cifrati** (AES-256-GCM): si scaricano dal sito inserendo la
chiave di download della versione, che cambia a ogni versione. Il codice del programma è in un repository privato;
la compilazione pubblica qui in automatico le ultime due versioni (`versions.json`).

## Il sito

- `index.html`, `css/`, `js/`: pagina unica con la discesa in 3D (Three.js) e le ultime due versioni.
- `versions.json` e `files/`: scritti dalla compilazione, non vanno modificati a mano.
- `config.js`: password facoltativa per entrare nella pagina.

Per mettere una password: calcola l'impronta SHA-256 della password e scrivila in `passwordSha256` dentro `config.js`.
Tiene lontani i curiosi, ma non protegge i file nelle Release.

Caratteri: Atkinson Hyperlegible Next (SIL OFL). Grafica 3D: Three.js (MIT).
LogBuoy è un progetto indipendente, non affiliato a Garmin o SSI.

Dopo ogni modifica a CSS o JavaScript aggiorna il numero `?v=` in `index.html`:
GitHub Pages fa tenere i file in cache ai browser per 10 minuti, e il numero nuovo li obbliga a scaricarli subito.
