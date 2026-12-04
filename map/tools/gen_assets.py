#!/usr/bin/env python3
"""生成 tileset / 精灵 / Tiled JSON 地图。全部程序绘制，无外部素材。  python3 tools/gen_assets.py"""
import json, random, os, zlib
from collections import deque
from PIL import Image, ImageDraw
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
T = 32; W, H = 60, 45
random.seed(7)

TILES = ['grass','flower','road','dirt','plaza','steps','roof','wall','door','floor','tree','cliff','rock','gate','eave','rooftop']
COLLIDE = {'roof','wall','tree','cliff','rock','gate','eave'}
IDX = {n: i+1 for i, n in enumerate(TILES)}
def tile_img(name):
    im = Image.new('RGBA', (T, T)); d = ImageDraw.Draw(im)
    rnd = random.Random(zlib.crc32(name.encode()))
    def speckle(base, cols, n):
        d.rectangle([0,0,T-1,T-1], fill=base)
        for _ in range(n):
            x, y = rnd.randrange(T), rnd.randrange(T); d.rectangle([x,y,x+1,y+1], fill=rnd.choice(cols))
    if name == 'grass': speckle((96,150,84), [(86,138,76),(108,162,92),(80,128,70)], 40)
    elif name == 'flower':
        speckle((96,150,84), [(86,138,76),(108,162,92)], 30)
        for _ in range(3):
            x, y = rnd.randrange(4,28), rnd.randrange(4,28); d.rectangle([x,y,x+2,y+2], fill=rnd.choice([(250,230,120),(250,250,250),(240,160,190)]))
    elif name == 'road':
        speckle((176,170,160), [(160,154,146),(190,184,175),(150,146,140)], 50)
        for g in range(0,T,16): d.line([g,0,g,T], fill=(150,146,138)); d.line([0,g,T,g], fill=(150,146,138))
    elif name == 'dirt': speckle((176,146,104), [(160,130,92),(190,160,118)], 45)
    elif name == 'plaza':
        speckle((214,208,196), [(204,198,186),(224,218,206)], 30); d.rectangle([0,0,T-1,T-1], outline=(190,184,172))
    elif name == 'steps':
        speckle((150,150,156), [(130,130,138),(168,168,174)], 40)
        for y in (0,10,21): d.rectangle([0,y,T,y+2], fill=(112,112,122)); d.rectangle([0,y+3,T,y+4], fill=(176,176,184))
    elif name == 'roof':
        d.rectangle([0,0,T,T], fill=(70,92,122))
        for y in range(0,T,8):
            d.line([0,y,T,y], fill=(48,66,92), width=2)
            for x in range(0 if (y//8)%2==0 else 8,T,16): d.line([x,y,x,y+8], fill=(88,112,146))
    elif name == 'eave':
        d.rectangle([0,0,T,T], fill=(70,92,122)); d.rectangle([0,T-10,T,T], fill=(40,52,74)); d.rectangle([0,T-4,T,T], fill=(120,80,52))
    elif name == 'wall':
        d.rectangle([0,0,T,T], fill=(232,222,200)); d.rectangle([0,0,T,5], fill=(130,86,56)); d.rectangle([0,T-4,T,T], fill=(130,86,56))
        d.line([T//2,5,T//2,T-4], fill=(130,86,56), width=2)
    elif name == 'door':
        speckle((176,146,104), [(160,130,92)], 20)
        d.rectangle([4,0,T-5,T], fill=(120,72,44)); d.rectangle([7,3,T-8,T], fill=(150,96,60)); d.ellipse([20,16,24,20], fill=(240,200,90))
    elif name == 'floor':
        d.rectangle([0,0,T,T], fill=(184,140,98))
        for y in range(0,T,8): d.line([0,y,T,y], fill=(160,118,80))
    elif name == 'tree':
        speckle((96,150,84), [(86,138,76)], 20); d.rectangle([13,18,18,30], fill=(100,70,46))
        for (cx,cy,r,c) in [(16,12,11,(46,110,66)),(10,15,8,(56,124,74)),(22,15,8,(56,124,74)),(16,8,7,(70,140,86))]: d.ellipse([cx-r,cy-r,cx+r,cy+r], fill=c)
    elif name == 'cliff':
        d.rectangle([0,0,T,T], fill=(104,100,110))
        for _ in range(14):
            x,y=rnd.randrange(T),rnd.randrange(T); d.polygon([(x,y),(x+8,y+3),(x+4,y+10)], fill=rnd.choice([(88,84,96),(124,120,130),(76,72,84)]))
    elif name == 'rock':
        speckle((96,150,84), [(86,138,76)], 20); d.ellipse([5,10,27,28], fill=(128,128,136)); d.ellipse([9,12,22,20], fill=(156,156,164))
    elif name == 'gate':
        speckle((176,170,160), [(160,154,146)], 25); d.rectangle([6,0,26,T], fill=(170,52,46)); d.rectangle([6,0,26,5], fill=(40,40,48))
    elif name == 'rooftop':
        d.rectangle([0,0,T,T], fill=(86,108,138))
        for y in range(0,T,8): d.line([0,y,T,y], fill=(62,82,110), width=2)
    return im
ts = Image.new('RGBA', (T*len(TILES), T))
for i, n in enumerate(TILES): ts.paste(tile_img(n), (i*T, 0))
ts.save(f'{R}/assets/tiles/tileset.png')

ground = [[IDX['grass']]*W for _ in range(H)]
obj = [[0]*W for _ in range(H)]
for y in range(H):
    for x in range(W):
        if random.random() < 0.07: ground[y][x] = IDX['flower']
def road(x1,y1,x2,y2,tile='road',wid=1):
    for x in range(min(x1,x2), max(x1,x2)+1):
        for y in range(min(y1,y2), max(y1,y2)+1):
            for dx in range(wid):
                for dy in range(wid):
                    if x+dx < W and y+dy < H: ground[y+dy][x+dx] = IDX[tile]; obj[y+dy][x+dx] = 0

# 地点（入口格坐标取自 第一章地图布局_v1.md §2）
LOC = {
 'watch':('守山哨',50,13,'indoor'), 'steps':('后山石阶',30,8,'wild'), 'elder':('长老院',8,14,'indoor'),
 'library':('藏书阁',28,15,'indoor'), 'plaza':('演武坪',29,24,'plaza'), 'enforce':('执法堂',49,25,'indoor'),
 'pill':('丹房',9,25,'indoor'), 'canteen':('膳堂',10,34,'indoor'), 'dorm':('外门居所',30,34,'indoor'),
 'gate':('山门',30,42,'exit'), 'trail':('后山道口',52,4,'exit'), 'moon_cliff':('望月崖',6,3,'wild'),
 'dorm_roof':('居所屋顶',30,33,'indoor'), 'library_f2':('藏书阁二楼',28,14,'indoor'), 'library_out':('藏书阁外',28,17,'plaza'),
}
road(3,19,57,20); road(14,20,14,36); road(40,20,40,36); road(14,29,40,29); road(10,36,40,36)
road(9,26,14,26); road(40,26,49,26); road(30,36,30,41)
road(8,15,8,19); road(28,16,28,19); road(50,14,50,19); road(30,43,30,43)
for y in range(21,28):
    for x in range(24,35): ground[y][x] = IDX['plaza']
road(35,11,35,18,'steps'); road(34,5,36,11,'steps')
road(26,8,36,8,'steps',2); road(36,5,52,5,'steps'); road(52,4,52,4,'steps')
road(6,8,26,8,'dirt'); road(6,3,6,8,'dirt'); road(3,3,8,4,'dirt')
road(20,16,20,19,'dirt'); road(20,16,28,16,'dirt')   # 后墙小路 (20,18)->(26,16)

def building(lid, w, h=4):
    name,x,y,_ = LOC[lid]; x0=x-w//2; x1=x+w//2
    for yy in range(y-h+1, y+1):
        for xx in range(x0, x1+1):
            if yy <= y-2: obj[yy][xx] = IDX['roof'] if yy == y-3 else IDX['eave']
            elif yy == y-1:
                ground[yy][xx] = IDX['floor']; obj[yy][xx] = IDX['wall'] if xx in (x0,x1) else 0
            else: obj[yy][xx] = IDX['wall']; ground[yy][xx] = IDX['road']
    obj[y][x] = 0; ground[y][x] = IDX['door']
for lid,w in [('watch',5),('elder',5),('library',7),('enforce',5),('pill',5),('canteen',5),('dorm',7)]: building(lid,w)
for y in (41,42):
    for x in (28,32): obj[y][x] = IDX['gate']
for x in (28,32): obj[40][x] = IDX['roof']
for x in range(W):
    for y in (0,1): obj[y][x] = IDX['cliff']
for y in range(H):
    for x in (0,W-1): obj[y][x] = IDX['tree']
for x in range(W):
    if not (29 <= x <= 31):
        obj[H-1][x] = IDX['tree']; obj[H-2][x] = IDX['tree'] if x%2==0 else IDX['rock']
for x in range(48,57): obj[3][x] = IDX['cliff'] if x not in (51,52,53) else 0
for x in (51,53): obj[4][x] = IDX['gate']
for x in range(3,10): obj[2][x] = IDX['cliff']
def near(x,y,r=2):
    for dy in range(-r,r+1):
        for dx in range(-r,r+1):
            xx,yy=x+dx,y+dy
            if 0<=xx<W and 0<=yy<H and (ground[yy][xx] in (IDX['road'],IDX['dirt'],IDX['plaza'],IDX['steps'],IDX['floor'],IDX['door']) or obj[yy][xx] in (IDX['roof'],IDX['eave'],IDX['wall'])): return True
    return False
for y in range(2,H-2):
    for x in range(1,W-1):
        if obj[y][x]==0 and ground[y][x] in (IDX['grass'],IDX['flower']) and not near(x,y,2):
            if 26<=x<=40 and 5<=y<=11:
                if random.random()<0.10: obj[y][x]=IDX['rock']
            elif random.random()<0.13: obj[y][x]=IDX['tree']
KEY = [(x,y) for (_,x,y,_) in LOC.values()] + [(32,9),(31,33),(52,4),(30,43),(29,42),(31,42)]
for (x,y) in KEY:
    for dx in (-1,0,1):
        for dy in (-1,0,1):
            if obj[y+dy][x+dx] in (IDX['tree'],IDX['rock']): obj[y+dy][x+dx]=0
for x in range(4,9):
    for y in range(3,6): obj[y][x]=0; ground[y][x]=IDX['dirt']

def walk(x,y): return 0<=x<W and 0<=y<H and obj[y][x]==0
start=(50,14); seen={start}; q=deque([start])
while q:
    x,y=q.popleft()
    for dx,dy in((1,0),(-1,0),(0,1),(0,-1)):
        n=(x+dx,y+dy)
        if n not in seen and walk(*n): seen.add(n); q.append(n)
for lid,(nm,x,y,k) in LOC.items(): assert (x,y) in seen, (lid,nm,'unreachable')
for p in [(32,9),(31,33),(28,16),(20,18),(26,16),(30,43),(28,33),(29,33),(32,33)]: assert p in seen, p

def flat(g): return [v for row in g for v in row]
def prop(n,v,t=None):
    t = t or ('bool' if isinstance(v,bool) else 'int' if isinstance(v,int) else 'string')
    return {'name':n,'type':t,'value':v}
oid=[0]
def pt(name,typ,x,y,props=()):
    oid[0]+=1; return {'id':oid[0],'name':name,'type':typ,'x':x*T+T/2,'y':y*T+T/2,'width':0,'height':0,'point':True,'rotation':0,'visible':True,'properties':list(props)}
def rect(name,typ,x,y,w,h,props=()):
    oid[0]+=1; return {'id':oid[0],'name':name,'type':typ,'x':x*T,'y':y*T,'width':w*T,'height':h*T,'rotation':0,'visible':True,'properties':list(props)}
locs=[]
for lid,(nm,x,y,k) in LOC.items():
    ps=[prop('id',lid),prop('kind',k)]
    if lid=='dorm': ps.append(prop('spots','[[28,33],[29,33],[32,33]]'))
    locs.append(pt(nm,'location',x,y,ps))
trig=[
 pt('巡夜铃停','trigger',30,8,[prop('id','patrol_bell'),prop('mode','auto'),prop('cond','{"day":1,"period":"night","notFlag":"n1_1_done"}')]),
 pt('断剑鞘','trigger',30,8,[prop('id','sword_sheath'),prop('mode','auto'),prop('cond','{"flag":"n1_1_done","notFlag":"has_sheath"}')]),
 pt('白色丝线','trigger',32,9,[prop('id','white_thread'),prop('mode','interact'),prop('cond','{"flag":"n1_1_done","notFlag":"clue_thread"}')]),
 pt('缺页书架','trigger',28,15,[prop('id','library_shelf'),prop('mode','interact'),prop('cond','{"dayMin":5}')]),
 pt('屋顶梯子','trigger',31,33,[prop('id','dorm_ladder'),prop('mode','interact'),prop('cond','{"period":"night","affectionMin":["shen_qingwu",120]}')]),
 pt('二楼锁门','trigger',28,14,[prop('id','library_f2_door'),prop('mode','interact'),prop('cond','{"period":"night","dayMin":6}')]),
 pt('山门出口','exit',30,42,[prop('id','exit_town'),prop('target','青石镇'),prop('unlockFlag','n1_4_done'),prop('lockedHint','执事说山下最近不太平，先别下山。'),prop('radius',1.6,'float')]),
 pt('后山出口','exit',52,4,[prop('id','exit_hill'),prop('target','后山'),prop('unlockFlag','n1_6_done'),prop('lockedHint','后山夜里有异响，长老说先别进去。'),prop('radius',1.6,'float')]),
 pt('望月崖','trigger',6,3,[prop('id','moon_cliff_hook'),prop('mode','auto'),prop('cond','{"day":15,"period":"night"}')]),
]
zones=[rect('后山石阶遇敌区','encounter',26,5,15,7,[prop('period','night'),prop('enemy','山道野狐'),prop('count',3)])]
tm = {'compressionlevel':-1,'height':H,'width':W,'infinite':False,'orientation':'orthogonal','renderorder':'right-down',
 'tiledversion':'1.10.2','version':'1.10','type':'map','tilewidth':T,'tileheight':T,'nextlayerid':7,'nextobjectid':oid[0]+1,
 'properties':[prop('name','青云宗外门')],
 'tilesets':[{'firstgid':1,'name':'tileset','image':'tileset.png','imagewidth':T*len(TILES),'imageheight':T,'tilewidth':T,'tileheight':T,'columns':len(TILES),'tilecount':len(TILES),
   'tiles':[{'id':i,'properties':[prop('collides',True)]} for i,n in enumerate(TILES) if n in COLLIDE]}],
 'layers':[
  {'id':1,'name':'ground','type':'tilelayer','width':W,'height':H,'x':0,'y':0,'opacity':1,'visible':True,'data':flat(ground)},
  {'id':2,'name':'objects','type':'tilelayer','width':W,'height':H,'x':0,'y':0,'opacity':1,'visible':True,'data':flat(obj)},
  {'id':3,'name':'locations','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':locs},
  {'id':4,'name':'triggers','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':trig},
  {'id':5,'name':'zones','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':zones},
  {'id':6,'name':'spawns','type':'objectgroup','x':0,'y':0,'opacity':1,'visible':True,'draworder':'topdown','objects':[pt('林晚','player',50,14)]}]}
json.dump(tm, open(f'{R}/assets/tiles/waimen.json','w'), ensure_ascii=False)

def sheet(path, hair, robe, skin=(250,220,190), trim=None, hairstyle='long', extra=None):
    fw,fh = 32,40; im = Image.new('RGBA',(fw*3, fh*4)); d = ImageDraw.Draw(im)
    for row,dirn in enumerate(['down','left','right','up']):
        for col in range(3):
            ox,oy = col*fw, row*fh; bob = -1 if col==1 else 0
            lo = 2 if col==1 else (-2 if col==2 else 0)
            def Rc(x0,y0,x1,y1,c): d.rectangle([ox+x0,oy+y0+bob,ox+x1,oy+y1+bob],fill=c)
            d.ellipse([ox+6,oy+fh-8,ox+25,oy+fh-2], fill=(0,0,0,60))
            d.rectangle([ox+11,oy+31,ox+14,oy+36+lo],fill=(60,50,60)); d.rectangle([ox+17,oy+31,ox+20,oy+36-lo],fill=(60,50,60))
            if hairstyle=='long' and dirn=='up': Rc(9,11,22,28,hair)
            Rc(9,18,22,32,robe)
            if trim: Rc(9,18,22,20,trim); Rc(15,18,16,32,trim)
            Rc(7,19,9,28,robe); Rc(22,19,24,28,robe); Rc(7,28,9,29,skin); Rc(22,28,24,29,skin)
            Rc(10,5,21,17,skin)
            dark=(40,30,40)
            if dirn=='down': Rc(12,11,13,12,dark); Rc(18,11,19,12,dark)
            elif dirn=='left': Rc(11,11,12,12,dark)
            elif dirn=='right': Rc(19,11,20,12,dark)
            Rc(9,3,22,8,hair)
            if dirn=='up': Rc(9,3,22,17,hair)
            elif dirn=='left': Rc(15,5,22,16,hair)
            elif dirn=='right': Rc(9,5,16,16,hair)
            else: Rc(9,5,11,15,hair); Rc(20,5,22,15,hair)
            if hairstyle=='long' and dirn!='up': Rc(8,14,10,26,hair); Rc(21,14,23,26,hair)
            if hairstyle=='bun': Rc(13,0,18,4,hair)
            if hairstyle=='beard' and dirn=='down': Rc(12,15,19,19,(230,230,230))
            if extra: extra(d,ox,oy+bob,dirn)
    im.save(path)
def crown(d,ox,oy,dirn): d.rectangle([ox+12,oy+1,ox+19,oy+3],fill=(230,230,245))
S = f'{R}/assets/sprites/'
# 注意：下面 7 张 32×40 像素小人已被 tools/gen_chibi.py 的 64×80 Q版小人取代（见 docs/立绘转Q版规范.md）。
# 仅当 LEGACY_SPRITES=1 才重新生成旧版，默认不覆盖。
import os as _os
if _os.environ.get('LEGACY_SPRITES') != '1':
    sheet = lambda *a, **k: None
sheet(S+'linwan.png',(52,40,56),(240,238,228),trim=(120,150,200),extra=crown)
sheet(S+'shen.png',(40,50,70),(60,92,84),trim=(220,220,200))
sheet(S+'su.png',(140,84,56),(236,170,120),trim=(255,240,200),hairstyle='bun')
sheet(S+'ye.png',(60,40,60),(120,70,150),trim=(240,200,90))
sheet(S+'liu.png',(235,235,235),(130,110,80),trim=(200,180,120),hairstyle='beard')
sheet(S+'wen.png',(40,40,50),(70,78,90),trim=(180,170,120),hairstyle='bun')
sheet(S+'zhao.png',(60,50,40),(150,150,170),hairstyle='bun')
fx = Image.new('RGBA',(32,32)); d=ImageDraw.Draw(fx)
d.ellipse([4,12,26,26],fill=(224,120,50)); d.polygon([(20,12),(30,8),(26,18)],fill=(224,120,50)); d.polygon([(22,10),(24,2),(27,10)],fill=(224,120,50))
d.polygon([(4,16),(0,6),(10,14)],fill=(250,240,230)); d.ellipse([25,12,27,14],fill=(20,20,20)); d.rectangle([8,24,10,29],fill=(120,60,30)); d.rectangle([18,24,20,29],fill=(120,60,30))
fx.save(S+'fox.png')
print('ok', len(seen), 'reachable tiles')
