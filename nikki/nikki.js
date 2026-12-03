/* 《月下问道》暖暖式分层换装合成器 v1
   无任何位置/缩放/守卫/补洞代码：每个图层 = 560×1120 透明 PNG，同一原点，按 z 值从低到高叠放。
   染色：grey 图层 × 所选颜色（canvas multiply），再按 alpha 盖在原图层上。 */
(function(){
const W=560,H=1120;
const $=s=>document.querySelector(s);
async function loadData(){
  const inline=document.getElementById('nikki-data');
  if(inline) return JSON.parse(inline.textContent);
  const r=await fetch(window.NIKKI_DATA_URL||'items.json'); return r.json();
}
const imgCache={};
function img(url){ if(!imgCache[url]){imgCache[url]=new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>no(new Error('load '+url));i.src=url;});} return imgCache[url]; }
function hexToRgb(h){return [1,3,5].map(i=>parseInt(h.slice(i,i+2),16));}
async function start(){
  const D=await loadData(); const BASE=window.NIKKI_ASSET_ROOT||'';
  const st={sex:'female',worn:{},dye:{}};   // worn: itemId -> true ; dye: layerId -> '#rrggbb'
  const cv=$('#stage'); const ctx=cv.getContext('2d');
  const url=(sex,lid)=>BASE+D.bases[sex].dir+'/'+lid+'.png';
  const tintCache={};
  async function tinted(sex,lid,color){
    const k=sex+lid+color; if(tintCache[k]) return tintCache[k];
    const g=await img(url(sex,lid+'_dye'));
    const c=document.createElement('canvas'); c.width=W; c.height=H; const x=c.getContext('2d');
    x.fillStyle=color; x.fillRect(0,0,W,H);
    x.globalCompositeOperation='multiply'; x.drawImage(g,0,0);
    x.globalCompositeOperation='destination-in'; x.drawImage(g,0,0);
    return tintCache[k]=c;
  }
  function wearing(){return Object.keys(st.worn).filter(id=>D.items[id]&&D.items[id].sex===st.sex);}
  function wear(id){
    const it=D.items[id]; const msg=[];
    if(st.worn[id]){delete st.worn[id];return '已脱下：'+it.name;}
    for(const o of wearing()){ // 互斥：占用槽位有交集就脱下
      if(D.items[o].occupies.some(s=>it.occupies.includes(s))){delete st.worn[o];msg.push(D.items[o].name);}
    }
    st.worn[id]=true;
    return '已穿上：'+it.name+(msg.length?'（占用同一槽位，已自动脱下：'+msg.join('、')+'）':'');
  }
  async function render(){
    const sex=st.sex,B=D.bases[sex];
    const list=[{id:B.body,z:B.body_z,key:'body'},{id:B.head,z:B.head_z,key:'head_front'}];
    for(const id of wearing()){const it=D.items[id];for(const L of it.layers)list.push({id:L.id,z:L.z,key:L.id,item:id});}
    list.sort((a,b)=>a.z-b.z);
    ctx.clearRect(0,0,W,H);
    for(const L of list){
      const base=await img(url(sex,L.id)); ctx.drawImage(base,0,0);
      const it=L.item&&D.items[L.item]; const col=it&&st.dye[L.item];
      if(col&&it.dye&&it.dye.layers.includes(L.id)) ctx.drawImage(await tinted(sex,L.id,col),0,0);
    }
    $('#layerlist').innerHTML=$('#showz').checked?('从下到上：<br>'+list.map(L=>'z'+L.z+'　'+L.id+(L.item&&st.dye[L.item]?'（染色 '+st.dye[L.item]+'）':'')).join('<br>')):'（勾选上方可查看图层顺序）';
    document.querySelectorAll('button[data-item]').forEach(b=>b.classList.toggle('on',!!st.worn[b.dataset.item]));
    renderDye(); renderInfo();
  }
  function renderDye(){
    const box=$('#dye'); box.innerHTML='';
    let any=false;
    for(const id of wearing()){const it=D.items[id]; if(!it.dye)continue; any=true;
      {
        const row=document.createElement('div'); row.className='dyerow';
        const inp=document.createElement('input'); inp.type='color'; inp.value=st.dye[id]||'#ffffff'; inp.dataset.item=id;
        inp.oninput=()=>{st.dye[id]=inp.value;render();};
        const b=document.createElement('button'); b.textContent='还原'; b.onclick=()=>{delete st.dye[id];render();};
        row.innerHTML='<span>'+it.name+'（'+it.dye.layers.length+' 层）</span>'; row.appendChild(inp); row.appendChild(b); box.appendChild(row);
      }}
    if(!any) box.innerHTML='<span class="muted">当前穿着没有可染色的衣服（可染：'+Object.values(D.items).filter(i=>i.sex===st.sex&&i.dye).map(i=>i.name).join('、')+'）</span>';
  }
  function bars(d){return D.dims.map(k=>'<div class="bar"><span>'+k+'</span><i style="width:'+(d[k]*10)+'%"></i><b>'+d[k]+'</b></div>').join('');}
  function renderInfo(){
    const ids=wearing(); const box=$('#info');
    if(!ids.length){box.innerHTML='<span class="muted">未穿衣装</span>';return;}
    const tot={}; D.dims.forEach(k=>tot[k]=0); ids.forEach(i=>D.dims.forEach(k=>tot[k]+=D.items[i].dims[k]));
    const sum=D.dims.reduce((a,k)=>a+tot[k],0);
    box.innerHTML='<b>全身五维合计</b>'+bars(tot).replace(/width:(\d+)%/g,(m,p)=>'width:'+Math.min(100,p/ids.length)+'%')+'<div class="muted">魅力（五维总分÷5，练气）= '+(sum/5).toFixed(1)+'；风格：'+[...new Set(ids.flatMap(i=>D.items[i].tags))].join('、')+'；气机：'+([...new Set(ids.map(i=>D.items[i].qi).filter(Boolean))].join('、')||'无')+'</div>';
  }
  function itemTip(it){return it.name+'\n五维 '+D.dims.map(k=>k+it.dims[k]).join(' ')+'\n风格 '+it.tags.join('/')+'  气机 '+(it.qi||'无')+'\n占用槽位 '+it.occupies.join('+')+(it.dye?'\n可染色':'')+(it.desc?'\n'+it.desc:'');}
  function buildUI(){
    const groups=[['outer','外搭'],['dress','连身/套装（占上衣+下装）'],['top','上衣'],['bottom','下装（裤/裙）'],['under','内衣（睡衣套）'],['swim','泳装'],['shoes','鞋'],['acc','发饰']];
    const sd=$('#slots'); sd.innerHTML='';
    for(const [g,label] of groups){
      const its=Object.entries(D.items).filter(([id,it])=>it.sex===st.sex&&it.group===g); if(!its.length)continue;
      const d=document.createElement('div');d.className='slot';d.innerHTML='<b>'+label+'</b>';
      for(const [id,it] of its){const b=document.createElement('button');b.dataset.item=id;b.title=itemTip(it);b.textContent=it.name+(it.dye?' 🎨':'');
        b.onclick=()=>{$('#msg').textContent=wear(id);render();};d.appendChild(b);
        const ln=document.createElement('div');ln.className='mini';ln.textContent='';}
      sd.appendChild(d);
    }
    const pd=$('#presets'); pd.innerHTML='';
    for(const p in D.presets[st.sex]){const b=document.createElement('button');b.textContent=p;b.dataset.preset=p;
      b.onclick=()=>{st.worn={};for(const id of D.presets[st.sex][p]) wear(id); $('#msg').textContent='预设：'+p; render();};pd.appendChild(b);}
    document.querySelectorAll('[data-sex]').forEach(b=>b.classList.toggle('on',b.dataset.sex===st.sex));
    const cat=$('#catalog'); cat.innerHTML='<tr><th>衣装</th><th>槽位</th><th>清雅</th><th>华贵</th><th>飒爽</th><th>妩媚</th><th>素朴</th><th>风格</th><th>气机</th></tr>'+
      Object.values(D.items).filter(i=>i.sex===st.sex).map(i=>'<tr><td>'+i.name+'</td><td>'+i.occupies.join('+')+'</td>'+D.dims.map(k=>'<td>'+i.dims[k]+'</td>').join('')+'<td>'+i.tags.join('/')+'</td><td>'+(i.qi||'-')+'</td></tr>').join('');
  }
  document.querySelectorAll('[data-sex]').forEach(b=>b.onclick=()=>{st.sex=b.dataset.sex;st.worn={};$('#msg').textContent='';buildUI();
      const first=Object.keys(D.presets[st.sex])[0]; render();});
  $('#showz').onchange=render;
  window.NIKKI={state:st,data:D,wear,render,buildUI};
  buildUI();
  const p0=D.presets.female['樱粉襦裙配鹤氅']; for(const id of p0) wear(id);
  const q=new URLSearchParams(location.search); if(q.get('sex')==='male'){st.sex='male';st.worn={};buildUI();for(const id of D.presets.male['玄衣远行'])wear(id);}
  await render(); document.body.dataset.ready='1';
}
window.addEventListener('DOMContentLoaded',()=>start().catch(e=>{console.error(e);document.body.dataset.error=String(e);}));
})();
