from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from pygments import lex
from pygments.lexers import CLexer, PythonLexer
from pygments.token import Token, Comment, Keyword, String, Number, Name, Operator, Punctuation
from math import ceil
root=Path(__file__).resolve().parent.parent
c=root/'lab_projects/05_bmi270_mqtt/main/BMI270_MQTT.c'
p=root/'lab_projects/05_bmi270_mqtt/pc/servidor_grafico_MQTT.py'
out=root/'figures/code_walkthrough'; out.mkdir(parents=True, exist_ok=True)
mono='/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'; mb='/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
font=ImageFont.truetype(mono,23); small=ImageFont.truetype(mb,17); linefont=ImageFont.truetype(mono,18)
specs=[
 ('boot',(c,1023,1045),'Firmware boot and task creation','C'),
 ('i2c',(c,188,207),'I2C bus and device setup','C'),
 ('sensor_read',(c,690,710),'BMI270 acceleration readout','C'),
 ('sensor_init',(c,750,773),'BMI270 initialization and config verification','C'),
 ('wifi',(c,93,110),'Wi-Fi state-machine events','C'),
 ('mqtt',(c,152,178),'MQTT connection events and client','C'),
 ('sampling',(c,884,911),'FreeRTOS sampling and buffer ownership','C'),
 ('rms',(c,928,945),'Windowed AC RMS and sample-rate estimate','C'),
 ('fft',(c,787,811),'Window and FFT initialization','C'),
 ('publish',(c,966,991),'JSON message and MQTT publication','C'),
 ('python_rx',(p,38,62),'MQTT subscription and message parser','Python'),
 ('python_display',(p,65,82),'History and spectrogram update','Python'),
]
def color(tok):
    if tok in Comment:return '#4BBEAE'
    if tok in Keyword:return '#82AEFF'
    if tok in String:return '#FFCC8A'
    if tok in Number:return '#D8ABFF'
    if tok in Name.Function:return '#F1F3FA'
    if tok in Operator:return '#ACD2E8'
    return '#E3EBF5'
for name, (src,start,end), title, lang in specs:
    lines=src.read_text(encoding='utf-8').splitlines(); raw=lines[start-1:end]; lexer=CLexer() if lang=='C' else PythonLexer()
    # source extracts are faithful; wrap only in rendered view at 120 columns
    rows=[]
    for lineno, s in enumerate(raw,start):
        if len(s)>125:
            segs=[s[i:i+125] for i in range(0,len(s),125)]
            rows.extend([(lineno if i==0 else None,seg) for i,seg in enumerate(segs)])
        else: rows.append((lineno,s))
    col=25; x0=115; maxwidth=max(len(t) for _,t in rows)
    width=int(max(1160,min(2048,x0+maxwidth*14.4+54)))
    line_h=35; top=107; bottom=46; height=top+line_h*len(rows)+bottom
    im=Image.new('RGB',(width,height),'#0E1B2F'); d=ImageDraw.Draw(im)
    d.rounded_rectangle((18,12,width-18,height-14),radius=18,fill='#14253C',outline='#37617F',width=2)
    d.rectangle((20,top-8,width-20,top-7),fill='#31516B')
    d.ellipse((42,40,55,53),fill='#F36E6E'); d.ellipse((65,40,78,53),fill='#FFCF70'); d.ellipse((88,40,101,53),fill='#63CAA6')
    d.text((123,32),f'{src.name}   ·   {start}–{end}   ·   {title}',font=small,fill='#D7E8F5')
    for i,(ln,s) in enumerate(rows):
        y=top+i*line_h
        if i%2==0:d.rectangle((25,y-1,width-26,y+line_h-1),fill='#152941')
        if ln is not None:d.text((44,y+2),f'{ln:>4}',font=linefont,fill='#849BB0')
        xpos=x0
        for tok,text in lex(s,lexer):
            text=text.replace('\n','')
            if not text:continue
            d.text((xpos,y),text,font=font,fill=color(tok))
            xpos+=d.textlength(text,font=font)
    fn=out/(name+'.png'); im.save(fn,optimize=True)
    print(name, f'{width}x{height}',len(raw),'lines',fn.stat().st_size)
