#!/usr/bin/env python3
"""Local image review gallery. Run: python3 tools/image_audit.py"""
from __future__ import annotations
import hashlib, http.server, json, mimetypes, os, re, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIB = ROOT / 'public' / 'library'
SRC = ROOT / 'assets-src'
MANIFEST_PATH = LIB / 'manifest.json'
SELECTION_PATH = ROOT / '.image-review-review.json'
EXTS = {'.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'}

# Read dimensions from file headers; no image-processing packages required.
def dimensions(data: bytes, ext: str) -> tuple[int, int]:
    try:
        if data.startswith(b'\x89PNG'):
            return int.from_bytes(data[16:20], 'big'), int.from_bytes(data[20:24], 'big')
        if data[:3] == b'GIF': return int.from_bytes(data[6:8], 'little'), int.from_bytes(data[8:10], 'little')
        if data[:2] == b'BM': return abs(int.from_bytes(data[18:22], 'little', signed=True)), abs(int.from_bytes(data[22:26], 'little', signed=True))
        if data[:2] == b'\xff\xd8':
            i=2
            while i+4 < len(data):
                if data[i] != 0xff: i+=1; continue
                marker=data[i+1]; length=int.from_bytes(data[i+2:i+4], 'big')
                if marker in (0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf):
                    return int.from_bytes(data[i+7:i+9], 'big'), int.from_bytes(data[i+5:i+7], 'big')
                i += 2 + length
        if data[:4] == b'RIFF' and data[8:12] == b'WEBP':
            kind=data[12:16]
            if kind == b'VP8X': return 1+int.from_bytes(data[24:27],'little'), 1+int.from_bytes(data[27:30],'little')
            if kind == b'VP8L' and data[20] == 0x2f:
                b0,b1,b2,b3=data[21:25]; return 1+(((b1&0x3f)<<8)|b0), 1+(((b3&0x0f)<<10)|(b2<<2)|((b1&0xc0)>>6))
            if kind == b'VP8 ' and data[23:26] == b'\x9d\x01\x2a': return int.from_bytes(data[26:28],'little')&0x3fff, int.from_bytes(data[28:30],'little')&0x3fff
    except (IndexError, ValueError): pass
    return 0, 0

def description_for(path: Path, record: dict | None) -> str:
    if record:
        tags = ', '.join(record.get('tags', []))
        return record.get('notes') or (f"{record.get('origin','image').capitalize()} {record.get('layer','')} artwork" + (f" · {tags}" if tags else ''))
    parts=path.parts
    if 'keyed' in parts: return 'Keyed cutout / transparent overlay source'
    if 'cutout' in path.name.lower() or 'overlay' in path.name.lower(): return 'Cutout or overlay source (verify transparency)'
    if path.name.lower().startswith(('preview','contact','gallery')): return 'Preview or contact-sheet image'
    return 'Source artwork not currently listed in the app library'

def inventory():
    manifest=json.loads(MANIFEST_PATH.read_text())
    by_file={a['file']:a for a in manifest.get('assets',[])}
    rows=[]
    for base, is_library in ((LIB, True),(SRC,False)):
        for p in sorted(base.rglob('*')):
            if not p.is_file() or p.suffix.lower() not in EXTS: continue
            # Thumbnails and contact-sheet previews are never independent review rows.
            if 'thumbs' in p.parts or p.stem.lower().startswith(('preview-', 'contact-sheet', 'preview-gallery')): continue
            rel=p.relative_to(ROOT).as_posix(); data=p.read_bytes(); w,h=dimensions(data,p.suffix.lower())
            record=by_file.get(p.relative_to(LIB).as_posix()) if is_library else None
            label=(record or {}).get('name') or p.stem.replace('_',' ').replace('-',' ').title()
            linked=[]
            if record and record.get('thumb'):
                linked.append('public/library/'+record['thumb'])
            # Keep an unreferenced sibling thumbnail attached to its full-sized source row too.
            candidate=p.parent/'thumbs'/p.name
            if candidate.is_file():
                cp=candidate.relative_to(ROOT).as_posix()
                if cp not in linked: linked.append(cp)
            rows.append({'id':rel,'path':rel,'name':label,'description':description_for(p,record),'width':w,'height':h,'bytes':len(data),'inLibrary':bool(record),'libraryFile':is_library,'cutout':('keyed' in p.parts or 'cutout' in p.name.lower() or 'overlay' in p.name.lower() or (record or {}).get('alpha',False)),'style':(record or {}).get('style','—'),'layer':(record or {}).get('layer','source'),'category':(record or {}).get('category','—'),'hash':hashlib.sha1(data).hexdigest()[:12],'thumbnailPaths':linked})
    return rows

