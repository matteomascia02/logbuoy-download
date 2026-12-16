<p align="center"><img src="assets/logo-512.png" width="110" alt="Logo di LogBuoy"></p>

# LogBuoy · download

Pagina pubblica per scaricare **LogBuoy**, il programma che porta le immersioni del tuo Garmin nel logbook SSI.

**Sito:** https://matteomascia02.github.io/logbuoy-download/

Le versioni si trovano anche in [Releases](../../releases). Il codice del programma è in un repository privato:
qui vengono pubblicati solo gli installer, in automatico a ogni nuova versione.

## Il sito

- `index.html`, `css/`, `js/`: pagina unica con la discesa in 3D (Three.js) e le ultime due versioni lette da GitHub.
- `config.js`: repository da cui leggere le versioni e password facoltativa per la pagina.

Per mettere una password: calcola l'impronta SHA-256 della password e scrivila in `passwordSha256` dentro `config.js`.
Tiene lontani i curiosi, ma non protegge i file nelle Release.

Caratteri: Atkinson Hyperlegible Next (SIL OFL). Grafica 3D: Three.js (MIT).
LogBuoy è un progetto indipendente, non affiliato a Garmin o SSI.

Dopo ogni modifica a CSS o JavaScript aggiorna il numero `?v=` in `index.html`:
GitHub Pages fa tenere i file in cache ai browser per 10 minuti, e il numero nuovo li obbliga a scaricarli subito.
