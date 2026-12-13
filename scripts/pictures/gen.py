"""Render pantry item pictures through the local ComfyUI (FLUX.2 klein 4B distilled, 4 steps).
Usage: python3 gen.py items.json out_dir   (items.json: [{"key","prompt","seed"}])"""
import json, sys, time, urllib.request, urllib.parse, os
API = "http://127.0.0.1:8188"
items = json.load(open(sys.argv[1])); out = sys.argv[2]; os.makedirs(out, exist_ok=True)
def post(path, body):
    r = urllib.request.Request(API + path, data=json.dumps(body).encode(), headers={"Content-Type": "application/json"})
    return json.load(urllib.request.urlopen(r))
def graph(prompt, seed, prefix, w=1024, h=1024):
    return {
     "70": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux-2-klein-4b.safetensors", "weight_dtype": "default"}},
     "71": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b_fp4_flux2.safetensors", "type": "flux2", "device": "default"}},
     "72": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}},
     "74": {"class_type": "CLIPTextEncode", "inputs": {"text": prompt, "clip": ["71", 0]}},
     "76": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["74", 0]}},
     "63": {"class_type": "CFGGuider", "inputs": {"model": ["70", 0], "positive": ["74", 0], "negative": ["76", 0], "cfg": 1}},
     "61": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
     "62": {"class_type": "Flux2Scheduler", "inputs": {"steps": 4, "width": w, "height": h}},
     "66": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": w, "height": h, "batch_size": 1}},
     "73": {"class_type": "RandomNoise", "inputs": {"noise_seed": seed}},
     "64": {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["73", 0], "guider": ["63", 0], "sampler": ["61", 0], "sigmas": ["62", 0], "latent_image": ["66", 0]}},
     "65": {"class_type": "VAEDecode", "inputs": {"samples": ["64", 0], "vae": ["72", 0]}},
     "9": {"class_type": "SaveImage", "inputs": {"images": ["65", 0], "filename_prefix": prefix}},
    }
for it in items:
    dest = os.path.join(out, it["key"] + ".png")
    if os.path.exists(dest): continue
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    t = time.time()
    pid = post("/prompt", {"prompt": graph(it["prompt"], it.get("seed", 7), "pantry/" + it["key"])})["prompt_id"]
    while True:
        h = json.load(urllib.request.urlopen(f"{API}/history/{pid}"))
        if pid in h:
            st = h[pid].get("status", {})
            if st.get("status_str") == "error": print("ERROR", it["key"], json.dumps(st)[:400]); break
            for o in h[pid]["outputs"].values():
                for im in o.get("images", []):
                    q = urllib.parse.urlencode({"filename": im["filename"], "subfolder": im["subfolder"], "type": "output"}); data = urllib.request.urlopen(API + "/view?" + q).read()
                    open(dest, "wb").write(data)
            print("ok", it["key"], round(time.time() - t, 1), "s", flush=True); break
        time.sleep(0.5)
