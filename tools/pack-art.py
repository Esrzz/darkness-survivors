"""Versiones livianas de los dibujos pesados, sin perder calidad (WebP sin pérdida).

- Personajes: cada atlas (`public/game/*-cartoon.png` y su máscara `*-pelo.png`) trae 8 filas, una por color, y se usa una
  sola a la vez: cada fila queda en `public/game/filas/<atlas>-<fila>.webp`.
- Las demás hojas grandes: al lado del PNG, con el mismo nombre y `.webp`.

Correrlo al agregar o cambiar un personaje:  python tools/pack-art.py
(si falta una fila, el juego usa el PNG entero)
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

GAME = Path(__file__).resolve().parent.parent / 'public' / 'game'
ROW = 124
SHEETS = ['kunai.png', 'sepulturero.png', 'rey-esqueleto.png', 'arbol-maldito.png', 'cazador-maldito.png', 'zombie-cartoon.png', 'esqueleto.png', 'raven.png', 'ghost.png', 'antorcha/fuego.png', 'antorcha/fuego-averno.png']


def save(image, out):
    out.parent.mkdir(exist_ok=True)
    image.convert('RGBA').save(out, lossless=True, quality=80, method=5, exact=True)


def rows(path):
    atlas = Image.open(path)
    for i in range(atlas.height // ROW):
        save(atlas.crop((0, i * ROW, atlas.width, (i + 1) * ROW)), GAME / 'filas' / f'{path.stem}-{i}.webp')
    return path.name


def sheet(path):
    save(Image.open(path), path.with_suffix('.webp'))
    return path.name


if __name__ == '__main__':
    atlases = [p for p in GAME.glob('*.png') if p.stem.endswith('-pelo') or (p.stem.endswith('-cartoon') and Image.open(p).size == (1000, ROW * 8))]
    with ProcessPoolExecutor(6) as pool:
        done = [*pool.map(rows, atlases), *pool.map(sheet, [GAME / s for s in SHEETS])]
    print(len(done), 'listos')
