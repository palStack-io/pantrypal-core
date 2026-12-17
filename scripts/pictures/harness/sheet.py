#!/usr/bin/env python3
"""sheet.py out sheets/ : one 4x2 sheet per item, seed + check verdict under each"""
import json,os,sys,glob
from PIL import Image,ImageDraw
out,dst=sys.argv[1],sys.argv[2]; os.makedirs(dst,exist_ok=True)
chk=json.load(open(f'{out}/checks.json')) if os.path.exists(f'{out}/checks.json') else {}
keys=sorted({f.rsplit('-s',1)[0] for f in os.listdir(out) if f.endswith('.png')})
W=320
for k in keys:
    fs=sorted(glob.glob(f'{out}/{k}-s*.png'),key=lambda f:int(f.rsplit('-s',1)[1][:-4]))
    sh=Image.new('RGB',(W*4,(W+40)*2),'white'); d=ImageDraw.Draw(sh)
    for i,f in enumerate(fs[:8]):
        n=os.path.basename(f)[:-4]; x,y=(i%4)*W,(i//4)*(W+40)
        sh.paste(Image.open(f).convert('RGB').resize((W,W)),(x,y))
        c=chk.get(n); v='?' if not c else ('PASS' if c['pass'] else 'FAIL '+c['why'][:45])
        d.text((x+4,y+W+4),f"{n.rsplit('-',1)[1]}  {v}",fill='black')
    sh.save(f'{dst}/{k}.jpg',quality=88)
print('ok',len(keys))
