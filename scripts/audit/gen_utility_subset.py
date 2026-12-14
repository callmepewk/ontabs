# Uso: python3 scripts/audit/gen_utility_subset.py  (lê os dois componentes e grava src/styles/utilities-subset.css)
import re,sys
SRC=['src/components/AlphaTabViewer.tsx','src/components/ComparativeAudioDemonstrator.tsx']
toks=set()
for p in SRC:
    s0=open(p,encoding='utf-8').read()
    for m in re.findall(r'className=\{?[`"]([^`"]*)[`"]',s0):
        toks.update(re.sub(r'\$\{[^}]*\}',' ',m).split())
    for m in re.findall(r"'([a-z0-9:/\.\-\[\]# ]+)'",s0):
        if re.search(r'\b(bg|text|px|py|rounded|border|hover|font|opacity|animate)-',m): toks.update(m.split())
toks=[t for t in toks if t not in ('alpha-tab-viewer-container','alpha-tab-scroll-wrapper','alpha-tab-surface','comparative-audio-demonstrator')]
OUT='src/styles/utilities-subset.css'
pal={'zinc':{'200':'#e4e4e7','300':'#d4d4d8','400':'#a1a1aa','600':'#52525b','700':'#3f3f46','800':'#27272a','900':'#18181b','950':'#09090b'},
'slate':{'300':'#cbd5e1','400':'#94a3b8','500':'#64748b','700':'#334155','800':'#1e293b','900':'#0f172a','950':'#020617'},
'emerald':{'400':'#34d399','500':'#10b981','600':'#059669','700':'#047857','950':'#022c22'},
'red':{'200':'#fecaca','300':'#fca5a5','800':'#991b1b','950':'#450a0a'},
'rose':{'400':'#fb7185','500':'#f43f5e'}}
def color(c):
    if c=='white': return '#ffffff'
    m=re.match(r'\[(#[0-9a-fA-F]+)\]$',c)
    if m: return m.group(1)
    m=re.match(r'([a-z]+)-(\d+)(?:/(\d+))?$',c)
    if not m or m.group(1) not in pal: return None
    h=pal[m.group(1)][m.group(2)]
    if m.group(3):
        a=int(m.group(3))/100; r,g,b=int(h[1:3],16),int(h[3:5],16),int(h[5:7],16)
        return f'rgba({r}, {g}, {b}, {a})'
    return h
