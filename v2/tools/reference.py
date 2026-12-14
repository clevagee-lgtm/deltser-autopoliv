"""Local comparison of paired Deltser PDF exports. Never copy the originals to the web folder."""
import sys, math, re, statistics, json, csv
from pathlib import Path
import pypdfium2 as pdf
import pypdfium2.raw as lib
from ctypes import c_uint,byref
from PIL import Image,ImageDraw
import pdfplumber
files=sorted(Path(sys.argv[1]).glob('layout0*.pdf'))
folder=Path(sys.argv[2]);folder.mkdir(exist_ok=True,parents=True)
def record(f):
    d=pdf.PdfDocument(str(f)); p=d[0]; c=[c_uint() for _ in range(4)]
    n,strip=0,0
    for obj in p.get_objects(filter=[lib.FPDF_PAGEOBJ_PATH]):
        if lib.FPDFPageObj_GetFillColor(obj,*map(byref,c)) and tuple(k.value for k in c)==(0,117,194,64):
            n+=1
            if not any(lib.FPDFPathSegment_GetType(lib.FPDFPath_GetPathSegment(obj,i))==1 for i in range(lib.FPDFPath_CountSegments(obj))):strip+=1
    dims=p.get_size()
    pic=p.render(scale=1050/max(dims)).to_pil().convert('RGB')
    txt=p.get_textpage().get_text_bounded()
    return dict(n=n,strip=strip,labels=len(re.findall(r"MP[A-Z0-9]+",txt)),dims=dims),pic
def geometry(file):
    with pdfplumber.open(file) as f:
        p=f.pages[0]
        objs=[o for o in p.curves+p.rects if o['fill'] and o['non_stroking_color']==(0.0,0.458824,0.760784) and not o['stroke']]
        radii=[]
        for w in p.extract_words(use_text_flow=True,x_tolerance=.25,y_tolerance=.25):
            m=re.fullmatch(r'(\d{1,2}[.,]?\d?)\s*[мm]',w['text'])
            if m:radii.append(((w['x0']+w['x1'])/2,w['top'],float(m[1].replace(',','.'))))
        heads=[];scale=[]
        for o in objs:
            t=o.get('path',[])
            if len(t)<3 or not any(seg[0]=='c' for seg in t): continue
            if t[1][0]=='l':
                a,b=t[0][1],t[1][1]
                radius=math.dist(a,b)
                angle=sum(abs(math.atan2((u[-1][0]-a[0])*(v[-1][1]-a[1])-(u[-1][1]-a[1])*(v[-1][0]-a[0]),(u[-1][0]-a[0])*(v[-1][0]-a[0])+(u[-1][1]-a[1])*(v[-1][1]-a[1]))) for u,v in zip(t[1:],t[2:]) if v[0]=='c')*180/math.pi
            else:
                a=((o['x0']+o['x1'])/2,(o['top']+o['bottom'])/2);radius=o['width']/2;angle=360
            if radius<1:continue
            if radii:
                x,y,r=min(radii,key=lambda k:math.dist(k[:2],a))
                if math.dist((x,y),a)<24 and 0<r<20:scale.append(round(r/radius*max(p.width,p.height)/1050,6))
            heads.append((round(a[0],2),round(a[1],2),round(radius,2),round(angle)))
        mid=statistics.median(scale) if scale else 0
        return dict(mpp=round(mid,6),consistent=sum(abs(s-mid)<mid*.035 for s in scale),labelsFound=len(scale),radial=len(heads),interior=sum(h[3]>=359 for h in heads),acute=sum(h[3]<85 for h in heads))
if __name__=='__main__':
    assert len(files)%2==0
    summary=[]
    for k in range(0,len(files),2):
        i=k//2+1
        a,b=files[k:k+2]
        x,u=record(a); y,v=record(b)
        if (x['n'],x['labels'])>(y['n'],y['labels']):a,b,x,y,u,v=b,a,y,x,v,u
        if k%10==0: sheet=Image.new('RGB',(1010,5*310),'#f0f4f4')
        for j,pic in enumerate((u,v)):
            pic.save(folder/(str(i)+('a' if not j else 'b')+'.png'))
            pic.thumbnail((485,301));sheet.paste(pic,(j*505+12+(485-pic.width)//2,k%10//2*310))
        ImageDraw.Draw(sheet).text((0,(k%10//2)*310+4),str(i),fill='red')
        if k%10==8 or k+2==len(files):sheet.save(folder/('sheet'+str(k//10)+'.jpg'),quality=90)
        row=dict(id=i,base=a.stem.split('T')[-1],plan=b.stem.split('T')[-1],sourceSectors=x['n'],engineer=y['n'],strips=y['strip'],**geometry(b))
        summary.append(row)
        print(*row.values(),flush=True)
    with (folder/'projects.csv').open('w',encoding='utf-8-sig',newline='') as f:
        wr=csv.DictWriter(f,fieldnames=summary[0]);wr.writeheader();wr.writerows(summary)
    extra=Path(sys.argv[1])/'layout1.pdf'
    if extra.exists():print('Appendix',len(pdf.PdfDocument(str(extra))[0].get_textpage().get_text_bounded()))
