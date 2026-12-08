import hashlib,json,sys,zipfile
from collections import defaultdict
from pathlib import Path
def build(read):
    index=json.loads(read('data/index.json'))
    def load(path):
        raw=read(path)
        if hashlib.sha256(raw).hexdigest()!=index['files'][path]['sha256']:
            raise ValueError(path)
        return json.loads(raw)
    lookup=load('data/case_index.json')
    cases=[]
    speakers=defaultdict(set)
    for case in load('data/search.json'):
        cid=case['id']
        path=lookup[cid]['detail']
        if not path:
            continue
        detail=load(path)
        if detail['case_id']!=cid:
            raise ValueError(cid)
        labels=set()
        for session in detail['fields'].get('sessions',[]):
            for speech in session.get('speeches',[]):
                name=(speech.get('speaker') or '').strip()
                if name and (speech.get('text') or '').strip():
                    labels.add((name,speech.get('role') or ''))
        if labels:
            for label,role in labels:
                speakers[case['org'],label,role].add(len(cases))
            cases.append([cid,case['title']])
    return {'version':index['source_sha256'],'cases':cases,'speakers':[[org,label,role,sorted(ids)] for (org,label,role),ids in sorted(speakers.items())]}
if __name__=='__main__':
    source=Path(sys.argv[1])
    if source.is_dir():
        data=build(lambda path:(source/path).read_bytes())
    else:
        with zipfile.ZipFile(source) as archive:
            root=archive.namelist()[0]
            data=build(lambda path:archive.read(root+path))
    print(json.dumps(data,ensure_ascii=False,separators=(',',':')))
