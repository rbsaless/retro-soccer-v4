"""Poses extras do pack v2 (carrinho, queda, mergulho, cabeceio, passe,
goleiro pronto), mesmo modelo/kits/render do gerar_jogador_v2.py.
Uso: pip install numpy pillow && python gerar_poses_extras_v2.py
Gera sprites_v2_<kit>_extra.png (16 colunas x 8 direções) e previa_extras.png."""
import numpy as np, math
from multiprocessing import Pool
from PIL import Image, ImageDraw, ImageFont, ImageFilter

UW, UH, ESC, SS = 80, 96, 2, 3          # quadro em unidades, pixels por unidade, suavização
W, H, K = UW*ESC, UH*ESC, ESC*SS
CHAO = (UH-7)*ESC                        # linha dos pés no quadro (178)
def rx(a): c,s=math.cos(a),math.sin(a); return np.array([[1,0,0],[0,c,-s],[0,s,c]])
def ry(a): c,s=math.cos(a),math.sin(a); return np.array([[c,0,s],[0,1,0],[-s,0,c]])
def rz(a): c,s=math.cos(a),math.sin(a); return np.array([[c,-s,0],[s,c,0],[0,0,1]])
V = lambda *a: np.array(a,float)
def unit(v): return v/np.linalg.norm(v)
PITCH=math.radians(14)

# ---------- UNIFORMES (num: qualquer número de 0 a 99) ----------
KITS={
 "rubro_negro":dict(camisa=(196,14,28),listra=(30,26,28),manga=(196,14,28),calcao=(236,236,232),meia=(186,12,26),faixa=(240,240,240),pele=(150,96,66),cabelo=(34,25,22),num=9,cor_num=(248,248,244),borda=(20,16,18),barba=True),
 "amarelo":dict(camisa=(244,200,22),listra=None,manga=(244,200,22),calcao=(30,62,158),meia=(234,234,230),faixa=(20,138,68),pele=(190,130,90),cabelo=(66,44,28),num=10,cor_num=(24,50,130),borda=(20,120,60),barba=False),
 "azul":dict(camisa=(22,90,166),listra=None,manga=(22,90,166),calcao=(234,234,230),meia=(20,50,126),faixa=(240,240,240),pele=(222,170,130),cabelo=(150,108,60),num=7,cor_num=(248,248,244),borda=(12,30,70),barba=False),
}
DIG=["01110100011000110001100011000101110","00100011000010000100001000010001110","01110100010000100010001000100011111",
     "11110000010000101110000010000111110","00010001100101010010111110001000010","11111100001111000001000011000101110",
     "00110010001000011110100011000101110","11111000010001000100010000100001000","01110100011000101110100011000101110",
     "01110100011000101111000010001001100"]

