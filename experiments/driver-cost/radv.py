import json, os, re, subprocess, sys, tempfile

rows = json.load(open(sys.argv[1])); dumps = json.load(open(sys.argv[1] + '.spirv.json')); tool = sys.argv[2]
ok = [r for r in rows if r['stage'] == 'compute' and not r['error']]
assert len(ok) == len(dumps), (len(ok), len(dumps))
env = dict(os.environ, RADV_FORCE_FAMILY=os.environ.get('FAMILY', 'navi21'), RADV_DEBUG='nocache')
out = []
for r, d in zip(ok, dumps):
    asm = d[d.index('; SPIR-V'):]
    entry = re.search(r'OpEntryPoint GLCompute %\S+ "([^"]+)"', asm).group(1)
    group = dict(re.findall(r'OpDecorate (%\S+) DescriptorSet (\d+)', asm)); bind = dict(re.findall(r'OpDecorate (%\S+) Binding (\d+)', asm))
    typ = dict(re.findall(r'(%\S+) = (OpType.*)', asm)); args = []
    for v, ptr, storage in re.findall(r'(%\S+) = OpVariable (%\S+) (\w+)', asm):
        if v not in group: continue
        t = typ[typ[ptr].split()[2]].split()
        kind = {'StorageBuffer': 7, 'Uniform': 6}.get(storage)
        if kind is None: kind = 0 if t[0] == 'OpTypeSampler' else (2 if t[6] == '1' else 3)
        args += [group[v], bind[v], str(kind)]
    with tempfile.TemporaryDirectory() as tmp:
        open(tmp + '/a', 'w').write(asm)
        subprocess.run(['spirv-as', '--target-env', 'spv1.4', '-o', tmp + '/b', tmp + '/a'], check=True)
        p = subprocess.run([tool, '-c', tmp + '/b', entry, *args], env=env, capture_output=True, text=True)
    line = [l for l in p.stdout.splitlines() if l.startswith('{')]
    out.append({'module': r['module'], 'entry': r['entry'], **(json.loads(line[0]) if line else {'failed': (p.stdout + p.stderr)[-200:]})})
json.dump(out, open(sys.argv[3], 'w'), indent=1)
K = ['Instructions', 'VGPRs', 'Spilled SGPRs', 'Spilled VGPRs', 'Scratch size', 'Latency', 'Inverse Throughput', 'VMEM', 'Branches', 'compile_ms']
print('entry', *K, sep=' | ')
for o in sorted(out, key=lambda o: -o.get('Latency', 0)): print(f"{o['module']}.{o['entry']}", *([o['failed']] if 'failed' in o else [o.get(k) for k in K]), sep=' | ')
