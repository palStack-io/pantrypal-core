#!/usr/bin/env python3
"""pantry picture harness render: gouache STYLE from pantrypal premium scripts/pictures/gouache_gen.py, 8 seeds each.
usage: render.py briefs.json outdir [key ...]  -> outdir/<key>-s<seed>.png (resumable)"""
import json, sys, os, time, urllib.request, shutil, glob
briefs, out = json.load(open(sys.argv[1])), sys.argv[2]; only=set(sys.argv[3:])
os.makedirs(out, exist_ok=True)
API = "http://127.0.0.1:8188"; SEEDS=[11,23,37,51,7,19,42,77]
STYLE = ("Flat gouache illustration of {s}, simple rounded shapes, visible paper grain and dry brush texture, no outlines, "
         "a soft flat shadow in warm amber. Plain matte warm cream background #FAF6F0. Cosy mid-century cookbook illustration. "
         "Natural, true-to-life food colours. Single subject centred with generous empty space around it. "
         "No text, no letters, no logos, no labels.")
def wf(text, prefix, seed):
    return {"70": {"class_type": "UNETLoader", "inputs": {"unet_name": "flux-2-klein-4b.safetensors", "weight_dtype": "default"}},
      "71": {"class_type": "CLIPLoader", "inputs": {"clip_name": "qwen_3_4b_fp4_flux2.safetensors", "type": "flux2", "device": "default"}},
      "72": {"class_type": "VAELoader", "inputs": {"vae_name": "flux2-vae.safetensors"}},
      "74": {"class_type": "CLIPTextEncode", "inputs": {"text": text, "clip": ["71", 0]}},
      "76": {"class_type": "ConditioningZeroOut", "inputs": {"conditioning": ["74", 0]}},
      "63": {"class_type": "CFGGuider", "inputs": {"model": ["70", 0], "positive": ["74", 0], "negative": ["76", 0], "cfg": 1.0}},
      "61": {"class_type": "KSamplerSelect", "inputs": {"sampler_name": "euler"}},
      "62": {"class_type": "Flux2Scheduler", "inputs": {"steps": 4, "width": 1024, "height": 1024}},
      "66": {"class_type": "EmptyFlux2LatentImage", "inputs": {"width": 1024, "height": 1024, "batch_size": 1}},
      "73": {"class_type": "RandomNoise", "inputs": {"noise_seed": seed}},
      "64": {"class_type": "SamplerCustomAdvanced", "inputs": {"noise": ["73", 0], "guider": ["63", 0], "sampler": ["61", 0], "sigmas": ["62", 0], "latent_image": ["66", 0]}},
      "65": {"class_type": "VAEDecode", "inputs": {"samples": ["64", 0], "vae": ["72", 0]}},
      "9": {"class_type": "SaveImage", "inputs": {"images": ["65", 0], "filename_prefix": prefix}}}
comfy_out = os.path.expanduser("~/ComfyUI/output")
for k, b in briefs.items():
    if only and k not in only: continue
    for seed in b.get("seeds", SEEDS):
        dst = f"{out}/{k}-s{seed}.png"
        if os.path.exists(dst): continue
        prefix = f"pantry/team-review/{k}-s{seed}"
        body = json.dumps({"prompt": wf(STYLE.format(s=b["subject"]), prefix, seed)}).encode()
        pid = json.load(urllib.request.urlopen(urllib.request.Request(API + "/prompt", body, {"Content-Type": "application/json"})))["prompt_id"]
        while True:
            h = json.load(urllib.request.urlopen(f"{API}/history/{pid}"))
            if pid in h and h[pid].get("status", {}).get("completed"): break
            if pid in h and h[pid].get("status", {}).get("status_str") == "error": print("ERROR", k, seed, flush=True); break
            time.sleep(0.5)
        files = sorted(glob.glob(f"{comfy_out}/{prefix}_*.png"))
        if files: shutil.copy(files[-1], dst); print("ok", k, seed, flush=True)
