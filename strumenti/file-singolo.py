#!/usr/bin/env python3
"""Crea una versione in UN SOLO FILE .html di un calendario (motore, stile,
font, contenuti, foto e audio incorporati). Utile come riserva o per provarlo
offline. La versione consigliata resta il link pubblicato su GitHub Pages:
il file singolo non si installa come app e non riceve aggiornamenti.

Uso (dalla cartella principale del sito):
    python3 strumenti/file-singolo.py mamma
    python3 strumenti/file-singolo.py mamma --anteprima   # tutto sbloccato, nulla salvato
    python3 strumenti/file-singolo.py martina-spjh --contenuti ../sorgenti/martina.js --anteprima
Il risultato finisce in dist/.
"""
import base64, mimetypes, re, sys
from pathlib import Path

RADICE = Path(__file__).resolve().parent.parent
MIME = {'.woff2': 'font/woff2', '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
        '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.mp4': 'video/mp4'}


def data_uri(percorso: Path) -> str:
    tipo = MIME.get(percorso.suffix.lower()) or mimetypes.guess_type(percorso.name)[0] or 'application/octet-stream'
    return f'data:{tipo};base64,' + base64.b64encode(percorso.read_bytes()).decode()


def sicuro(js: str) -> str:
    return js.replace('</script', '<\\/script')


def main():
    args = sys.argv[1:]
    sorgente = None
    if '--contenuti' in args:
        i = args.index('--contenuti'); sorgente = Path(args[i + 1]).resolve(); del args[i:i + 2]
    argomenti = [a for a in args if not a.startswith('--')]
    if not argomenti:
        sys.exit(__doc__)
    cartella = RADICE / argomenti[0]
    anteprima = '--anteprima' in sys.argv
    html = (cartella / 'index.html').read_text(encoding='utf-8')

    mot = cartella / 'motore' if (cartella / 'motore').is_dir() else RADICE / 'motore'
    css = (mot / 'stile.css').read_text(encoding='utf-8')
    css = re.sub(r'url\("font/([^"]+)"\)', lambda m: f'url("{data_uri(mot / "font" / m.group(1))}")', css)

    contenuti = (sorgente or cartella / 'contenuti.js').read_text(encoding='utf-8')
    def incorpora(m):
        p = cartella / m.group(2)
        return f'{m.group(1)}{data_uri(p)}{m.group(1)}' if p.is_file() else m.group(0)
    contenuti = re.sub(r'(["\'])((?:foto|audio|video|immagini)/[^"\']+)\1', incorpora, contenuti)

    motore = (mot / 'motore.js').read_text(encoding='utf-8')
    bandiere = 'window.AVVENTO_SINGOLO=true;' + ('window.AVVENTO_ANTEPRIMA=true;' if anteprima else '')

    html = re.sub(r'\s*<link rel="(manifest|preload)"[^>]*>', '', html)
    icona = cartella / 'icone' / 'apple-touch-icon.png'
    html = re.sub(r'<link rel="(apple-touch-icon|icon)"[^>]*>', lambda m: f'<link rel="{m.group(1)}" href="{data_uri(icona)}">', html)
    html = re.sub(r'<link rel="stylesheet" href="(?:\.\./)?motore/stile\.css">', lambda m: f'<style>\n{css}\n</style>', html)
    html = html.replace('<script src="contenuti.js"></script>', f'<script>\n{sicuro(contenuti)}\n</script>')
    html = re.sub(r'<script src="(?:\.\./)?motore/motore\.js"></script>', lambda m: f'<script>{bandiere}\n{sicuro(motore)}\n</script>', html)

    uscita = RADICE / 'dist'
    uscita.mkdir(exist_ok=True)
    nome = f'{(cartella.name if cartella != RADICE else "calendario").split("-")[0]}-{"anteprima" if anteprima else "singolo"}.html'
    (uscita / nome).write_text(html, encoding='utf-8')
    print(f'Creato dist/{nome} ({(uscita / nome).stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
