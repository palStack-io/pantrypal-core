#!/usr/bin/env python3
"""pantry harness checker (Ollama qwen3-vl:8b-instruct): check.py briefs.json out/ -> out/checks.json"""
import json,sys,os,base64,urllib.request,re,io
from PIL import Image
OLL="http://127.0.0.1:11434"; MODEL=os.environ.get('VISION','qwen3-vl:8b-instruct')
COMMON=[("Is there any writing, letters, numbers or a logo anywhere in the picture?","no"),
        ("Are there any people, hands or faces?","no"),
        ("Does any object look melted, fused into another object, duplicated by mistake, floating or physically impossible?","no"),
        ("Is this a painted illustration (not a photo, not 3D render)?","yes"),
        ("Is the background a plain light cream colour?","yes")]
def small(p):
    im=Image.open(p).convert('RGB'); im.thumbnail((640,640)); b=io.BytesIO(); im.save(b,'JPEG',quality=85); return base64.b64encode(b.getvalue()).decode()
def ask(img,qs):
    lines="\n".join(f'{i+1}. {q}' for i,(q,_) in enumerate(qs))
    prompt=f"Look carefully at this illustration and answer each question honestly with one word (yes, no, or a number).\n{lines}\nReply in JSON: {{\"answers\": [one string per question], \"problem\": \"the biggest thing wrong with the picture in at most 10 words, or empty\"}}"
    body={"model":MODEL,"stream":False,"format":"json","think":False,"keep_alive":"10m","options":{"temperature":0,"num_ctx":4096,"num_predict":300},"prompt":prompt,"images":[small(img)]}
    r=urllib.request.urlopen(urllib.request.Request(OLL+"/api/generate",json.dumps(body).encode(),{"Content-Type":"application/json"}),timeout=300)
    return json.loads(json.load(r)["response"])
def norm(a):
    a=str(a).strip().lower(); w=re.sub(r'[^a-z0-9]','',a.split()[0] if a else '')
    return {"one":"1","two":"2","three":"3","four":"4"}.get(w,w)
briefs=json.load(open(sys.argv[1])); out=sys.argv[2]; path=f'{out}/checks.json'
res=json.load(open(path)) if os.path.exists(path) else {}
for f in sorted(os.listdir(out)):
    if not f.endswith('.png'): continue
    n=f[:-4]; k=n.rsplit('-s',1)[0]
    if n in res or k not in briefs: continue
    qs=[tuple(x) for x in briefs[k]['checks']]+COMMON
    try: a=ask(f'{out}/{f}',qs)
    except Exception as e: print('ERR',n,e); continue
    ans=[norm(x) for x in a.get('answers',[])]+['']*len(qs)
    bad=[f'{q[:50]} -> {ans[i]}' for i,(q,exp) in enumerate(qs) if ans[i]!=exp]
    res[n]={"pass":not bad,"why":'; '.join(bad),"problem":a.get('problem','')}
    print('PASS' if not bad else 'FAIL',n,res[n]['why'][:140],'|',res[n]['problem'],flush=True)
    json.dump(res,open(path,'w'),indent=1)
urllib.request.urlopen(urllib.request.Request(OLL+"/api/generate",json.dumps({"model":MODEL,"keep_alive":0}).encode(),{"Content-Type":"application/json"}))