PAGE = r'''<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Image Library Review</title><style>
:root{color-scheme:dark;--bg:#0d1420;--panel:#151f2e;--line:#29384c;--muted:#9babc0;--text:#edf3fa;--blue:#66b4ff;--gold:#f0c66a;--red:#ff9c94}*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,sans-serif}header{padding:24px clamp(16px,4vw,54px) 14px;border-bottom:1px solid var(--line);background:#111a28}h1{font-size:26px;margin:0 0 5px}header p{margin:0;color:var(--muted)}main{padding:18px clamp(12px,3vw,40px)}.toolbar{display:flex;gap:10px;flex-wrap:wrap;align-items:center;background:var(--panel);border:1px solid var(--line);padding:12px;border-radius:12px;margin-bottom:12px}.toolbar input,.toolbar select{background:#0e1724;color:var(--text);border:1px solid var(--line);padding:9px 11px;border-radius:8px}.toolbar input[type=search]{min-width:240px;flex:1}button{background:#1e4162;color:#fff;border:1px solid #37648c;border-radius:8px;padding:9px 13px;font-weight:650;cursor:pointer}button.secondary{background:#202b3a;border-color:var(--line)}button:hover{filter:brightness(1.2)}.count{color:var(--muted);margin-left:auto}.tablewrap{overflow:auto;border:1px solid var(--line);border-radius:11px}table{width:100%;table-layout:fixed;border-collapse:collapse}th{position:sticky;top:0;background:#1a2637;color:#b9c8db;text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;z-index:1}td,th{padding:7px;border-bottom:1px solid var(--line);vertical-align:middle;overflow-wrap:anywhere}th:nth-child(1){width:13%}th:nth-child(2){width:24%}th:nth-child(3){width:25%}th:nth-child(4){width:13%}th:nth-child(5){width:9%}th:nth-child(6){width:8%}th:nth-child(7){width:8%}tbody tr:hover{background:#172536}.thumb{width:100%;height:74px;object-fit:contain;background-color:#f1f3f6;background-image:linear-gradient(45deg,#dfe4ea 25%,transparent 25%),linear-gradient(-45deg,#dfe4ea 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#dfe4ea 75%),linear-gradient(-45deg,transparent 75%,#dfe4ea 75%);background-size:16px 16px;background-position:0 0,0 8px,8px -8px,-8px 0;border-radius:5px;cursor:zoom-in}.name{font-weight:650}.path{font:11px ui-monospace,monospace;color:var(--muted);overflow-wrap:anywhere;max-width:310px}.badge{display:inline-block;padding:3px 7px;border-radius:99px;background:#1d3c32;color:#a8e5c1;font-size:11px}.badge.out{background:#3a2d1c;color:#f2d49a}.badge.cut{background:#293656;color:#b8d5ff}.size{white-space:nowrap}.mark{accent-color:#ef7670;width:18px;height:18px}.selection{color:var(--red);font-weight:650}.help{color:var(--muted);font-size:12px;margin:8px 2px}.empty{text-align:center;color:var(--muted);padding:40px}dialog{border:1px solid var(--line);border-radius:12px;background:var(--panel);color:var(--text);max-width:90vw}dialog img{max-width:84vw;max-height:75vh;object-fit:contain}dialog button{display:block;margin:8px auto}
</style></head><body><header><h1>Image Library Review</h1><p>Review app-library artwork and source images—including keyed cutouts and overlays—before deciding what to remove. Nothing is deleted by this review page.</p></header><main><div class="toolbar"><input id="search" type="search" placeholder="Search name, description, or path"><select id="scope"><option value="all">All images</option><option value="app">In app library</option><option value="source">Source / not in app</option><option value="cutout">Cutouts & overlays</option></select><select id="sort"><option value="name">Sort: name</option><option value="resolution">Sort: largest resolution</option><option value="size">Sort: file size</option><option value="status">Sort: library status</option></select><button class="secondary" id="allVisible">Select visible</button><button class="secondary" id="none">Clear selection</button><button id="export">Save &amp; export selected removal list</button><span class="count" id="count">Loading…</span></div><div class="help">Tick the images you want DELETED from the app library. Linked thumbnails will be included with their full-size image. Click the export button to save the full review table in the workspace and download a JSON removal list you can attach in chat. Saving does not delete anything.</div><div class="tablewrap"><table><thead><tr><th>Preview</th><th>Name / file</th><th>Description / tags</th><th>Resolution</th><th>File size</th><th>App library</th><th>Mark delete</th></tr></thead><tbody id="rows"><tr><td colspan="7" class="empty">Reading image inventory…</td></tr></tbody></table></div></main><dialog id="zoom"><img><button>Close</button></dialog><script>
let images=[],marked=new Set();const $=id=>document.getElementById(id),fmt=n=>n.toLocaleString(),bytes=n=>n>=1048576?(n/1048576).toFixed(2)+' MB':(n/1024).toFixed(1)+' KB';
Promise.all([fetch('/api/images').then(r=>r.json()),fetch('/api/review').then(r=>r.json())]).then(([data,saved])=>{images=data;marked=new Set(saved.removePaths||[]);render()}).catch(e=>{$('rows').innerHTML='<tr><td colspan="7" class="empty">Could not load inventory: '+e+'</td></tr>'});
function visible(){let q=$('search').value.toLowerCase(),scope=$('scope').value;let a=images.filter(x=>(!q||(x.name+' '+x.description+' '+x.path).toLowerCase().includes(q))&&(scope==='all'||scope==='app'&&x.inLibrary||scope==='source'&&!x.inLibrary||scope==='cutout'&&x.cutout));let sort=$('sort').value;a.sort((x,y)=>sort==='resolution'?y.width*y.height-x.width*x.height:sort==='size'?y.bytes-x.bytes:sort==='status'?Number(y.inLibrary)-Number(x.inLibrary):x.name.localeCompare(y.name));return a}
function render(){let a=visible();$('count').textContent=`${fmt(a.length)} shown / ${fmt(images.length)} images · ${marked.size} marked`;if(!a.length){$('rows').innerHTML='<tr><td colspan="7" class="empty">No matching images.</td></tr>';return} $('rows').innerHTML=a.map(x=>`<tr><td><img class="thumb" loading="lazy" src="/image?path=${encodeURIComponent(x.path)}" alt="${esc(x.name)}" data-path="${esc(x.path)}"></td><td><div class="name">${esc(x.name)}</div><div class="path">${esc(x.path)}</div>${x.cutout?'<span class="badge cut">cutout / alpha</span>':''}</td><td>${esc(x.description)}<div class="path">${esc(x.style)} · ${esc(x.layer)} · ${esc(x.category)}</div>${x.thumbnailPaths.length?`<div class="path">${x.thumbnailPaths.length} linked thumbnail${x.thumbnailPaths.length===1?'':'s'}</div>`:''}</td><td class="size">${x.width&&x.height?`${fmt(x.width)} × ${fmt(x.height)} px`:'Unknown'}</td><td class="size">${bytes(x.bytes)}</td><td>${x.inLibrary?'<span class="badge">In app</span>':'<span class="badge out">Not in app</span>'}</td><td><label><input class="mark" type="checkbox" data-id="${esc(x.id)}" ${marked.has(x.id)?'checked':''}> <span class="selection">${marked.has(x.id)?'Delete':'Keep'}</span></label></td></tr>`).join('');$('rows').querySelectorAll('.mark').forEach(c=>c.onchange=()=>{c.checked?marked.add(c.dataset.id):marked.delete(c.dataset.id);render()});$('rows').querySelectorAll('.thumb').forEach(im=>im.onclick=()=>{let d=$('zoom');d.querySelector('img').src=im.src;d.showModal()})}
function esc(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
['search','scope','sort'].forEach(id=>$(id).oninput=render);$('allVisible').onclick=()=>{visible().forEach(x=>marked.add(x.id));render()};$('none').onclick=()=>{marked.clear();render()};$('export').onclick=async()=>{let rows=images.map(x=>({...x,markedForDeletion:marked.has(x.id)}));let payload={imageCount:rows.length,removalCount:marked.size,removeItems:rows.filter(x=>x.markedForDeletion),images:rows,removePaths:[...marked]};let response=await fetch('/api/review',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});if(!response.ok){alert('Could not save review: '+await response.text());return}let result=await response.json();let blob=new Blob([JSON.stringify(payload,null,2)],{type:'application/json'});let url=URL.createObjectURL(blob);let a=document.createElement('a');a.href=url;a.download='image-removal-review.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);alert(`Saved full table (${result.count} images) and downloaded ${result.markedForDeletion} selected removal entries. Nothing was deleted.`)};$('zoom').querySelector('button').onclick=()=> $('zoom').close();
</script></body></html>'''

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        parsed=urllib.parse.urlparse(self.path)
        if parsed.path=='/': body=PAGE.encode(); typ='text/html; charset=utf-8'
        elif parsed.path=='/api/images': body=json.dumps(inventory(),ensure_ascii=False).encode();typ='application/json; charset=utf-8'
        elif parsed.path=='/api/review':
            body=(SELECTION_PATH.read_bytes() if SELECTION_PATH.exists() else b'{"images":[],"removePaths":[]}');typ='application/json; charset=utf-8'
        elif parsed.path=='/image':
            raw=urllib.parse.parse_qs(parsed.query).get('path',[''])[0]
            candidate=(ROOT/raw).resolve()
            if not candidate.is_relative_to(ROOT) or not candidate.is_file() or candidate.suffix.lower() not in EXTS:
                self.send_error(404);return
            body=candidate.read_bytes();typ=mimetypes.guess_type(candidate.name)[0] or 'application/octet-stream'
        else: self.send_error(404);return
        self.send_response(200);self.send_header('Content-Type',typ);self.send_header('Content-Length',str(len(body)));self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
    def do_POST(self):
        if urllib.parse.urlparse(self.path).path!='/api/review': self.send_error(404);return
        try:
            payload=json.loads(self.rfile.read(int(self.headers.get('Content-Length','0'))))
            rows=payload.get('images',[]); paths=payload.get('removePaths',[])
            valid={x['id'] for x in inventory()}
            if (not isinstance(rows,list) or not isinstance(paths,list)
                or any(not isinstance(p,str) or p not in valid for p in paths)
                or any(not isinstance(x,dict) or x.get('id') not in valid for x in rows)):
                self.send_error(400,'Review contains unknown image paths');return
            unique=list(dict.fromkeys(paths))
            saved={'images':rows,'removePaths':unique}
            SELECTION_PATH.write_text(json.dumps(saved,indent=2,ensure_ascii=False)+'\n')
            body=json.dumps({'count':len(rows),'markedForDeletion':len(unique)}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        except (ValueError,TypeError,KeyError): self.send_error(400,'Invalid review selection')
    def log_message(self,fmt,*args): print('%s - %s'%(self.address_string(),fmt%args))

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description='Browse every image in assets-src and public/library')
    parser.add_argument('--host',default='0.0.0.0');parser.add_argument('--port',type=int,default=8765);args=parser.parse_args()
    with http.server.ThreadingHTTPServer((args.host,args.port),Handler) as server:
        print(f'Image review gallery: http://{args.host}:{args.port}/ (Ctrl+C to stop)')
        server.serve_forever()
