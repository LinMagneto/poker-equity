"""Offline training for the small card-index classifier. macOS, Pillow + NumPy.
Run from repository root. No photos, network, or user data needed.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import numpy as np

rng = np.random.default_rng(39)
root = Path('/System/Library/Fonts/Supplemental')
ranks = '2 3 4 5 6 7 8 9 10 J Q K A'.split()
suits = list('♠♥♣♦')
fonts = ['Arial', 'Arial Bold', 'Arial Narrow', 'Arial Narrow Bold',
         'Arial Black', 'Tahoma', 'Tahoma Bold', 'Times New Roman',
         'Times New Roman Bold', 'Georgia Bold', 'Georgia', 'Verdana',
         'Verdana Bold', 'Trebuchet MS Bold', 'Courier New Bold', 'Impact',
         'Baskerville', 'Rockwell', 'DIN Condensed Bold', 'Futura', 'GillSans']


def glyph(path, text):
    font = ImageFont.truetype(str(path), 84)
    im = Image.new('L', (230, 150))
    ImageDraw.Draw(im).text((10, 5), text, font=font, fill=255)
    return im.crop(im.getbbox())


def variants(text):
    if text in suits:
        for path in ['Arial Unicode.ttf', 'Times New Roman.ttf', 'Arial.ttf',
                     '../Apple Symbols.ttf', 'Verdana.ttf', 'Tahoma.ttf']:
            f = root / path
            if len({glyph(f, s).tobytes() for s in suits}) == 4:
                yield glyph(f, text)
    else:
        for name in fonts:
            for path in root.glob(name+'.tt[fc]'):
                yield glyph(path, text)
                if text == '10':
                    yield glyph(path, 'T')


def sample(base):
    # Match the scanner's tight bounding box and area resampling.
    im = base.resize((54, 70))
    k = rng.uniform(-.135, .135)
    v = rng.uniform(-.09, .09)
    im = im.transform((86, 96), Image.Transform.AFFINE,
                      (1, k, -16-48*k, v, 1, -13-43*v), Image.Resampling.BILINEAR)
    if rng.random() < .65:
        im = im.filter(rng.choice([ImageFilter.MinFilter(3), ImageFilter.MaxFilter(3),
                                   ImageFilter.MaxFilter(5)]))
    w, h = rng.integers([12, 17], [49, 58])
    im = im.resize((w, h)).filter(ImageFilter.GaussianBlur(rng.uniform(0, 1.05)))
    mask = (np.asarray(im) > rng.integers(68, 182)).astype('uint8')
    if not mask.any():
        return sample(base)
    im = Image.fromarray(mask * 255)
    return np.asarray(im.crop(im.getbbox()).resize((16,20),Image.Resampling.BOX)).ravel()


x, y = [], []
for i, text in enumerate(ranks + suits):
    bases = list(variants(text))
    print(text, len(bases), flush=True)
    for _ in range(1100):
        x.append(sample(bases[rng.integers(len(bases))]))
        y.append(i)

X = np.array(x, dtype='f') / 255
Y = np.eye(17, dtype='f')[y]
def layer(n,m):
    return rng.normal(0, (2/n)**.5, (n,m)).astype('f')

a,b,c,d = params = [layer(320,96), np.zeros(96,'f'), layer(96,17), np.zeros(17,'f')]
mom = [np.zeros_like(p) for p in params]
var = [np.zeros_like(p) for p in params]
test, ids = np.split(rng.permutation(len(X)), [1200])
for epoch in range(36):
    rng.shuffle(ids)
    for idx in np.array_split(ids, 100):
        u = X[idx]
        h = np.maximum(0, u @ a+b)
        z = h @ c+d
        e = np.exp(z-z.max(axis=1, keepdims=True))
        g = (e/e.sum(axis=1,keepdims=True)-Y[idx])/len(idx)
        dh = (g @ c.T)*(h>0)
        for p, m, v, grad in zip(params,mom,var,[u.T@dh,dh.sum(0),h.T@g,g.sum(0)]):
            m[:] = .9*m+.1*grad
            v[:] = .999*v+.001*grad**2
            p -= (.002 if epoch<25 else .0005)*m/(np.sqrt(v)+1e-7)
    if epoch%5 == 0:
        score = np.maximum(0, X[test] @ a+b) @ c+d
        print('Synthetic validation',epoch,np.mean(score.argmax(1)==Y[test].argmax(1)),flush=True)
with open('src/scanner/glyph.bin','wb') as f:
    for p in params:
        f.write(p.astype('<f4').tobytes())