def pose(nome,f):
    p=dict(pernaE=(0,4),pernaD=(0,4),bracoE=(3,16,10),bracoD=(3,16,10),incl=1,sobe=0)
    if nome=="parado": p["sobe"]=[0,.4][f]
    if nome=="correndo":
        t=f/8*2*math.pi
        for l,fase in (("E",0),("D",math.pi)):
            s,c=math.sin(t+fase),math.cos(t+fase)
            p["perna"+l]=(38*s,18+72*max(0,c)); p["braco"+l]=(-42*s,75,11)
        p["incl"]=11; p["sobe"]=1.6*abs(math.cos(t))
    if nome=="chute":
        hip,knee,b,inc=[(-30,82,25,9),(-42,108,40,9),(24,30,32,0),(70,8,16,-8)][f]
        p.update(pernaD=(hip,knee),pernaE=(6,18),bracoE=(b,35,48),bracoD=(-b,35,30),incl=inc)
    if nome=="comemorando":
        a=[148,164][f]
        p.update(bracoE=(10,18,a),bracoD=(10,18,a),sobe=f*3,pernaE=(8*f,28*f),pernaD=(-4*f,32*f),incl=-3)
    # ---- poses extras (mesmo modelo) ----
    # giroX: inclina o corpo inteiro p/ trás (carrinho/queda);
    # giroZ: rola o corpo p/ o lado (mergulho do goleiro, cabeça p/ +x).
    if nome=="carrinho":
        # entrada, deslize, deslize fundo, recuperação
        dados=[dict(sobe=-13,incl=-18,giroX=-22,pernaD=(62,28),pernaE=(8,72),bracoE=(-38,25,52),bracoD=(30,42,34)),
               dict(sobe=-27,incl=-30,giroX=-42,pernaD=(40,6),pernaE=(72,112),bracoE=(-58,18,58),bracoD=(22,48,36)),
               dict(sobe=-29,incl=-34,giroX=-50,pernaD=(46,4),pernaE=(80,118),bracoE=(-64,14,62),bracoD=(14,54,40)),
               dict(sobe=-15,incl=-16,giroX=-24,pernaD=(44,82),pernaE=(4,96),bracoE=(-30,30,46),bracoD=(36,38,30))]
        p.update(dados[f])
    if nome=="queda":
        # caindo, caído de costas/lado, levantando
        dados=[dict(sobe=-17,incl=-24,giroX=-38,pernaD=(42,64),pernaE=(18,88),bracoE=(-20,30,74),bracoD=(-20,30,74)),
               dict(sobe=-32,incl=-30,giroX=-66,pernaD=(52,82),pernaE=(24,96),bracoE=(-34,24,82),bracoD=(-10,38,78)),
               dict(sobe=-17,incl=-18,giroX=-26,pernaD=(18,112),pernaE=(56,88),bracoE=(-42,22,42),bracoD=(30,44,34))]
        p.update(dados[f])
    if nome=="mergulho":
        # impulso, voo estendido, queda no chão; braços p/ +x (lado do voo)
        dados=[dict(sobe=-5,incl=6,giroZ=-36,pernaD=(-6,26),pernaE=(4,34),bracoE=(0,6,162),bracoD=(0,6,162)),
               dict(sobe=11,incl=2,giroZ=-82,pernaD=(-4,14),pernaE=(3,20),bracoE=(0,4,164),bracoD=(0,4,164)),
               dict(sobe=-23,incl=-4,giroZ=-88,pernaD=(10,44),pernaE=(22,58),bracoE=(0,10,158),bracoD=(0,16,152))]
        p.update(dados[f])
    if nome=="cabeca":
        dados=[dict(sobe=5,incl=-10,pernaD=(-24,66),pernaE=(16,48),bracoE=(-34,40,44),bracoD=(-34,40,44)),
               dict(sobe=7,incl=9,pernaD=(-30,74),pernaE=(10,56),bracoE=(-44,34,50),bracoD=(-44,34,50))]
        p.update(dados[f])
    if nome=="passe":
        dados=[dict(sobe=0,incl=5,pernaD=(-22,72),pernaE=(5,16),bracoE=(18,38,42),bracoD=(-18,38,30)),
               dict(sobe=0,incl=2,pernaD=(38,14),pernaE=(6,18),bracoE=(26,34,46),bracoD=(-26,34,32))]
        p.update(dados[f])
    if nome=="goleiro":
        # posição de espera: joelhos dobrados, braços abertos e baixos
        dados=[dict(sobe=-7,incl=17,pernaD=(14,38),pernaE=(14,38),bracoE=(34,26,52),bracoD=(34,26,52)),
               dict(sobe=-8,incl=19,pernaD=(16,42),pernaE=(16,42),bracoE=(38,22,56),bracoD=(38,22,56))]
        p.update(dados[f])
    return p

