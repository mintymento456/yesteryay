# Lays the test screenshots side by side in one picture.
import json, sys
from PIL import Image
out = sys.argv[1]; shots = [(a['suggestedHumanReadableName'], a['exportedFileName']) for t in json.load(open(out + '/manifest.json')) for a in t['attachments']]
ims = [(n, Image.open(f'{out}/{f}').convert('RGB')) for n, f in shots if f.endswith(('.png', '.jpg', '.jpeg'))]
print([n for n, _ in ims]); W = 400; H = max(i.height * W // i.width for _, i in ims)
sheet = Image.new('RGB', ((W + 10) * 5, (H + 10) * ((len(ims) + 4) // 5)), '#888')
for k, (_, i) in enumerate(ims): sheet.paste(i.resize((W, i.height * W // i.width)), (k % 5 * (W + 10), k // 5 * (H + 10)))
sheet.save(out + '/sheet.jpg', quality=70)
