/* 《月下问道》暖暖式分层换装合成器 v2
   无位置/缩放/守卫代码。染色：灰度层 × 统一色板中的配色方案。
   互斥：occupies + kind 规则，冲突件自动脱下并 toast。
   搭配提示：主件风格/色相不协调时显示小图标（不是横幅），可一键修正。 */
(function(){
const W=560,H=1120;
const $=s=>document.querySelector(s);
const MAIN_KINDS=new Set(['top','bottom','dress','outer','skirt','trousers','sarong','swim','under']);

async function loadJSON(url){ const r=await fetch(url); if(!r.ok) throw new Error('load '+url+' '+r.status); return r.json(); }
async function loadAll(){
  const inline=document.getElementById('nikki-data');
  let D;
  if(inline) D=JSON.parse(inline.textContent);
  else D=await loadJSON(window.NIKKI_DATA_URL||'items.json');
  const genURL=window.NIKKI_GEN_URL||(window.NIKKI_DATA_URL?window.NIKKI_DATA_URL.replace(/items\.json$/,'items_gen.json'):'items_gen.json');
  try{
    const G=await loadJSON(genURL);
    D.items=Object.assign({}, D.items, G.items||{});
    if(G.presets){
      D.presets=D.presets||{};
      for(const sex in G.presets){
        D.presets[sex]=Object.assign({}, D.presets[sex]||{}, G.presets[sex]);
      }
    }
    D._genMeta={count:G.count, distinctness:G.distinctness, partCounts:G.partCounts};
  }catch(e){ console.warn('items_gen.json not loaded', e); }
  const q=new URLSearchParams(location.search);
  if(q.get('stress')==='1'){
    const sURL=window.NIKKI_STRESS_URL||(window.NIKKI_DATA_URL?window.NIKKI_DATA_URL.replace(/items\.json$/,'items_stress.json'):'items_stress.json');
    try{
      const S=await loadJSON(sURL);
      D.items=Object.assign({}, D.items, S.items||{});
      D._stress=S.count;
    }catch(e){ console.warn('items_stress.json not loaded', e); }
  }
  let P=D.palette||null;
  const palURL=window.NIKKI_PALETTE_URL||(window.NIKKI_DATA_URL?window.NIKKI_DATA_URL.replace(/[^/]+$/,'palette.json'):'palette.json');
  if(!P){ try{ P=await loadJSON(palURL);}catch(e){ console.warn('palette.json not loaded',e); P={swatches:[]}; } }
  const rulesURL=window.NIKKI_RULES_URL||(window.NIKKI_DATA_URL?window.NIKKI_DATA_URL.replace(/items\.json$/,'attr_rules.json'):'attr_rules.json');
  try{ D._attrRules=await loadJSON(rulesURL);}catch(e){ D._attrRules=null; }
  return {D,P};
}
const imgCache={};
function img(url){ if(!imgCache[url]){imgCache[url]=new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('load '+url));i.src=url;});} return imgCache[url]; }

function hexOf(colorway){
  if(!colorway) return null;
  if(typeof colorway==='string') return colorway;
  return colorway.hex||null;
}
function layerColor(cw, lid){
  if(!cw) return null;
  if(typeof cw==='string') return cw;
  if(cw.layers && cw.layers[lid]) return cw.layers[lid];
  return cw.hex||null;
}
function findColorway(it, nameOrHex){
  if(!it.colorways) return null;
  return it.colorways.find(c=>c.name===nameOrHex || c.swatch===nameOrHex || (c.hex&&c.hex.toLowerCase()===String(nameOrHex).toLowerCase()))||null;
}
function defaultColorway(it){ return (it.colorways||[]).find(c=>c.default) || null; }

