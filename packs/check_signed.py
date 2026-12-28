#!/usr/bin/env python3
"""Compare the signed files with what the source gives. Needs a Mac: it uses Apple's aea and aa.

  check_signed.py [FOLDER]      default: dist-shortcuts/

It opens each file with the certificate inside it, which also proves that nothing was changed after signing, and compares
the Shortcut in it with a fresh build.
"""
import plistlib
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import build
import shortwire

# Apple's tool writes its own version, and these two when they are missing.
BY_APPLE = {'WFWorkflowHasOutputFallback': False, 'WFQuickActionSurfaces': []}


def unpack(file, work):
    data = file.read_bytes()
    size = struct.unpack('<I', data[8:12])[0]
    (work / 'leaf.der').write_bytes(plistlib.loads(data[12:12 + size])['SigningCertificateChain'][0])
    key = subprocess.run(['openssl', 'x509', '-inform', 'der', '-in', work / 'leaf.der', '-pubkey', '-noout'], check=True, capture_output=True).stdout
    (work / 'key.pem').write_bytes(key)
    subprocess.run(['aea', 'decrypt', '-i', file, '-o', work / 'archive.aar', '-sign-pub', work / 'key.pem'], check=True)
    subprocess.run(['aa', 'extract', '-i', work / 'archive.aar', '-d', work / 'out'], check=True)
    [inside] = [f for f in (work / 'out').rglob('*') if f.is_file()]
    return plistlib.loads(inside.read_bytes())


def main():
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else build.HERE.parent / 'dist-shortcuts'
    source = {build.file_name(s): s.plist() for s in [shortwire.dispatcher(), *build.packs(untested=folder.name == 'untested')]}
    wrong = sorted(set(source) ^ {f.name for f in folder.glob('*.shortcut')})
    for name in wrong:
        print('ONLY ON ONE SIDE ', name)
    for file in sorted(folder.glob('*.shortcut')):
        if file.name not in source:
            continue
        with tempfile.TemporaryDirectory() as work:
            signed = unpack(file, Path(work))
        made = {**BY_APPLE, **source[file.name], 'WFWorkflowClientVersion': signed.get('WFWorkflowClientVersion')}
        different = [k for k in {**signed, **made} if signed.get(k) != made.get(k)]
        print('DIFFERENT ' if different else 'the same  ', file.name, *different)
        wrong += different
    raise SystemExit(1 if wrong else 0)


if __name__ == '__main__':
    main()