# ---------- MODELO ----------
def montar(p,kit):
    P=[]
    def bola(c,r,mat,o=None): P.append((c,V(*r) if np.iterable(r) else V(r,r,r),mat,c if o is None else o))
    def osso(a,b,r0,r1,mat,t0=0,t1=1,n=24,o=None):
        for i in range(n+1):
            t=t0+(t1-t0)*i/n; bola(a+(b-a)*t,r0+(r1-r0)*t,mat,o)
    q=V(0,39+p["sobe"],0); T=rx(math.radians(p["incl"]))
    tr=lambda x,y,z=0: q+T@V(x,y,z)
    # tronco em V, peito, trapézio e quadril
    for i in range(45):
        y=2+i/44*21; t=i/44
        bola(tr(0,y),(np.interp(t,[0,.25,.65,.85,1],[6.3,5.8,7.9,8.5,5.6]),1.7,np.interp(t,[0,.25,.65,1],[4.4,4.0,5.1,3.0])),"camisa",q)
    for s in (1,-1):
        bola(tr(3.1*s,17,1.9),(3.8,3.6,3.2),"camisa",q)
        bola(tr(2.6*s,21.8,-.4),(3.4,2.0,2.6),"camisa",q)
        bola(tr(2.8*s,1,-1.9),(3.5,3.8,3.1),"calcao",q)
    for i in range(12): bola(tr(0,.9+i*.38),(6.5,1.4,4.65),"calcao",q)
    for s,l in ((1,"E"),(-1,"D")):
        # perna: coxa, joelho, panturrilha, meião e chuteira
        h,k=map(math.radians,p["perna"+l])
        a=q+V(3.5*s,0,0); R1=rx(-h); R2=rx(-h+k)
        j=a+R1@V(0,-18,0); t=j+R2@V(0,-17.5,0)
        osso(a,j,3.8,2.3,"pele"); bola(a+(j-a)*.68+R1@V(0,0,.7),(2.5,4.4,2.5),"pele")
        bola(j+R2@V(0,0,.15),2.25,"pele")
        osso(a,j,4.2,3.4,"calcao",0,.6); osso(a,j,3.45,3.55,"barra",.58,.62,4)
        osso(a+V(3.5*s,0,0),j+V(2.75*s,0,0),1.0,.9,"vivo",.02,.56)
        osso(j,t,2.35,1.35,"pele"); bola(j+(t-j)*.27+R2@V(0,0,-.9),(2.6,4.4,2.7),"pele")
        osso(j,t,2.6,1.75,"meia",.2,1); bola(j+(t-j)*.3+R2@V(0,0,-.85),(2.75,3.9,2.8),"meia")
        osso(j,t,2.68,2.64,"faixa",.22,.25,4)
        pe=lambda x,y,z: t+R2@V(x,y,z)
        osso(pe(0,-.7,-.5),pe(0,-1.6,4.6),2.15,1.55,"chuteira",n=20)
        osso(pe(0,-2.5,-1.0),pe(0,-2.6,5.0),1.1,.95,"sola",n=24)
        for z in (-1,1.2,3.4):
            for x in (-.9,.9): bola(pe(x,-3.5,z),.5,"trava")
        for i in range(3): bola(pe(0,.75-i*.35,1.2+i*1.0),(.95,.25,.3),"cadarco")
        for x in (-1.75,1.75): osso(pe(x,-1.7,0),pe(x*.85,-.8,2.8),.45,.35,"cadarco",n=12)
        # braço: ombro, bíceps, antebraço e mão com dedos
        om,cot,ab=map(math.radians,p["braco"+l])
        o=tr(7.8*s,20.1); R=T@rz(s*ab); A=R@rx(-om); B=R@rx(-om-cot)
        c=o+A@V(0,-12,0); m=c+B@V(0,-10.5,0)
        bola(o+V(.2*s,-.5,0),(2.85,2.8,2.9),"manga")
        osso(o,c,2.5,1.75,"pele"); bola(o+(c-o)*.55+A@V(0,0,.4),(1.9,3.6,2.0),"pele")
        osso(o,c,3.05,2.5,"manga",0,.52); osso(o,c,2.75,2.65,"barra",.5,.57,5)
        osso(c,m,1.8,1.0,"pele"); bola(c+(m-c)*.24,(1.8,3.2,1.8),"pele")
        mao=lambda x,y,z=0: m+B@V(x,y,z)
        bola(mao(0,-1.3),(1.05,1.7,1.45),"pele")
        for z in (-.9,0,.9): osso(mao(0,-2.2,z),mao(-.5*s,-3.9,z*1.05),.55,.4,"pele",n=8)
        osso(mao(-.4*s,-.9,1.1),mao(-.8*s,-2.4,1.9),.6,.45,"pele",n=8)
    # pescoço, gola e cabeça
    osso(tr(0,21.5),tr(0,27.5,.3),2.55,2.2,"pele")
    osso(tr(0,22.4),tr(0,23.6,.1),3.05,2.75,"barra",n=6)
    c=tr(0,31.3,.4); at=lambda x,y,z: c+V(x,y,z)
    bola(c,(4.4,5.4,4.8),"cabeca")
    bola(at(0,-2.6,1),(3.4,2.8,3.6),"cabeca",c); bola(at(0,-4.1,3.2),(1.5,1.1,1.3),"cabeca",c)
    bola(at(0,2.5,-.8),(4.55,3.45,4.7),"cabelo")
    for s in (1,-1):
        bola(at(4.35*s,-.3,-.4),(.9,1.6,1.15),"pele"); bola(at(5.0*s,-.3,-.2),(.4,.85,.55),"orelha")
        bola(at(1.75*s,.25,4.45),(1.0,.58,.5),"branco"); bola(at(1.68*s,.22,4.82),(.48,.52,.32),"iris")
        bola(at(1.75*s,.85,4.55),(1.15,.3,.55),"palpebra")
        osso(at(.7*s,1.45,4.75),at(2.9*s,1.6,4.3),.38,.3,"sobrancelha",n=10)
        bola(at(.6*s,-1.55,5.0),.5,"narina")
    osso(at(0,.6,4.55),at(0,-1.25,5.3),.48,.78,"pele",n=12)
    bola(at(0,-2.75,4.35),(1.35,.36,.6),"labio"); bola(at(0,-3.35,4.3),(1.15,.46,.62),"labio2")
    # Giro do corpo inteiro (carrinho/queda/mergulho) ao redor do quadril,
    # com os raios dos elipsoides permutados p/ acompanhar a rotação.
    for chave,matriz,eixos in (("giroX",rx,(1,2)),("giroZ",rz,(0,1))):
        if p.get(chave):
            a=math.radians(p[chave]); R=matriz(a); ca,sa=abs(math.cos(a)),abs(math.sin(a))
            i,j=eixos; novo=[]
            for c,r,mat,o in P:
                r2=r.copy()
                r2[i]=math.sqrt((ca*r[i])**2+(sa*r[j])**2)
                r2[j]=math.sqrt((sa*r[i])**2+(ca*r[j])**2)
                novo.append((q+R@(c-q),r2,mat,q+R@(o-q)))
            P=novo
    return P

