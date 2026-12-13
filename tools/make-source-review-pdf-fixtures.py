"""Create three entirely synthetic vector PDFs with visible native labels."""
from pathlib import Path
import argparse
from PIL import Image
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

args = argparse.ArgumentParser()
args.add_argument("directory", type=Path)
args.add_argument("--font", default="/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf")
options = args.parse_args()
options.directory.mkdir(parents=True, exist_ok=True)
pdfmetrics.registerFont(TTFont("FixtureSans", options.font))
W, H = 900, 792
def make(name, island=False, labelled=False, close=False, raster=False):
    c = canvas.Canvas(str(options.directory/f"{name}.pdf"), pagesize=(W,H),
                      invariant=1, initialFontName="FixtureSans")
    c.setTitle("Deltser synthetic plan fixture: "+name)
    def rectangle(x, y, w, h, color):
        c.setFillColorRGB(*(n/255 for n in color))
        c.rect(x*6,H-(y+h)*6,w*6,h*6,fill=1,stroke=0)
    def label(text, x, y, size=22):
        c.setFont("FixtureSans",size)
        c.setFillColorRGB(.09,.11,.10)
        c.drawCentredString(x*6,H-y*6-size*.32,text)
    rectangle(0,0,150,132,(250,249,245))
    rectangle(28,42,46,49,(144,198,105))
    rectangle(83,42,15,49,(193,166,136))
    rectangle(106,46,25,41,(155,148,135))
    if island:
        rectangle(36,77,17,11,(155,148,135))
    if close:
        # Physical vector mark inside the glyph bounds of the neighbouring
        # native label. It must remain after rendering without text.
        rectangle(52,60.5,2.4,2.2,(26,32,27))
    if raster:
        c.drawImage(ImageReader(Image.new("RGB",(4,4),(60,65,80))),72,22,18,18)
    label("Исходный план участка",75,16,28)
    label("Газон",51,60)
    label("Дорожка",90,65,20)
    label("Дом",117,66)
    if labelled:
        label("Строение",44.5,82.5,20)
    c.showPage()
    c.save()

for fixture in [("clean", False, False), ("labelled-building", True, True),
                ("unlabelled-building", True, False), ("small-object-near-label",False,False,True),
                ("image-bearing-source",False,False,False,True)]:
    make(*fixture)
