import struct,sys
def read_lc(path):
    """Minimal FITS binary table reader: returns dict of TIME, PDCSAP_FLUX, SAP_QUALITY, plus header QUARTER."""
    b=open(path,'rb').read(); pos=0; hdus=[]
    while pos<len(b):
        hdr={}; 
        while True:
            blk=b[pos:pos+2880]; pos+=2880; end=False
            for i in range(0,2880,80):
                c=blk[i:i+80].decode('ascii','replace')
                k=c[:8].strip()
                if k=='END': end=True;break
                if c[8:10]=='= ':
                    v=c[10:].split('/')[0].strip().strip("'").strip(); hdr.setdefault(k,v) if k.startswith('TTYPE') or k.startswith('TFORM') else hdr.__setitem__(k,v)
            if end:break
        nax=int(hdr.get('NAXIS',0)); size=0
        if nax>0:
            size=abs(int(hdr['BITPIX']))//8
            for i in range(1,nax+1): size*=int(hdr['NAXIS%d'%i])
        hdus.append((hdr,pos,size)); pos+=((size+2879)//2880)*2880
    hdr,off,size=hdus[1]
    nrow=int(hdr['NAXIS2']); rowlen=int(hdr['NAXIS1']); nf=int(hdr['TFIELDS'])
    cols=[];o=0
    for i in range(1,nf+1):
        name=hdr['TTYPE%d'%i]; form=hdr['TFORM%d'%i]
        rep=int(''.join(ch for ch in form if ch.isdigit()) or 1); t=form[-1]
        sz={'D':8,'E':4,'J':4,'I':2,'K':8,'B':1,'L':1}[t]
        cols.append((name,t,o)); o+=rep*sz
    data=b[off:off+size]; out={}
    fmt={'D':'>d','E':'>f','J':'>i','I':'>h'}
    for name,t,o in cols:
        if name in('TIME','PDCSAP_FLUX','SAP_QUALITY'):
            f=struct.Struct(fmt[t]); out[name]=[f.unpack_from(data,r*rowlen+o)[0] for r in range(nrow)]
    out['QUARTER']=int(hdus[0][0].get('QUARTER',-1)); out['KEPLERID']=hdus[0][0].get('KEPLERID')
    return out