def numero(x,y,num):
    s=str(num); e=1.15; larg=len(s)*6-1
    col=np.floor(-x/e+larg/2).astype(int); lin=np.floor((20.5-y)/e).astype(int)
    m=np.zeros(len(x),bool)
    for i,d in enumerate(s):
        g=np.array([int(b) for b in DIG[int(d)]],bool).reshape(7,5)
        v=(col>=i*6)&(col<i*6+5)&(lin>=0)&(lin<7)
        m[v]|=g[lin[v],col[v]-i*6]
    return m

def ruido(p,f):
    n=np.sin(np.floor(p*f)@V(12.98,78.23,37.71))*43758.55
    return n-np.floor(n)

def cor_base(mat,p,kit):
    x,y,z=p.T; n=len(p)
    pele=V(*kit["pele"]); cab=V(*kit["cabelo"])
    fixas=dict(meia=kit["meia"],faixa=kit["faixa"],vivo=kit["meia"],barra=(232,232,228),manga=kit["manga"],pele=pele,
        orelha=pele*.74,narina=pele*.55,palpebra=pele*.82,sobrancelha=cab*.8,branco=(218,212,204),iris=(38,24,18),
        labio=pele*.6+V(48,8,8),labio2=pele*.72+V(54,16,16),chuteira=(30,31,38),sola=(196,198,204),trava=(120,122,130),
        cadarco=(228,230,226),calcao=kit["calcao"],camisa=kit["camisa"],cabelo=cab,cabeca=pele)
    cor=np.tile(np.array(fixas[mat],float),(n,1))
    if mat=="cabelo": cor*=(.78+.5*ruido(p,V(3.2,1.4,3.2)))[:,None]
    if mat=="cabeca":
        cabelo=(y>2.7+1.1*ruido(p,1.8))|((z<.8)&(y>-1.2))|((z<-2.4)&(y>-3.2))
        if kit["barba"]:
            b=(y<-1.9)&(z>.5)&(ruido(p,2.5)>.35); cor[b]=cor[b]*.7+cab*.3
        boch=((np.abs(x)-2.7)**2+(y+1.2)**2<1.6)&(z>2); cor[boch]+=V(10,-2,-2)
        cor[cabelo]=cab*(.8+.45*ruido(p[cabelo],2.6))[:,None]
    if mat=="camisa":
        if kit["listra"]: cor[((y+1.2)%6.6)<3.3]=kit["listra"]
        dobra=np.where(y<12,np.sin(x*1.25+np.sin(y*.8)*2.2),0)+np.where(np.abs(x)>5.5,np.sin(y*1.6+x),0)*.6
        cor*=(1+.09*dobra)[:,None]
        costas=z<-1.5
        borda=np.zeros(n,bool)
        for dx,dy in ((.6,0),(-.6,0),(0,.6),(0,-.6)): borda|=numero(x+dx,y+dy,kit["num"])
        cor[costas&borda]=kit["borda"]; cor[costas&numero(x,y,kit["num"])]=kit["cor_num"]
        # escudo genérico e gola em V
        esc=(z>2.5)&(np.abs(x-3.6)<np.minimum(1.6,(y-14.5)*.9))&(y<18.3); cor[esc]=(232,196,84); cor[esc&(np.abs(x-3.6)<.55)]=(40,34,36)
        v=(z>2)&(y>19)&(np.abs(x)<(y-19)*.75); cor[v]=pele
        cor[(z>2)&(y>18.6)&(np.abs(np.abs(x)-(y-19)*.75)<.6)]=(236,236,232)
    if mat=="calcao":
        cor*=(1+.07*np.sin(x*1.7+y*.9))[:,None]
    if mat in("camisa","manga","calcao","meia","barra","faixa"):
        cor*=(.95+.1*ruido(p,3.0))[:,None]              # trama do tecido
    if mat=="meia": cor*=(.92+.14*((x*2.2%1)>.5))[:,None]   # canelado
    if mat in("pele","cabeca"): cor*=(.97+.06*ruido(p,2.0))[:,None]
    return cor