def sp(v): return f'{float(v)*0.25:g}rem' if v!='0' else '0'
fixed={'flex':'display:flex','inline-flex':'display:inline-flex','grid':'display:grid','block':'display:block','hidden':'display:none',
'flex-col':'flex-direction:column','flex-row':'flex-direction:row','flex-wrap':'flex-wrap:wrap','flex-1':'flex:1 1 0%',
'items-center':'align-items:center','items-start':'align-items:flex-start','justify-between':'justify-content:space-between','justify-center':'justify-content:center',
'relative':'position:relative','overflow-hidden':'overflow:hidden','overflow-auto':'overflow:auto','cursor-pointer':'cursor:pointer',
'text-center':'text-align:center','uppercase':'text-transform:uppercase','tracking-wider':'letter-spacing:0.05em','leading-relaxed':'line-height:1.625',
'font-bold':'font-weight:700','font-semibold':'font-weight:600','font-medium':'font-weight:500','font-mono':'font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace',
'text-xs':'font-size:0.75rem;line-height:1rem','text-sm':'font-size:0.875rem;line-height:1.25rem','text-lg':'font-size:1.125rem;line-height:1.75rem','text-2xl':'font-size:1.5rem;line-height:2rem',
'text-[10px]':'font-size:10px','text-[11px]':'font-size:11px',
'rounded':'border-radius:0.25rem','rounded-md':'border-radius:0.375rem','rounded-lg':'border-radius:0.5rem','rounded-xl':'border-radius:0.75rem','rounded-2xl':'border-radius:1rem','rounded-full':'border-radius:9999px',
'border':'border-width:1px;border-style:solid','border-t':'border-top-width:1px;border-top-style:solid','border-b':'border-bottom-width:1px;border-bottom-style:solid',
'shadow':'box-shadow:0 1px 3px rgba(0,0,0,.3)','shadow-md':'box-shadow:0 4px 6px rgba(0,0,0,.3)','shadow-lg':'box-shadow:0 10px 15px rgba(0,0,0,.35)','shadow-2xl':'box-shadow:0 25px 50px rgba(0,0,0,.5)',
'transition':'transition:all 150ms ease','transition-all':'transition:all 150ms ease','transition-colors':'transition:color 150ms ease,background-color 150ms ease,border-color 150ms ease','duration-100':'transition-duration:100ms',
'opacity-40':'opacity:0.4','opacity-70':'opacity:0.7','w-full':'width:100%','h-full':'height:100%','max-w-5xl':'max-width:64rem','max-w-md':'max-width:28rem','my-auto':'margin-top:auto;margin-bottom:auto',
'grid-cols-1':'grid-template-columns:repeat(1,minmax(0,1fr))','grid-cols-2':'grid-template-columns:repeat(2,minmax(0,1fr))','grid-cols-4':'grid-template-columns:repeat(4,minmax(0,1fr))',
'scale-95':'transform:scale(0.95)','accent-emerald-500':'accent-color:#10b981','animate-pulse':'animation:ontabs-pulse 2s cubic-bezier(.4,0,.6,1) infinite'}
def decl(t):
    if t in fixed: return fixed[t]
    m=re.match(r'(p|px|py|pt|pb|m|mt|mb|my|gap)-(\d+(?:\.\d+)?)$',t)
    if m:
        k,v=m.groups(); v=sp(v)
        return {'p':f'padding:{v}','px':f'padding-left:{v};padding-right:{v}','py':f'padding-top:{v};padding-bottom:{v}','pt':f'padding-top:{v}','pb':f'padding-bottom:{v}','m':f'margin:{v}','mt':f'margin-top:{v}','mb':f'margin-bottom:{v}','my':f'margin-top:{v};margin-bottom:{v}','gap':f'gap:{v}'}[k]
    m=re.match(r'(w|h)-(\d+(?:\.\d+)?)$',t)
    if m: return f"{'width' if m.group(1)=='w' else 'height'}:{sp(m.group(2))}"
    m=re.match(r'(bg|text|border|shadow)-(.+)$',t)
    if m:
        c=color(m.group(2))
        if c: return {'bg':'background-color','text':'color','border':'border-color','shadow':'--tw-shadow-color'}[m.group(1)]+':'+c
    return None
def esc(t): return re.sub(r'([:/\.\[\]#])',r'\\\1',t)
out=['/* Subconjunto das classes utilitárias (convenção Tailwind) usadas por AlphaTabViewer e ComparativeAudioDemonstrator.',
' * O projeto não tem Tailwind: sem este arquivo essas classes não existiam e os dois componentes saíam sem estilo',
' * (Diretiva Mestre, camada 03). Gerado por scripts/audit/gen_utility_subset.py; não editar à mão. */',
'@keyframes ontabs-pulse { 50% { opacity: .5; } }',
':where(.alpha-tab-viewer-container, .comparative-audio-demonstrator) :where(button) { background: transparent; color: inherit; border: 0 solid transparent; font: inherit; cursor: pointer; }',
':where(.alpha-tab-viewer-container, .comparative-audio-demonstrator) :where(*) { border-color: #27272a; }']
md=[];missing=[]
for t in sorted(set(toks)):
    if t.startswith('space-'):
        m=re.match(r'space-(x|y)-(\d+(?:\.\d+)?)$',t); v=sp(m.group(2))
        out.append(f".{esc(t)} > * + * {{ {'margin-left' if m.group(1)=='x' else 'margin-top'}: {v}; }}"); continue
    pre,base=(t.split(':',1)+[None])[:2] if ':' in t else (None,t)
    d=decl(base)
    if d is None: missing.append(t); continue
    body='; '.join(d.split(';'))+';'
    if pre=='hover': out.append(f'.{esc(t)}:hover {{ {body} }}')
    elif pre=='active': out.append(f'.{esc(t)}:active {{ {body} }}')
    elif pre=='md': md.append(f'  .{esc(t)} {{ {body} }}')
    else: out.append(f'.{esc(t)} {{ {body} }}')
if md: out += ['@media (min-width: 768px) {'] + md + ['}']
open(OUT,'w',encoding='utf-8').write('\n'.join(out)+'\n')
print('missing:',missing)
