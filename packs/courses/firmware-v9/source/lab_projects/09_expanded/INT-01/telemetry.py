import math
import json

def decode(payload):
    if not isinstance(payload,bytes) or not 1 <= len(payload) <= 4096:
        raise ValueError('length')
    try:
        d=json.loads(payload)
        if not isinstance(d,dict) or type(d['schema']) is not int or d['schema']!=1:
            raise ValueError('schema')
        for k in ('node','boot'):
            if not isinstance(d[k],str) or not 1 <= len(d[k]) <= 64:
                raise ValueError(k)
        for k in ('seq','t_us'):
            if type(d[k]) is not int or not 0 <= d[k] < 2**63:
                raise ValueError(k)
        if type(d['value']) not in (int,float) or not math.isfinite(d['value']):
            raise ValueError('value')
    except (TypeError,KeyError,OverflowError,UnicodeError) as e:
        raise ValueError('malformed') from e
    return d

class Tracker:
    def __init__(self):
        self.last={}
    def accept(self,d):
        key=(d['node'],d['boot'])
        previous=self.last.get(key)
        if previous is not None and d['seq']<=previous:
            return 'duplicate_or_late',0
        missing=0 if previous is None else d['seq']-previous-1
        self.last[key]=d['seq']
        return 'accepted',missing