BRILHO=dict(chuteira=(.55,30),sola=(.3,20),trava=(.4,20),pele=(.10,14),cabeca=(.10,14),cabelo=(.12,10),iris=(.9,40),branco=(.2,20))

# ---------- RENDER ----------
def render(args):
    nome,f,direcao,kit=args; k=KITS[kit]; p=pose(nome,f)
    M=rx(PITCH)@ry(direcao*math.pi/4); Mi=M.T; T=rx(math.radians(p["incl"]))
    w,h=W*SS,H*SS; z=np.full((h,w),-1e3); img=np.zeros((h,w,3))
    L=unit(V(-.5,.6,.62)); Hv=unit(L+V(0,0,1)); Lr=unit(V(.8,.3,-.35))
    for c,r,mat,orig in montar(p,k):
        vc=M@c; cx=(UW/2+vc[0])*K; cy=(UH-7-vc[1])*K; R=max(r)*K+2
        x0,x1=max(0,int(cx-R)),min(w,int(cx+R)+1); y0,y1=max(0,int(cy-R)),min(h,int(cy+R)+1)
        if x0>=x1 or y0>=y1: continue
        gx,gy=np.meshgrid(np.arange(x0,x1),np.arange(y0,y1))
        o=np.stack([(gx+.5)/K-UW/2-vc[0],UH-7-(gy+.5)/K-vc[1],np.zeros(gx.shape)],-1)
        oe=(o@M)/r; de=Mi[:,2]/r
        a=de@de; b=oe@de; disc=b*b-a*((oe*oe).sum(-1)-1)
        t=(-b+np.sqrt(np.maximum(disc,0)))/a; prof=vc[2]+t
        ok=(disc>0)&(prof>z[y0:y1,x0:x1])
        if not ok.any(): continue
        local=(o[ok]+t[ok][:,None]*V(0,0,1))@M
        nb=local/r**2
        if mat in("camisa","calcao"): nb[:,1]*=.3        # sem "anéis" no tronco
        nor=nb@Mi; nor/=np.linalg.norm(nor,axis=1)[:,None]
        pt=local+(c-orig)
        if mat=="camisa": pt=pt@T
        base=cor_base(mat,pt,k)
        luz=.40+.14*nor[:,1]; dif=np.clip(nor@L,0,1)*.78
        forca,pot=BRILHO.get(mat,(.04,8))
        cor=base*(luz[:,None]+dif[:,None]*V(1.06,1.0,.93))
        cor+=(forca*np.clip(nor@Hv,0,1)**pot*200)[:,None]
        cor+=((1-np.clip(nor[:,2],0,1))**2*np.clip(nor@Lr,0,1)*.5)[:,None]*V(120,150,200)   # luz de contorno
        img[y0:y1,x0:x1][ok]=cor; z[y0:y1,x0:x1][ok]=prof[ok]
    # sombra entre partes (oclusão de ambiente)
    occ=np.zeros((h,w))
    for raio in (3,8):
        for dy,dx in ((1,0),(-1,0),(0,1),(0,-1),(1,1),(-1,-1),(1,-1),(-1,1)):
            occ+=np.clip((np.roll(z,(dy*raio,dx*raio),(0,1))-z-1.6)/5,0,1)
    A=z>-999; img=np.clip(img*(1-.5*occ/16)[...,None],0,255)*A[...,None]
    soma=lambda a: a.reshape(H,SS,W,SS,-1).mean((1,3))
    al=soma(A[...,None].astype(float))[...,0]; rgb=soma(img)/np.maximum(al,1e-6)[...,None]
    corpo=Image.fromarray(np.dstack([np.clip(rgb,0,255),al*255]).astype(np.uint8),"RGBA")
    corpo=corpo.filter(ImageFilter.UnsharpMask(1,70,2))
    alfa=corpo.getchannel("A")
    fio=Image.new("RGBA",(W,H),(22,14,16,0)); fio.putalpha(alfa.filter(ImageFilter.MaxFilter(3)).point(lambda v:int(v*.65)))
    s=alfa.transform((W,H),Image.AFFINE,(1,.34,-.34*CHAO, 0,1/.24,CHAO*(1-1/.24)),Image.BILINEAR)
    sombra=Image.new("RGBA",(W,H)); sombra.putalpha(s.filter(ImageFilter.GaussianBlur(1.6)).point(lambda v:int(v*.4)))
    d=ImageDraw.Draw(sombra,"RGBA")
    if p["sobe"]<2: d.ellipse((W/2-15,CHAO-6,W/2+15,CHAO+4),fill=(0,0,0,60))
    sombra.alpha_composite(fio); sombra.alpha_composite(corpo)
    return sombra

