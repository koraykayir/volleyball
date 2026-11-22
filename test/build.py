#!/usr/bin/env python3
# Builds the files of the repository from the page source (v12/index.html, which carries the empty demo config):
#   demo/index.html  = the source as it is (demo mode, data on the device)
#   index.html       = the source with the live Firebase config taken from the index.html that is in the repository
#   version.txt, demo/version.txt = the build tag (the page compares it on load and reloads once when it differs)
# Nothing is committed or pushed here.
import re, sys, io
SRC='/home/claude/fbwork/v12/index.html'; REPO='/home/claude/volleyball'
src=open(SRC,encoding='utf-8').read(); live=open(REPO+'/index.html',encoding='utf-8').read()
EMPTY='<script id="vb-config" type="application/json">{}</script>'
assert src.count(EMPTY)==1, 'source must carry the empty config exactly once'
m=re.search(r'<script id="vb-config" type="application/json">(.*?)</script>', live, re.S); assert m, 'no config in the live file'
cfg=m.group(0); assert '"projectId":"volleyball-5fd70"' in cfg and '"apiKey"' in cfg, 'unexpected live config'
ver=re.search(r"const APP_VERSION = '(v\d+)'", src).group(1); label=re.search(r"const APP_LABEL = '([^']+)'", src).group(1)
out=src.replace(EMPTY,cfg); assert out.count(cfg)==1
open(REPO+'/index.html','w',encoding='utf-8').write(out); open(REPO+'/demo/index.html','w',encoding='utf-8').write(src)
for p in ('/version.txt','/demo/version.txt'): open(REPO+p,'w').write(ver+'\n')
print('built', label, ver, '| live', len(out), 'bytes | demo', len(src), 'bytes')
