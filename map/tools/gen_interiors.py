#!/usr/bin/env python3
"""生成室内 tileset（assets/tiles/interior.png）与 5 张室内 Tiled JSON 地图（assets/tiles/interiors/*.json）。
全部程序绘制，无外部素材；配色沿用外门 tileset（gen_assets.py）。  python3 tools/gen_interiors.py
不改 waimen.json / tileset.png。"""
import json, os, zlib, random
from collections import deque
from PIL import Image, ImageDraw
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = 32
# 名称, 是否碰撞
TILES = [
 ('wood',0),('stone',0),('mat',0),('rug',0),('wall',1),('walltop',1),('window',1),('doormat',0),
 ('shelf',1),('scroll',1),('table',1),('desk',1),('cushion',0),('bed_head',1),('bed_foot',1),('screen',1),
 ('plant',1),('lantern',1),('stairs_up',0),('stairs_down',0),('counter',1),('stove',1),('jar',1),('cabinet',1),
 ('incense',1),('painting',1),('bench',1),('pillar',1),('railing',1),('dining',1),('sealed',1),('notice',1),
]
IDX = {n: i+1 for i, (n, _) in enumerate(TILES)}
WOOD = (184,140,98); WOOD_D = (160,118,80); BEAM = (130,86,56); PLASTER = (232,222,200)
DARK = (110,70,44); DARKER = (80,50,32); RED = (170,52,46); GOLD = (240,200,90)

