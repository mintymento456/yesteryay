# Downloads public test photos (COCO) and dates them, for the simulator test. 40 are from the trip, 5 are from before it.
import io, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
IDS = [int(x) for x in "353027 163611 424349 267191 545826 405972 30494 389933 224200 79837 181421 148730 344614 481404 247806 327780 495448 98633 356261 166747 12748 163746 312489 209972 171757 389197 156292 63047 132587 449909 121591 125472 1268 5001 194471 200961 130386 132375 200152 222735 155341 363188 467315 417779 158744".split()]
def get(n_id):
    n, i = n_id
    b = urllib.request.urlopen(f'https://s3.amazonaws.com/images.cocodataset.org/val2017/{i:012d}.jpg', timeout=60).read()
    im = Image.open(io.BytesIO(b)).convert('RGB'); im = im.resize((im.width * 4, im.height * 4))
    when = f'2026:06:{4 + n // 9:02d} {10 + n % 9:02d}:20:00' if n < 40 else f'2026:05:{n - 30:02d} 12:00:00'
    ex = Image.Exif(); ex[306] = when; ex.get_ifd(0x8769)[36867] = when; ex.get_ifd(0x8769)[36868] = when
    im.save(f'{sys.argv[1]}/{n:03d}.jpg', exif=ex, quality=88)
with ThreadPoolExecutor(8) as pool: list(pool.map(get, enumerate(IDS)))