async function start(){
  const {D,P}=await loadAll();
  const SW=Object.fromEntries((P.swatches||[]).map(s=>[s.id,s]));
  const BASE=window.NIKKI_ASSET_ROOT||'';
  const st={sex:'female', worn:{}, dye:{}, groupMode:'按部位'};
  // dye[itemId] = colorway object or {hex} or {layers:{}}
  const cv=$('#stage'); const ctx=cv.getContext('2d');
  function layerDirOf(sex,it){
    const d=(D.bases[sex].dir||'').replace(/\/$/,'');
    const gen=it && (it.source==='gen' || it.source==='stress' || ((it.layers||[])[0]&&String(it.layers[0].id).indexOf('gen_')===0));
    if(!gen) return d;
    if(/\/layers$/.test(d)) return d.replace(/\/layers$/,'/gen');
    return d+'/gen';
  }
  const url=(sex,lid,it)=>BASE+layerDirOf(sex,it)+'/'+lid+'.png';
  const tintCache={};
  async function tinted(sex,lid,color,it){
    const k=sex+lid+color+(it&&it.source||''); if(tintCache[k]) return tintCache[k];
    const g=await img(url(sex,lid+'_dye',it));
    const c=document.createElement('canvas'); c.width=W; c.height=H; const x=c.getContext('2d');
    x.fillStyle=color; x.fillRect(0,0,W,H);
    x.globalCompositeOperation='multiply'; x.drawImage(g,0,0);
    x.globalCompositeOperation='destination-in'; x.drawImage(g,0,0);
    return tintCache[k]=c;
  }
  function wearing(){return Object.keys(st.worn).filter(id=>D.items[id]&&D.items[id].sex===st.sex);}
  function resolvePresetName(name){ return (D.presetAliases&&D.presetAliases[name])||name; }
  function getPreset(sex,name){
    name=resolvePresetName(name);
    const p=D.presets[sex][name];
    if(!p) return null;
    if(Array.isArray(p)) return {name, items:p, style:null, colorways:null};
    return {name, items:p.items||[], style:p.style||null, colorways:p.colorways||null, set:p.set||null, premium:!!p.premium};
  }

  function toast(text){
    const el=$('#toast'); if(!el) return;
    el.textContent=text; el.classList.add('show');
    clearTimeout(toast._t); toast._t=setTimeout(()=>el.classList.remove('show'), 2800);
    const msg=$('#msg'); if(msg) msg.textContent=text;
  }

  function mutexReason(a,b){
    const rules=(D.exclusivity&&D.exclusivity.kinds)||{};
    const ra=rules[a.kind], rb=rules[b.kind];
    if(ra && (ra.mutexKinds||[]).includes(b.kind)) return ra.reason;
    if(rb && (rb.mutexKinds||[]).includes(a.kind)) return rb.reason;
    if(a.occupies.some(s=>b.occupies.includes(s))) return '占用同一槽位（'+a.occupies.filter(s=>b.occupies.includes(s)).join('、')+'）';
    return '互斥';
  }
  function conflicts(it, other){
    if(it.occupies.some(s=>other.occupies.includes(s))) return true;
    const rules=(D.exclusivity&&D.exclusivity.kinds)||{};
    const r=rules[it.kind];
    if(r && (r.mutexKinds||[]).includes(other.kind)) return true;
    const inc=it.compatibleWith && it.compatibleWith.incompatible || [];
    if(inc.includes(Object.keys(D.items).find(k=>D.items[k]===other))) return true;
    return false;
  }
  // id-aware conflicts
  function conflictsId(idA,idB){
    const a=D.items[idA], b=D.items[idB];
    if(!a||!b) return false;
    if(a.occupies.some(s=>b.occupies.includes(s))) return true;
    const rules=(D.exclusivity&&D.exclusivity.kinds)||{};
    if(rules[a.kind] && (rules[a.kind].mutexKinds||[]).includes(b.kind)) return true;
    if(rules[b.kind] && (rules[b.kind].mutexKinds||[]).includes(a.kind)) return true;
    const incA=(a.compatibleWith&&a.compatibleWith.incompatible)||[];
    const incB=(b.compatibleWith&&b.compatibleWith.incompatible)||[];
    if(incA.includes(idB)||incB.includes(idA)) return true;
    return false;
  }

  function wear(id, silent){
    const it=D.items[id];
    if(!it) return '';
    if(st.worn[id]){ delete st.worn[id]; const t='已脱下：'+it.name; if(!silent) toast(t); return t; }
    const removed=[];
    for(const o of wearing()){
      if(conflictsId(id,o)){ delete st.worn[o]; removed.push(o); }
    }
    st.worn[id]=true;
    let t='已穿上：'+it.name;
    if(removed.length){
      const why=mutexReason(it, D.items[removed[0]]);
      t='已脱下'+removed.map(x=>D.items[x].name).join('、')+'（'+why+'）';
      if(!silent) toast(t);
    }else if(!silent){ const msg=$('#msg'); if(msg) msg.textContent=t; }
    return t;
  }

  function applyColorway(itemId, cw){
    if(!cw){ delete st.dye[itemId]; return; }
    if(typeof cw==='string'){ const it=D.items[itemId]; cw=findColorway(it,cw)||{hex:cw}; }
    if(cw.default && !cw.layers){ delete st.dye[itemId]; return; } // 默认色 = 原图（已按色板调过）
    st.dye[itemId]=cw;
  }

  function applyPreset(name){
    const p=getPreset(st.sex,name); if(!p) return;
    st.worn={}; st.dye={};
    for(const id of p.items) wear(id, true);
    if(p.colorways){ for(const id in p.colorways) applyColorway(id, p.colorways[id]); }
    toast('预设：'+p.name);
  }

  function currentColorway(id){
    if(st.dye[id]) return st.dye[id];
    return defaultColorway(D.items[id]);
  }
  function itemHexes(id){
    const it=D.items[id]; const cw=currentColorway(id);
    const layers=(it.dye&&it.dye.layers)||[];
    if(!cw) return (it.palette&&it.palette.hex)||[];
    if(cw.layers) return Object.values(cw.layers);
    if(cw.hex) return [cw.hex];
    return layers.map(l=>layerColor(cw,l)).filter(Boolean);
  }
  function hue(hex){
    const n=parseInt(hex.slice(1),16); const r=(n>>16)/255,g=((n>>8)&255)/255,b=(n&255)/255;
    const max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
    if(d<1e-4) return null;
    let h=0;
    if(max===r) h=((g-b)/d)%6;
    else if(max===g) h=(b-r)/d+2;
    else h=(r-g)/d+4;
    return (h*60+360)%360;
  }
  function hueDist(a,b){ if(a==null||b==null) return 0; const d=Math.abs(a-b); return Math.min(d,360-d); }

  function inAnyPreset(ids){
    const set=new Set(ids);
    for(const name in D.presets[st.sex]){
      const p=getPreset(st.sex,name); if(!p.items.length) continue;
      if(p.items.length===set.size && p.items.every(i=>set.has(i))) return name;
    }
    return null;
  }

  function analyzeClash(){
    const ids=wearing();
    const mains=ids.filter(i=>MAIN_KINDS.has(D.items[i].kind));
    if(mains.length<2) return null;
    if(inAnyPreset(ids) || inAnyPreset(mains)) return null;
    const reasons=[];
    // style: no shared occasion tag among pairs of main garments (ignore under if a top/dress/outer covers)
    const visible=mains.filter(i=>{
      const k=D.items[i].kind;
      if(k==='under' && mains.some(j=>['top','dress','outer'].includes(D.items[j].kind))) return false;
      return true;
    });
    for(let i=0;i<visible.length;i++) for(let j=i+1;j<visible.length;j++){
      const A=D.items[visible[i]], B=D.items[visible[j]];
      const shareTag=A.tags.some(t=>B.tags.includes(t));
      const listed=(A.compatibleWith&&A.compatibleWith.items||[]).includes(visible[j])
                || (B.compatibleWith&&B.compatibleWith.items||[]).includes(visible[i]);
      // 场合标签没有交集就算风格不搭；气质重合不能单独放过（例如宗门素朴上衣 + 宴会清雅裙）
      if(!shareTag && !listed){
        reasons.push({type:'style', text:A.name+'是「'+(A.tags.join('、')||'无场合')+'」风格，'+B.name+'是「'+(B.tags.join('、')||'无场合')+'」，场合对不上', a:visible[i], b:visible[j]});
      }
      const xa=itemHexes(visible[i]), xb=itemHexes(visible[j]);
      const chroma=hex=>{if(!hex)return 0;const n=parseInt(hex.slice(1),16);const r=(n>>16)/255,g=((n>>8)&255)/255,b=(n&255)/255;return Math.max(r,g,b)-Math.min(r,g,b);};
      let maxd=0;
      xa.forEach(a=>xb.forEach(b=>{ if(chroma(a)<0.14||chroma(b)<0.14) return; const d=hueDist(hue(a),hue(b)); if(d>maxd) maxd=d; }));
      // 统一色板内低饱和搭配（如天水上衣+浅樱裙）不算冲突；只提示两件都够“艳”且色相距离很大的情况
      if(maxd>=130){
        reasons.push({type:'palette', text:A.name+'与'+B.name+'的主色相距较远（可改成同一配色方案）', a:visible[i], b:visible[j]});
      }
    }
    if(!reasons.length) return null;
    // suggestion
    let suggestion=null;
    const styleR=reasons.find(r=>r.type==='style');
    const palR=reasons.find(r=>r.type==='palette');
    if(styleR){
      // prefer a preset that keeps one of the items
      const cands=Object.keys(D.presets[st.sex]).map(n=>getPreset(st.sex,n)).filter(p=>p.items.length && (p.items.includes(styleR.a)||p.items.includes(styleR.b)));
      cands.sort((a,b)=>b.items.filter(i=>ids.includes(i)).length - a.items.filter(i=>ids.includes(i)).length);
      if(cands.length){
        const p=cands[0];
        suggestion={label:'改穿「'+p.name+'」', apply(){ applyPreset(p.name); }};
      }else{
        // swap bottom to one sharing tags with the top
        const top=visible.find(i=>['top','dress'].includes(D.items[i].kind));
        if(top){
          const partner=Object.keys(D.items).find(k=>D.items[k].sex===st.sex && ['skirt','trousers'].includes(D.items[k].kind) && D.items[k].tags.some(t=>D.items[top].tags.includes(t)));
          if(partner) suggestion={label:'下装换成「'+D.items[partner].name+'」', apply(){ wear(partner); }};
        }
      }
    } else if(palR){
      const keep=defaultColorway(D.items[palR.a])||currentColorway(palR.a);
      suggestion={label:'把两件改成同一配色', apply(){ const name=(keep&&keep.name)||'月白'; applyColorway(palR.a, findColorway(D.items[palR.a], name)||keep); applyColorway(palR.b, findColorway(D.items[palR.b], name)||{hex:(keep&&keep.hex)||'#F4F0E8'}); }};
    }
    return {reasons, suggestion};
  }

  async function render(){
    const sex=st.sex,B=D.bases[sex];
    const list=[{id:B.body,z:B.body_z,key:'body'},{id:B.head,z:B.head_z,key:'head_front'}];
    for(const id of wearing()){const it=D.items[id]; for(const L of it.layers) list.push({id:L.id,z:L.z,key:L.id,item:id});}
    list.sort((a,b)=>a.z-b.z);
    ctx.clearRect(0,0,W,H);
    for(const L of list){
      const it=L.item&&D.items[L.item];
      const base=await img(url(sex,L.id,it)); ctx.drawImage(base,0,0);
      const cw=it&&st.dye[L.item];
      const col=it&&it.dye&&it.dye.layers.includes(L.id) ? layerColor(cw, L.id) : null;
      if(col) ctx.drawImage(await tinted(sex,L.id,col,it),0,0);
    }
    $('#layerlist').innerHTML=$('#showz').checked?('从下到上：<br>'+list.map(L=>'z'+L.z+'　'+L.id+(L.item&&st.dye[L.item]?'（染色）':'')).join('<br>')):'（勾选上方可查看图层顺序）';
    document.querySelectorAll('button[data-item]').forEach(b=>b.classList.toggle('on',!!st.worn[b.dataset.item]));
    renderDye(); renderInfo(); renderHarmony();
  }

  function renderDye(){
    const box=$('#dye'); if(!box) return; box.innerHTML='';
    let any=false;
    for(const id of wearing()){
      const it=D.items[id]; if(!it.colorways || !it.colorways.length) continue;
      any=true;
      const row=document.createElement('div'); row.className='dyerow';
      const lab=document.createElement('span'); lab.textContent=it.name; row.appendChild(lab);
      const chips=document.createElement('div'); chips.className='chips';
      const cur=currentColorway(id);
      for(const cw of it.colorways){
        const b=document.createElement('button'); b.type='button'; b.className='chip'+(cur && (cur.name===cw.name || (cur.swatch&&cur.swatch===cw.swatch)) ? ' on':'');
        b.dataset.colorway=cw.name; b.dataset.item=id;
        b.title=cw.name;
        const hex=cw.hex || (cw.layers && Object.values(cw.layers)[0]) || '#ccc';
        b.innerHTML='<i style="background:'+hex+'"></i>'+cw.name;
        b.onclick=()=>{ applyColorway(id, cw); render(); };
        chips.appendChild(b);
      }
      row.appendChild(chips);
      box.appendChild(row);
    }
    if(!any) box.innerHTML='<span class="muted">当前穿着没有可换配色的衣服。配色均取自统一色板。</span>';
  }

  function bars(d){return D.dims.map(k=>'<div class="bar"><span>'+k+'</span><i style="width:'+(d[k]*10)+'%"></i><b>'+d[k]+'</b></div>').join('');}
  function renderInfo(){
    const ids=wearing(); const box=$('#info');
    if(!ids.length){box.innerHTML='<span class="muted">未穿衣装</span>';return;}
    const tot={}; D.dims.forEach(k=>tot[k]=0); ids.forEach(i=>D.dims.forEach(k=>tot[k]+=D.items[i].dims[k]));
    // 设计套装凑齐 3 件：五维各 +1；随机散件不算（按预设完整成员，不按散件字段）
    let setBonus=null;
    const worn=new Set(ids);
    for(const name in (D.presets[st.sex]||{})){
      const p=getPreset(st.sex,name);
      if(!p||!p.set||p.items.length<3) continue;
      if(p.items.every(i=>worn.has(i))){ setBonus=p.set; break; }
    }
    if(setBonus) D.dims.forEach(k=>tot[k]+=1);
    const sum=D.dims.reduce((a,k)=>a+tot[k],0);
    // 整身风格：鞋饰不参与；连衣裙按 2 件；主衣物某标签过半才算
    const styleIgnore=new Set(['shoes','acc']);
    const votes={}; let weightSum=0;
    ids.forEach(i=>{
      const it=D.items[i]; if(styleIgnore.has(it.kind)||styleIgnore.has(it.group)) return;
      const w=(it.kind==='dress'||(it.occupies||[]).includes('top')&&(it.occupies||[]).includes('bottom'))?2:1;
      weightSum+=w;
      (it.tags||[]).forEach(tg=>{ votes[tg]=(votes[tg]||0)+w; });
    });
    const wholeStyles=Object.keys(votes).filter(tg=>votes[tg]>=weightSum*0.5);
    box.innerHTML='<b>全身五维合计</b>'+(setBonus?'<span class="muted">（设计套装 '+setBonus+' 齐 3 件，各 +1）</span>':'')+bars(tot).replace(/width:(\d+)%/g,(m,p)=>'width:'+Math.min(100,p/ids.length)+'%')+'<div class="muted">魅力（五维总分÷5，练气）= '+(sum/5).toFixed(1)+'；整身风格：'+(wholeStyles.join('、')||'无（未过半）')+'；场合：'+[...new Set(ids.flatMap(i=>D.items[i].tags||[]))].join('、')+'；气质：'+[...new Set(ids.flatMap(i=>D.items[i].aesthetic||[]))].join('、')+'；气机：'+([...new Set(ids.map(i=>D.items[i].qi).filter(Boolean))].join('、')||'无')+'</div>';
  }

  function renderHarmony(){
    const el=$('#harmony'); if(!el) return;
    const clash=analyzeClash();
    st._clash=clash;
    if(!clash){ el.className='harmony ok'; el.innerHTML='<span class="ico">✓</span><span class="lab">搭配和谐</span>'; el.dataset.state='ok'; el.onclick=null; el.title='当前主件场合/色相没有明显冲突'; return; }
    el.className='harmony warn'; el.dataset.state='warn';
    el.innerHTML='<span class="ico">!</span><span class="lab">不太搭</span>';
    const tip=clash.reasons.map(r=>r.text).join('；') + (clash.suggestion?'。建议：'+clash.suggestion.label:'');
    el.title=tip;
    el.onclick=()=>{
      const pop=$('#harmonymenu'); if(!pop) return;
      pop.innerHTML='<div class="pop-body">'+clash.reasons.map(r=>'<p>'+r.text+'</p>').join('')+(clash.suggestion?'<button type="button" id="fixbtn" data-fix="1">一键修正：'+clash.suggestion.label+'</button>':'')+'</div>';
      pop.hidden=false;
      const fb=$('#fixbtn'); if(fb) fb.onclick=()=>{ clash.suggestion.apply(); pop.hidden=true; render(); toast('已修正：'+clash.suggestion.label); };
    };
  }

  function itemTip(it){
    const parts=it.parts?Object.keys(it.parts).map(s=>s+':'+(it.parts[s].type||it.parts[s].name||'')).join(' '):'';
    return it.name+'\n五维 '+D.dims.map(k=>k+it.dims[k]).join(' ')+'\n场合 '+(it.tags||[]).join('/')+'  气质 '+((it.aesthetic||[]).join('/')||'-')+'  气机 '+(it.qi||'无')+'\n品质 '+(it.quality||'-')+'  色系 '+(it.palette&&it.palette.family||'')+'\n占用 '+(it.occupies||[]).join('+')+(parts?'\n部件 '+parts:'')+(it.colorways&&it.colorways.length?'\n可换配色：'+it.colorways.map(c=>c.name).join('、'):'')+(it.desc?'\n'+it.desc:'');
  }
  const filt={q:'',slot:'',tag:'',color:'',length:'',partKey:'',partType:'',sort:'name',aes:''};
  function partTypes(key){
    const s=new Set();
    Object.values(D.items).forEach(it=>{ if(it.parts&&it.parts[key]) s.add(it.parts[key].type); });
    return [...s];
  }
  function itemMatches(id,it){
    if(it.sex!==st.sex) return false;
    if(filt.slot && it.group!==filt.slot && it.kind!==filt.slot) return false;
    if(filt.tag && !(it.tags||[]).includes(filt.tag)) return false;
    if(filt.aes){
      const hit=(it.aesthetic||[]).includes(filt.aes) || (it.dims && (it.dims[filt.aes]||0)>=5);
      if(!hit) return false;
    }
    if(filt.color && !((it.palette&&it.palette.family===filt.color) || (it.colorways||[]).some(c=>c.name===filt.color||c.swatch===filt.color))) return false;
    if(filt.length){
      const ln=(it.fit&&it.fit.length) || (it.parts&&it.parts.length&&it.parts.length.type) || '';
      if(ln!==filt.length) return false;
    }
    if(filt.partKey && filt.partType){
      if(!(it.parts && it.parts[filt.partKey] && it.parts[filt.partKey].type===filt.partType)) return false;
    }
    if(filt.q){
      const q=filt.q.trim();
      const blob=(it.name||'')+' '+(it.tags||[]).join(' ')+' '+(it.aesthetic||[]).join(' ')+' '+(it.quality||'')+' '+(it.qi||'')+' '+((it.parts&&Object.values(it.parts).map(v=>v.type+' '+(v.name||'')).join(' '))||'');
      if(blob.indexOf(q)<0) return false;
    }
    return true;
  }
  function filteredEntries(){
    let xs=Object.entries(D.items).filter(([id,it])=>itemMatches(id,it));
    const qiRank={'珍稀':0,'精良':1,'普通':2};
    xs.sort((a,b)=>{
      const A=a[1],B=b[1];
      if(filt.sort==='quality') return (qiRank[A.quality]??9)-(qiRank[B.quality]??9) || A.name.localeCompare(B.name,'zh');
      if(filt.sort==='tag') return ((A.tags||[])[0]||'').localeCompare((B.tags||[])[0]||'','zh') || A.name.localeCompare(B.name,'zh');
      if(filt.sort==='dim'){
        const sa=D.dims.reduce((s,k)=>s+(A.dims[k]||0),0), sb=D.dims.reduce((s,k)=>s+(B.dims[k]||0),0);
        return sb-sa || A.name.localeCompare(B.name,'zh');
      }
      return A.name.localeCompare(B.name,'zh');
    });
    return xs;
  }
  function thumbOf(id,it){
    const lid=(it.layers&&it.layers[0]&&it.layers[0].id)||'';
    if(it.source==='gen' || it.source==='stress' || lid.indexOf('gen_')===0){
      return BASE+layerDirOf(it.sex||st.sex,it)+'/thumbs/'+lid+'.png';
    }
    return '';
  }
  function addItemButton(parent, id, it){
    const b=document.createElement('button'); b.dataset.item=id; b.title=itemTip(it);
    b.textContent=it.name+(it.colorways&&it.colorways.length?' ·'+it.colorways.length:'');
    b.onclick=()=>{ wear(id); render(); };
    parent.appendChild(b);
  }
  function addItemTile(parent, id, it){
    const b=document.createElement('button'); b.type='button'; b.className='tile'; b.dataset.item=id; b.title=itemTip(it);
    const th=thumbOf(id,it);
    if(th){ const img=document.createElement('img'); img.loading='lazy'; img.alt=it.name; img.src=th; img.width=140; img.height=280; b.appendChild(img); }
    const cap=document.createElement('span'); cap.className='cap';
    cap.textContent=it.name;
    b.appendChild(cap);
    b.onclick=()=>{ wear(id); render(); };
    parent.appendChild(b);
  }
  function renderSlots(){
    const sd=$('#slots'); if(!sd) return; sd.innerHTML='';
    const sex=st.sex, mode=st.groupMode;
    if(mode==='按套装'){
      const by={};
      for(const name in D.presets[sex]){
        const p=getPreset(sex,name); const k=p.style||'其他';
        (by[k]=by[k]||[]).push(p);
      }
      const order=['宗门','宴会','出行','夜行','居家','其他'];
      for(const k of order){
        if(!by[k]) continue;
        const d=document.createElement('div'); d.className='slot'; d.dataset.group='set'; d.innerHTML='<b>套装 · '+k+'</b>';
        for(const p of by[k]){
          const b=document.createElement('button'); b.dataset.preset=p.name;
          const lab=p.name==='只看底模'?p.name:p.name.replace(/^[^·]+·/,'');
          b.textContent=(p.premium?'精品·':'')+lab;
          b.title=p.name+(p.items.length?('\n'+p.items.map(i=>D.items[i]&&D.items[i].name||i).join('、')):'');
          b.onclick=()=>{ applyPreset(p.name); render(); };
          d.appendChild(b);
        }
        sd.appendChild(d);
      }
      const meta=$('#wardmeta'); if(meta) meta.textContent='套装 '+Object.keys(D.presets[sex]||{}).length+' 套';
      return;
    }
    // 按部位 / 按风格：过滤 + 虚拟网格
    let xs=filteredEntries();
    if(mode==='按风格' && !filt.tag){
      // grouping handled visually by leaving all tags; filter already applied
    }
    const meta=$('#wardmeta');
    if(meta) meta.textContent='显示 '+xs.length+' / '+Object.values(D.items).filter(i=>i.sex===sex).length+' 件'+(D._stress?'（含压力集）':'');
    const view=$('#wardview')||sd;
    const COL=Math.max(3, Math.floor((view.clientWidth||520)/156));
    const CELL_W=156, CELL_H=322;
    const rows=Math.ceil(xs.length/COL);
    const grid=document.createElement('div'); grid.id='wardgrid'; grid.className='wardgrid';
    grid.style.position='relative'; grid.style.height=(rows*CELL_H+8)+'px';
    sd.appendChild(grid);
    const scroller=view;
    function paint(){
      const top=scroller.scrollTop||0;
      const vh=scroller.clientHeight||560;
      const r0=Math.max(0, Math.floor(top/CELL_H)-1);
      const r1=Math.min(rows, Math.ceil((top+vh)/CELL_H)+1);
      const keep=new Set();
      for(let r=r0;r<r1;r++){
        for(let c=0;c<COL;c++){
          const i=r*COL+c; if(i>=xs.length) break;
          keep.add(xs[i][0]);
        }
      }
      [...grid.querySelectorAll('.tile')].forEach(el=>{ if(!keep.has(el.dataset.item)) el.remove(); });
      const have=new Set([...grid.querySelectorAll('.tile')].map(el=>el.dataset.item));
      for(let r=r0;r<r1;r++){
        for(let c=0;c<COL;c++){
          const i=r*COL+c; if(i>=xs.length) break;
          const [id,it]=xs[i];
          if(have.has(id)) continue;
          addItemTile(grid,id,it);
          const el=grid.lastElementChild;
          el.style.position='absolute';
          el.style.left=(c*CELL_W)+'px';
          el.style.top=(r*CELL_H)+'px';
          el.classList.toggle('on', !!st.worn[id]);
        }
      }
    }
    if(st._wardScrollBound!==scroller){
      scroller.onscroll=()=>{ paint(); };
      st._wardScrollBound=scroller;
    }
    paint();
  }
  function renderPresetsBar(){
    const pd=$('#presets'); if(!pd) return; pd.innerHTML='';
    // compact: style headers + buttons (also used when 按套装 is not selected)
    const by={};
    for(const name in D.presets[st.sex]){
      const p=getPreset(st.sex,name); const k=p.style||'其他';
      (by[k]=by[k]||[]).push(p);
    }
    const order=['宗门','宴会','出行','夜行','居家','其他'];
    for(const k of order){
      if(!by[k]) continue;
      const lab=document.createElement('span'); lab.className='pstyle'; lab.textContent=k; pd.appendChild(lab);
      for(const p of by[k]){
        const b=document.createElement('button'); b.dataset.preset=p.name; b.textContent=p.name==='只看底模'?p.name:p.name.replace(/^[^·]+·/,'');
        b.title=p.name; b.onclick=()=>{ applyPreset(p.name); render(); }; pd.appendChild(b);
      }
    }
  }
  function bindFilters(){
    const map={qsearch:'q',fslot:'slot',ftag:'tag',fcolor:'color',flength:'length',fpartkey:'partKey',fparttype:'partType',fsort:'sort',faes:'aes'};
    const pk=$('#fpartkey'), pt=$('#fparttype');
    if(pk && !pk._filled){
      const keys=[['','部件类'],['collar','领'],['sleeve','袖'],['body','衣身'],['hem','下摆'],['bottomStyle','下装款式'],['length','长度'],['pleats','褶'],['pattern','花纹'],['embroidery','刺绣'],['material','材质']];
      pk.innerHTML=keys.map(k=>'<option value="'+k[0]+'">'+k[1]+'</option>').join('');
      pk._filled=1;
    }
    function refillTypes(){
      if(!pt) return;
      const k=filt.partKey;
      const ts=[''].concat(k?partTypes(k):[]);
      pt.innerHTML=ts.map(x=>'<option value="'+x+'">'+(x||'全部类型')+'</option>').join('');
      if(filt.partType && ts.indexOf(filt.partType)<0) filt.partType='';
      pt.value=filt.partType;
    }
    refillTypes();
    Object.keys(map).forEach(id=>{
      const el=$('#'+id); if(!el || el._bound) return;
      const ev=el.tagName==='INPUT'?'input':'change';
      el.addEventListener(ev,()=>{
        filt[map[id]]=el.value||'';
        if(id==='fpartkey'){ filt.partType=''; refillTypes(); }
        const t0=performance.now();
        renderSlots();
        const dt=performance.now()-t0;
        const meta=$('#wardmeta');
        if(meta) meta.dataset.ms=dt.toFixed(1);
        window._lastFilterMs=dt;
      });
      el._bound=1;
    });
  }
  function buildUI(){
    bindFilters();
    renderSlots(); renderPresetsBar();
    document.querySelectorAll('[data-sex]').forEach(b=>b.classList.toggle('on',b.dataset.sex===st.sex));
    document.querySelectorAll('[data-group-mode]').forEach(b=>b.classList.toggle('on',b.dataset.groupMode===st.groupMode));
    const cat=$('#catalog'); if(cat){
      cat.innerHTML='<tr><th>衣装</th><th>槽位</th><th>清雅</th><th>华贵</th><th>飒爽</th><th>妩媚</th><th>素朴</th><th>场合</th><th>气质</th><th>色系</th><th>气机</th></tr>'+
        (D._stress?filteredEntries().slice(0,80).map(x=>x[1]):Object.values(D.items).filter(i=>i.sex===st.sex)).map(i=>'<tr><td>'+i.name+'</td><td>'+(i.kind||(i.occupies||[]).join('+'))+'</td>'+D.dims.map(k=>'<td>'+(i.dims&&i.dims[k]||0)+'</td>').join('')+'<td>'+(i.tags||[]).join('/')+'</td><td>'+(i.aesthetic||[]).join('/')+'</td><td>'+(i.palette&&i.palette.family||'')+'</td><td>'+(i.qi||'-')+'</td></tr>').join('');
    }
    const pal=$('#palettestrip');
    if(pal) pal.innerHTML=(P.swatches||[]).map(s=>'<span class="psw" title="'+s.name+' '+s.hex+'（'+s.note+'）"><i style="background:'+s.hex+'"></i>'+s.name+'</span>').join('');
  }

  document.querySelectorAll('[data-sex]').forEach(b=>b.onclick=()=>{st.sex=b.dataset.sex; st.worn={}; st.dye={}; $('#msg').textContent=''; buildUI(); render();});
  document.querySelectorAll('[data-group-mode]').forEach(b=>b.onclick=()=>{st.groupMode=b.dataset.groupMode; buildUI(); render();});
  const showz=$('#showz'); if(showz) showz.onchange=render;
  document.addEventListener('click',e=>{ const pop=$('#harmonymenu'); if(pop && !pop.contains(e.target) && !$('#harmony').contains(e.target)) pop.hidden=true; });

  function verifyGenDims(){
    if(!window.NikkiAttr || !D._attrRules) return;
    const R=D._attrRules;
    for(const id in D.items){
      const it=D.items[id];
      if(it.source!=='gen' || !it.dims || !it.quality) continue;
      NikkiAttr.assertItemDims(it.dims, it.quality, R, id);
      if(it.parts){
        const parts={};
        for(const k in it.parts) parts[k]=it.parts[k].type||it.parts[k];
        const got=NikkiAttr.finalize(parts,{rules:R, quality:it.quality, swatch:(it.colorways&&it.colorways[0]&&it.colorways[0].swatch), hexcol:(it.colorways&&it.colorways[0]&&it.colorways[0].hex), kind:it.kind});
        const same=R.dims.every(d=>(got.dims[d]||0)===(it.dims[d]||0));
        if(!same) throw new Error('五维结算不一致 '+id+' 存档='+JSON.stringify(it.dims)+' 重算='+JSON.stringify(got.dims));
      }
    }
  }
  verifyGenDims();
  window.NIKKI={state:st, data:D, palette:P, wear, render, buildUI, applyPreset, analyzeClash, getPreset, verifyGenDims};
  buildUI();
  applyPreset('宴会·樱粉配鹤氅');
  const q=new URLSearchParams(location.search);
  if(q.get('sex')==='male'){ st.sex='male'; st.worn={}; st.dye={}; buildUI(); applyPreset('宗门·玄衣远行'); }
  await render(); document.body.dataset.ready='1';
}
window.addEventListener('DOMContentLoaded',()=>start().catch(e=>{console.error(e); document.body.dataset.error=String(e);}));
})();