def tile_img(name):
    im = Image.new('RGBA', (T, T), (0,0,0,0)); d = ImageDraw.Draw(im)
    rnd = random.Random(zlib.crc32(name.encode()))
    R_ = d.rectangle
    def speckle(base, cols, n):
        R_([0,0,T-1,T-1], fill=base)
        for _ in range(n):
            x, y = rnd.randrange(T), rnd.randrange(T); R_([x,y,x+1,y+1], fill=rnd.choice(cols))
    if name == 'wood':
        R_([0,0,T,T], fill=WOOD)
        for y in range(0,T,8): d.line([0,y,T,y], fill=WOOD_D)
        for y in range(0,T,8): d.line([(y*3)%T, y, (y*3)%T, y+7], fill=WOOD_D)
    elif name == 'stone':
        speckle((196,190,178),[(184,178,166),(206,200,190)],30); R_([0,0,T-1,T-1], outline=(168,162,150)); d.line([0,16,T,16], fill=(176,170,158))
    elif name == 'mat':
        R_([0,0,T,T], fill=(200,184,128))
        for x in range(0,T,4): d.line([x,0,x,T], fill=(186,170,114))
        R_([0,0,T-1,T-1], outline=(96,120,72), width=2)
    elif name == 'rug':
        R_([0,0,T,T], fill=(150,48,44)); R_([3,3,T-4,T-4], outline=(214,170,80)); d.ellipse([12,12,19,19], outline=(214,170,80))
    elif name == 'wall':
        R_([0,0,T,T], fill=PLASTER); R_([0,0,T,5], fill=BEAM); R_([0,T-5,T,T], fill=BEAM); d.line([T//2,5,T//2,T-5], fill=BEAM, width=2)
    elif name == 'walltop':
        R_([0,0,T,T], fill=(70,56,48)); R_([0,0,T,3], fill=(52,40,34))
        for y in range(6,T,8): d.line([0,y,T,y], fill=(84,68,58))
    elif name == 'window':
        R_([0,0,T,T], fill=PLASTER); R_([0,0,T,5], fill=BEAM); R_([0,T-5,T,T], fill=BEAM)
        R_([5,8,T-6,T-8], fill=(240,232,206), outline=DARK, width=2)
        for x in (11,16,21): d.line([x,8,x,T-8], fill=DARK)
        d.line([5,16,T-6,16], fill=DARK)
    elif name == 'doormat':
        R_([0,0,T,T], fill=WOOD); R_([3,4,T-4,T-4], fill=(150,96,60)); R_([3,4,T-4,T-4], outline=(120,72,44))
        d.polygon([(16,24),(10,16),(22,16)], fill=(240,220,160))
    elif name in ('shelf','scroll'):
        R_([2,1,T-3,T-2], fill=DARK); R_([4,3,T-5,T-4], fill=DARKER)
        for y in (3,13,23):
            R_([4,y+8,T-5,y+9], fill=DARK)
            x = 5
            while x < T-6:
                w = rnd.choice([2,3,3,4]); c = rnd.choice([(170,60,50),(60,90,140),(200,180,120),(80,120,80),(220,210,190)]) if name=='shelf' else (230,220,190)
                if name=='shelf': R_([x,y+1,x+w-1,y+7], fill=c)
                else: d.ellipse([x,y+3,x+4,y+7], fill=c); w = 5
                x += w + 1
    elif name == 'table':
        R_([1,8,T-2,T-6], fill=DARK); R_([2,9,T-3,T-9], fill=(150,100,62)); R_([3,T-6,5,T-1], fill=DARKER); R_([T-6,T-6,T-4,T-1], fill=DARKER)
    elif name == 'desk':
        R_([0,8,T-1,T-5], fill=DARKER); R_([1,9,T-2,T-9], fill=(120,74,46))
        R_([6,11,18,17], fill=(240,234,214)); d.line([8,13,16,13], fill=(60,60,60)); d.line([8,15,14,15], fill=(60,60,60))
        R_([22,10,25,16], fill=(40,40,40)); R_([2,T-5,4,T-1], fill=DARKER); R_([T-5,T-5,T-3,T-1], fill=DARKER)
    elif name == 'cushion':
        d.ellipse([6,8,T-7,T-6], fill=(176,60,56)); d.ellipse([10,12,T-11,T-10], fill=(206,90,76))
    elif name == 'bed_head':
        R_([2,4,T-3,T-1], fill=DARK); R_([4,8,T-5,T-1], fill=(240,236,226)); R_([7,10,T-8,17], fill=(250,250,250), outline=(200,196,186))
    elif name == 'bed_foot':
        R_([2,0,T-3,T-4], fill=DARK); R_([4,0,T-5,T-7], fill=(120,150,200)); d.line([4,6,T-5,6], fill=(100,128,176)); R_([2,T-4,5,T-1], fill=DARKER); R_([T-6,T-4,T-3,T-1], fill=DARKER)
    elif name == 'screen':
        for i in range(3):
            x = 2 + i*10; R_([x,2,x+8,T-3], fill=(236,228,204), outline=DARK)
            d.line([x+2,20,x+6,12], fill=(90,110,90)); d.ellipse([x+3,8,x+6,11], fill=(200,90,90))
    elif name == 'plant':
        R_([10,20,21,T-2], fill=(140,84,56)); R_([9,19,22,21], fill=(110,64,40))
        for (cx,cy,r) in [(16,12,7),(11,15,5),(21,15,5),(16,6,4)]: d.ellipse([cx-r,cy-r,cx+r,cy+r], fill=(60,130,80))
    elif name == 'lantern':
        R_([15,4,16,T-2], fill=DARKER); R_([10,T-3,21,T-1], fill=DARKER)
        d.ellipse([9,4,22,20], fill=RED); R_([12,3,19,5], fill=(60,40,30)); R_([12,19,19,21], fill=(60,40,30)); d.ellipse([13,8,18,15], fill=(250,200,120))
    elif name in ('stairs_up','stairs_down'):
        R_([0,0,T,T], fill=WOOD_D)
        for i, y in enumerate(range(2,T,6)):
            sh = (200-i*14,156-i*12,110-i*10) if name=='stairs_up' else (120+i*14,86+i*12,58+i*10)
            R_([2,y,T-3,y+4], fill=sh)
        d.polygon([(16,4),(11,11),(21,11)] if name=='stairs_up' else [(16,T-4),(11,T-11),(21,T-11)], fill=(250,240,200))
    elif name == 'counter':
        R_([0,6,T,T-2], fill=DARK); R_([0,6,T,12], fill=(150,100,62)); R_([0,T-3,T,T-1], fill=DARKER)
        d.ellipse([6,2,14,9], fill=(240,240,232)); d.ellipse([18,2,26,9], fill=(240,240,232)); d.ellipse([8,3,12,6], fill=(230,200,120))
    elif name == 'stove':
        R_([1,6,T-2,T-1], fill=(150,140,130)); R_([1,6,T-2,9], fill=(120,110,100)); d.ellipse([6,2,T-7,14], fill=(50,50,56)); d.ellipse([9,4,T-10,10], fill=(80,80,90))
        R_([10,20,21,T-3], fill=(40,30,30)); R_([12,23,19,T-4], fill=(240,140,60))
    elif name == 'jar':
        d.ellipse([7,8,T-8,T-2], fill=(120,80,60)); R_([11,5,20,10], fill=(100,64,48)); d.ellipse([10,14,15,19], fill=(150,104,80)); R_([12,18,19,22], fill=RED)
    elif name in ('cabinet','sealed'):
        R_([3,2,T-4,T-1], fill=DARK); R_([5,4,15,T-4], fill=(150,96,60)); R_([16,4,T-6,T-4], fill=(150,96,60))
        d.ellipse([13,15,15,17], fill=GOLD); d.ellipse([16,15,18,17], fill=GOLD)
        if name == 'sealed':
            R_([12,12,19,20], fill=(200,170,60)); d.line([5,10,T-6,22], fill=(230,220,180), width=2); d.line([5,22,T-6,10], fill=(230,220,180), width=2); R_([14,10,17,13], fill=RED)
    elif name == 'incense':
        d.ellipse([7,16,T-8,T-4], fill=(150,120,70)); R_([9,T-6,11,T-2], fill=(110,90,50)); R_([20,T-6,22,T-2], fill=(110,90,50))
        R_([8,14,T-9,18], fill=(176,146,90))
        for x in (13,16,19): d.line([x,6,x,15], fill=(200,60,40)); d.point((x,5), fill=(255,200,120))
        for y in range(0,5): d.point((15+(y%2), y), fill=(200,200,210))
    elif name == 'painting':
        R_([0,0,T,T], fill=PLASTER); R_([0,0,T,5], fill=BEAM); R_([0,T-5,T,T], fill=BEAM)
        R_([8,6,T-9,T-6], fill=(244,238,220), outline=(90,70,50)); d.line([11,22,16,12], fill=(60,60,60)); d.line([16,12,21,22], fill=(60,60,60)); d.ellipse([18,9,21,12], fill=RED)
    elif name == 'bench':
        R_([1,10,T-2,18], fill=(150,100,62)); R_([1,10,T-2,12], fill=(176,124,80)); R_([3,18,6,T-6], fill=DARKER); R_([T-7,18,T-4,T-6], fill=DARKER)
    elif name == 'pillar':
        R_([8,0,T-9,T-1], fill=(150,44,40)); R_([10,0,13,T-1], fill=(186,70,60)); R_([6,T-6,T-7,T-1], fill=(110,100,92)); R_([6,0,T-7,3], fill=(110,100,92))
    elif name == 'railing':
        R_([0,8,T,11], fill=DARK); R_([0,24,T,27], fill=DARK)
        for x in (2,10,18,26): R_([x,8,x+3,27], fill=(150,96,60))
    elif name == 'dining':
        R_([0,6,T-1,T-6], fill=DARK); R_([1,7,T-2,T-10], fill=(150,100,62))
        for cx in (9,22): d.ellipse([cx-5,9,cx+5,17], fill=(240,240,232)); d.ellipse([cx-3,11,cx+3,15], fill=(220,180,110))
        d.line([14,10,18,16], fill=DARKER)
    elif name == 'notice':
        R_([14,18,17,T-1], fill=DARKER); R_([3,3,T-4,20], fill=DARK); R_([5,5,T-6,18], fill=(214,190,140))
        R_([7,7,14,15], fill=(250,246,232)); R_([17,8,24,16], fill=(250,240,200)); R_([10,6,11,7], fill=RED); R_([20,7,21,8], fill=RED)
    else: raise ValueError(name)
    return im

def make_tileset():
    ts = Image.new('RGBA', (T*len(TILES), T), (0,0,0,0))
    for i, (n, _) in enumerate(TILES): ts.paste(tile_img(n), (i*T, 0))
    ts.save(f'{R}/assets/tiles/interior.png')

# ASCII 布局：#=墙顶  ==墙面  W=窗  P=字画  .=地板  ,=地毯  m=草席  D=出口  B=书架  S=卷轴架  T=桌  K=案几
# c=蒲团  h/f=床头/床尾  X=屏风  p=盆栽  L=灯笼  U/V=上/下楼梯  C=柜台  O=灶台  J=坛子  A=衣柜  I=香炉
# b=长凳  H=柱子  R=栏杆  Q=饭桌  Z=禁书柜（上锁） N=告示牌
LEG = {'#':'walltop','=':'wall','W':'window','P':'painting','D':'doormat','B':'shelf','S':'scroll','T':'table','K':'desk',
       'c':'cushion','h':'bed_head','f':'bed_foot','X':'screen','p':'plant','L':'lantern','U':'stairs_up','V':'stairs_down',
       'C':'counter','O':'stove','J':'jar','A':'cabinet','I':'incense','b':'bench','H':'pillar','R':'railing','Q':'dining','Z':'sealed','N':'notice'}
GROUND_ONLY = {'D','U','V'}               # 画在地面层的可走瓦片（蒲团 c 画在 objects 层但不碰撞）
FLOORS = {'.':None, ',':'rug', 'm':'mat'}

MAPS = {
 'library_f1': dict(name='藏书阁·一楼', floor='wood', loc='library', rows=[
  "##################",
  "#==W==P==W=====UU#",
  "#BBBB.,,,,,.SS...#",
  "#.....,,,,,......#",
  "#BBBB.,KKK,.BBBB.#",
  "#.....,,,,,......#",
  "#BBBB.,,,,,.BBBB.#",
  "#.....,,,,,......#",
  "#BBBB.,,,,,.BBBB.#",
  "#L....,,,,,.....p#",
  "#.....,,,,,......#",
  "#p....,,,,,.....L#",
  "########D#########"],
  spawns={'from_outer':(8,11,'up'),'from_f2':(15,2,'down')},
  doors=[('exit','出口 → 外门',[(8,12)],dict(to='outer',toX=28,toY=15,facing='down')),
         ('stairs_up','楼梯 → 二楼',[(15,1),(16,1)],dict(to='library_f2',spawn='from_f1'))],
  interacts=[('library_desk','借阅登记簿','desk',8,4,'登记簿上一行行是外门弟子的名字和借书日期。最近几页的墨迹格外新。'),
             ('missing_pages','缺页书架','bookshelf',13,8,'《青云阵法初解》少了好几页，裁口很齐，像是被人用刀小心割走的。'),
             ('shelf_f1','书架','bookshelf',2,4,'都是外门弟子常看的基础心法和草药图谱。'),
             ('scroll_rack','卷轴架','scroll',12,2,'卷轴上贴着「宗门历年大事记」的签条。')]),
 'library_f2': dict(name='藏书阁·二楼', floor='wood', loc='library_f2', rows=[
  "##################",
  "#=ZZ=W==P==W===VV#",
  "#................#",
  "#SSS.SSS..SSS.SS.#",
  "#................#",
  "#....,,,,,,,,....#",
  "#.L..,TTTTTT,..L.#",
  "#....,cccccc,....#",
  "#....,,,,,,,,....#",
  "#p..............p#",
  "#RRRRRRRRRRRRRRRR#",
  "##################"],
  spawns={'from_f1':(15,2,'down')},
  doors=[('stairs_down','楼梯 → 一楼',[(15,1),(16,1)],dict(to='library_f1',spawn='from_f2'))],
  interacts=[('sealed_case','禁书柜','sealed',2,1,'柜门贴着长老院的封条，锁孔边有新鲜的划痕。'),
             ('reading_table','阅览长案','table',8,6,'案上摊着一卷没收好的《丹方残篇》，烛泪还是软的。'),
             ('shelf_f2','卷轴架','scroll',6,3,'二楼的卷轴按年份码好，只有一格是空的。'),
             ('railing','栏杆','railing',8,10,'从栏杆往下看，一楼的书架排得整整齐齐。')]),
 'dorm': dict(name='外门居所·林晚的房间', floor='wood', loc='dorm', rows=[
  "##############",
  "#=A=W==P==W==#",
  "#h.......mmm.#",
  "#f..X....mKm.#",
  "#...X....mcm.#",
  "#...X........#",
  "#............#",
  "#.,,,,,.....p#",
  "#.,TT,,.....J#",
  "#p,,,,,......#",
  "######D#######"],
  spawns={'from_outer':(6,9,'up'),'bed':(2,2,'down')},
  doors=[('exit','出口 → 外门',[(6,10)],dict(to='outer',toX=30,toY=34,facing='down'))],
  interacts=[('bed','床','bed',1,2,'躺下歇了一会儿，气血恢复了。'),
             ('wardrobe','衣柜','wardrobe',2,1,''),
             ('writing_desk','书案','desk',10,3,'案上压着一封还没写完的家书，旁边是今天的修炼笔记。'),
             ('tea_table','茶桌','table',3,8,'壶里的茶还温着。')]),
 'elder': dict(name='长老院', floor='stone', loc='elder', rows=[
  "################",
  "#==P===PP===P==#",
  "#HS..I.....I.SH#",
  "#.....,KKK,....#",
  "#.....,,,,,....#",
  "#..c..,,,,,..c.#",
  "#H.c..,,,,,..cH#",
  "#..c..,,,,,..c.#",
  "#.....,,,,,....#",
  "#p....,,,,,...p#",
  "#L....,,,,,...L#",
  "########D#######"],
  spawns={'from_outer':(8,10,'up')},
  doors=[('exit','出口 → 外门',[(8,11)],dict(to='outer',toX=8,toY=14,facing='down'))],
  interacts=[('elder_desk','长老的案几','desk',8,3,'案上摊着外门名册，朱笔圈了几个名字。'),
             ('incense','香炉','incense',5,2,'檀香的味道很淡，香灰却积得很厚。'),
             ('painting','山水字画','painting',7,1,'题字是「守心」。落款是刘长老年轻时的名号。'),
             ('elder_scrolls','卷轴架','scroll',2,2,'都是宗门的往来文书，封口盖着长老院的印。')]),
 'canteen': dict(name='膳堂', floor='stone', loc='canteen', rows=[
  "##################",
  "#==W===W===W==W==#",
  "#OO.JJ..OO..JJ.OO#",
  "#CCCCCCCCCCCCCCCC#",
  "#...............N#",
  "#.bbbb.....bbbb..#",
  "#.QQQQ.....QQQQ..#",
  "#.bbbb.....bbbb..#",
  "#p..............p#",
  "#.QQQQ.....QQQQ..#",
  "#.bbbb.....bbbb.L#",
  "########D#########"],
  spawns={'from_outer':(8,10,'up')},
  doors=[('exit','出口 → 外门',[(8,11)],dict(to='outer',toX=10,toY=34,facing='down'))],
  interacts=[('food_counter','打饭柜台','food',8,3,'掌勺师兄给你盛了一碗灵米粥。热乎乎的，气血恢复了一些。'),
             ('notice','告示牌','notice',16,4,'告示：近日夜里不太平，戌时之后弟子不得独自出入后山。'),
             ('dining_table','饭桌','table',2,6,'桌上有人用筷子划了几个字，又抹掉了。')]),
}

def prop(n,v,t=None):
    t = t or ('bool' if isinstance(v,bool) else 'int' if isinstance(v,int) else 'float' if isinstance(v,float) else 'string')
    return {'name':n,'type':t,'value':v}

def build(mid, m):
    rows = m['rows']; H = len(rows); W = len(rows[0])
    assert all(len(r) == W for r in rows), (mid, [len(r) for r in rows])
    ground, obj = [], []
    for r in rows:
        for ch in r:
            if ch in FLOORS: ground.append(IDX[FLOORS[ch] or m['floor']]); obj.append(0)
            elif ch in GROUND_ONLY: ground.append(IDX[LEG[ch]]); obj.append(0)
            else: ground.append(IDX[m['floor']]); obj.append(IDX[LEG[ch]])
    coll = {IDX[n] for n, c in TILES if c}
    walk = lambda x, y: 0 <= x < W and 0 <= y < H and obj[y*W+x] not in coll
    oid = [0]
    def pt(name, typ, x, y, props):
        oid[0] += 1; return {'id':oid[0],'name':name,'type':typ,'x':x*T+T/2,'y':y*T+T/2,'width':0,'height':0,'point':True,'rotation':0,'visible':True,'properties':props}
    def rect(name, typ, tiles, props):
        xs = [t[0] for t in tiles]; ys = [t[1] for t in tiles]; oid[0] += 1
        return {'id':oid[0],'name':name,'type':typ,'x':min(xs)*T,'y':min(ys)*T,'width':(max(xs)-min(xs)+1)*T,'height':(max(ys)-min(ys)+1)*T,'rotation':0,'visible':True,'properties':props}
    spawns = [pt(k,'spawn',x,y,[prop('id',k),prop('facing',f)]) for k,(x,y,f) in m['spawns'].items()]
    doors = [rect(nm,'door',tiles,[prop('id',i)]+[prop(k,v) for k,v in p.items()]) for (i,nm,tiles,p) in m['doors']]
    inter = [pt(nm,'interact',x,y,[prop('id',i),prop('kind',k),prop('text',tx)]) for (i,nm,k,x,y,tx) in m['interacts']]
    # 自检：出生点可走、出生点不在门上、所有门与交互点从第一个出生点可达
    s0 = next(iter(m['spawns'].values())); seen = {(s0[0],s0[1])}; q = deque([(s0[0],s0[1])])
    while q:
        x, y = q.popleft()
        for dx, dy in ((1,0),(-1,0),(0,1),(0,-1)):
            n = (x+dx, y+dy)
            if n not in seen and walk(*n): seen.add(n); q.append(n)
    doortiles = {t for d in m['doors'] for t in d[2]}
    for k,(x,y,_) in m['spawns'].items(): assert walk(x,y) and (x,y) in seen and (x,y) not in doortiles, (mid,k)
    for d in m['doors']:
        for t in d[2]: assert walk(*t) and t in seen, (mid, d[0], t)
    for (i,_,_,x,y,_) in m['interacts']:
        assert any((x+dx,y+dy) in seen for dx in (-1,0,1) for dy in (-1,0,1)), (mid, i)
    tm = {'compressionlevel':-1,'height':H,'width':W,'infinite':False,'orientation':'orthogonal','renderorder':'right-down',
      'tiledversion':'1.10.2','version':'1.10','type':'map','tilewidth':T,'tileheight':T,'nextlayerid':6,'nextobjectid':oid[0]+1,
      'properties':[prop('id',mid),prop('name',m['name']),prop('loc',m['loc'])],
      'tilesets':[{'firstgid':1,'name':'interior','image':'../interior.png','imagewidth':T*len(TILES),'imageheight':T,'tilewidth':T,'tileheight':T,
        'columns':len(TILES),'tilecount':len(TILES),'tiles':[{'id':i,'properties':[prop('collides',True)]} for i,(n,c) in enumerate(TILES) if c]}],
      'layers':[
        {'id':1,'name':'ground','type':'tilelayer','width':W,'height':H,'x':0,'y':0,'opacity':1,'visible':True,'data':ground},
        {'id':2,'name':'objects','type':'tilelayer','width':W,'height':H,'x':0,'y':0,'opacity':1,'visible':True,'data':obj},
        {'id':3,'name':'spawns','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':spawns},
        {'id':4,'name':'doors','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':doors},
        {'id':5,'name':'interact','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':inter}]}
    json.dump(tm, open(f'{R}/assets/tiles/interiors/{mid}.json','w'), ensure_ascii=False)
    return len(seen)

make_tileset()
for mid, m in MAPS.items(): print('ok', mid, build(mid, m), 'reachable tiles')