ANIMS=[("carrinho",4),("queda",3),("mergulho",3),("cabeca",2),("passe",2),("goleiro",2)]
QUADROS=[(n,f) for n,q in ANIMS for f in range(q)]

if __name__=="__main__":
    with Pool() as pool:
        for kit in KITS:
            tarefas=[(n,f,d,kit) for d in range(8) for n,f in QUADROS]
            folha=Image.new("RGBA",(W*16,H*8))
            for i,im in enumerate(pool.map(render,tarefas)): folha.paste(im,((i%16)*W,(i//16)*H))
            folha.save(f"sprites_v2_{kit}_extra.png")
    P=Image.new("RGBA",(1650,1290),(46,126,54,255)); d=ImageDraw.Draw(P)
    for i in range(0,1290,90): d.rectangle((0,i,1650,i+44),fill=(54,140,62,255))
    try: F=ImageFont.truetype("DejaVuSans-Bold.ttf",24)
    except OSError: F=ImageFont.load_default(size=24)
    linhas=[[("carrinho",0,2,"rubro_negro"),("carrinho",1,2,"rubro_negro"),("carrinho",2,2,"rubro_negro"),("carrinho",3,2,"rubro_negro"),("carrinho",1,0,"rubro_negro")],
            [("queda",0,2,"amarelo"),("queda",1,2,"amarelo"),("queda",2,2,"amarelo"),("mergulho",0,0,"azul"),("mergulho",1,0,"azul")],
            [("mergulho",2,0,"azul"),("cabeca",1,2,"rubro_negro"),("passe",1,2,"amarelo"),("goleiro",0,0,"azul"),("mergulho",1,4,"azul")]]
    for j,(titulo,linha) in enumerate(zip(["CARRINHO","QUEDA E MERGULHO","MERGULHO, CABEÇA, PASSE, GOLEIRO"],linhas)):
        d.text((24,14+j*430),titulo,font=F,fill="white")
        for i,a in enumerate(linha):
            P.alpha_composite(render(a).resize((W*2,H*2),Image.LANCZOS),(5+i*330,40+j*430))
    P.save("previa_extras.png")
