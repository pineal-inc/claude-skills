#!/usr/bin/env python3
"""PDF のページ画像やスクショから、資料に貼る部分を切り出す。

  python3 crop.py grid  <元画像> <保存先.png> [--step 100]            座標の目盛りを重ねた確認用の画像を作る
  python3 crop.py cut   <元画像> <x0> <y0> <x1> <y1> <保存先> [--scale 倍率]
                        座標は左上と右下。--scale は確認用より高い解像度の画像から切るときの倍率（既定 1.0）
                        例: 確認用 110dpi で座標を読み、250dpi の画像から切るなら 250/110
  python3 crop.py fit   <元画像> <保存先> [--ratio 1.414] [--width 900]  上端を基準に縦横比をそろえて縮小する（資料のサムネイル）
  python3 crop.py sheet <保存先.png> <画像>...                         一覧画像を作り、まとめて確認する（白地。スライドと同じ地で見る）
  python3 crop.py pick  <画像>... [--top 5]                            白地に載せたとき明るく見えるページを順に並べる
                        PDF の全ページ画像から、縮小して重ねる候補を選ぶときに使う。暗い画面・色地のページは下位になる
"""
import argparse, pathlib
from PIL import Image, ImageDraw

Image.MAX_IMAGE_PIXELS = None


def grid(a):
    im = Image.open(a.src).convert('RGB')
    d = ImageDraw.Draw(im)
    w, h = im.size
    for x in range(0, w, a.step):
        d.line([(x, 0), (x, h)], fill=(255, 0, 0), width=1)
        d.text((x + 2, 2), str(x), fill=(255, 0, 0))
    for y in range(0, h, a.step):
        d.line([(0, y), (w, y)], fill=(0, 0, 255), width=1)
        d.text((2, y + 2), str(y), fill=(0, 0, 255))
    im.save(a.out)
    print('保存:', a.out, im.size)


def cut(a):
    im = Image.open(a.src).convert('RGB')
    box = tuple(round(v * a.scale) for v in (a.x0, a.y0, a.x1, a.y1))
    pathlib.Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    c = im.crop(box)
    c.save(a.out, optimize=True)
    print('保存:', a.out, c.size)


def fit(a):
    im = Image.open(a.src).convert('RGB')
    iw, ih = im.size
    if iw / ih > a.ratio:
        nw = round(ih * a.ratio)
        x = (iw - nw) // 2
        im = im.crop((x, 0, x + nw, ih))
    else:
        im = im.crop((0, 0, iw, round(iw / a.ratio)))
    im = im.resize((a.width, round(a.width / a.ratio)), Image.LANCZOS)
    pathlib.Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    im.save(a.out, optimize=True)
    print('保存:', a.out, im.size)


def sheet(a):
    cell_w, cell_h, pad = 600, 400, 24
    cols = min(4, len(a.images))
    rows = -(-len(a.images) // cols)
    s = Image.new('RGB', (cols * (cell_w + pad), rows * (cell_h + pad + 20)), (255, 255, 255))
    d = ImageDraw.Draw(s)
    for i, f in enumerate(a.images):
        im = Image.open(f).convert('RGB')
        size = im.size
        im.thumbnail((cell_w, cell_h))
        x, y = (i % cols) * (cell_w + pad), (i // cols) * (cell_h + pad + 20)
        d.text((x + 2, y + 2), f'{pathlib.Path(f).name} {size[0]}x{size[1]}', fill=(0, 0, 0))
        s.paste(im, (x, y + 20))
        d.rectangle([x, y + 20, x + im.size[0] - 1, y + 20 + im.size[1] - 1], outline=(180, 180, 180))
    s.save(a.out)
    print('保存:', a.out, s.size)


def measure(path):
    """白地に縮小して置いたときの見え方を数値にする。
    white: 無彩色のほぼ白の画素の割合。薄い色地（ピンク・グレーの面）は白に数えない
    dark:  無彩色の暗い画素の割合。端末画面・黒地の写真があると増え、縮小するとグレーの塊に見える
           紺や赤の帯のような有彩色は数えない（テンプレートの見出し帯で全ページが下がらないように）
    ink:   残りの画素の割合。文字・図・色の帯の量の目安
    """
    im = Image.open(path).convert('RGB')
    im.thumbnail((400, 400))
    px = list(im.getdata())
    n = len(px)
    white = dark = 0
    for r, g, b in px:
        lo, hi = min(r, g, b), max(r, g, b)
        if lo >= 242 and hi - lo <= 6:
            white += 1
        elif hi < 120 and hi - lo <= 24:
            dark += 1
    return white / n, dark / n, 1 - (white + dark) / n


def pick(a):
    rows = []
    for f in a.images:
        white, dark, ink = measure(f)
        # 地が白く、暗い面が少なく、文字や図がそれなりにあるページを上に置く
        score = white - 4 * dark + (0.15 if 0.08 <= ink <= 0.5 else 0)
        rows.append((score, f, white, dark, ink))
    rows.sort(reverse=True)
    print('score  white  dark   ink   file')
    for score, f, white, dark, ink in rows[:a.top]:
        print(f'{score:5.2f}  {white:4.0%}  {dark:4.0%}  {ink:4.0%}  {f}')


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('grid'); p.add_argument('src'); p.add_argument('out'); p.add_argument('--step', type=int, default=100); p.set_defaults(f=grid)
    p = sub.add_parser('cut'); p.add_argument('src')
    for k in ('x0', 'y0', 'x1', 'y1'):
        p.add_argument(k, type=float)
    p.add_argument('out'); p.add_argument('--scale', type=float, default=1.0); p.set_defaults(f=cut)
    p = sub.add_parser('fit'); p.add_argument('src'); p.add_argument('out')
    p.add_argument('--ratio', type=float, default=1.414); p.add_argument('--width', type=int, default=900); p.set_defaults(f=fit)
    p = sub.add_parser('sheet'); p.add_argument('out'); p.add_argument('images', nargs='+'); p.set_defaults(f=sheet)
    p = sub.add_parser('pick'); p.add_argument('images', nargs='+'); p.add_argument('--top', type=int, default=5); p.set_defaults(f=pick)
    a = ap.parse_args()
    a.f(a)


if __name__ == '__main__':
    main()
