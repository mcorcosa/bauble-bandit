"""Build with npm run build:crazygames first; package only generated, curated runtime files."""
import hashlib
import io
import json
import re
import shutil
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
from html.parser import HTMLParser
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'scratch' / 'cg-sdk-44b006c'
SDK = 'https://sdk.crazygames.com/crazygames-sdk-v3.js'
OMIT = re.compile(r'^(?:assets/(?:brand-pearl-ice-v1|good-v1|soft-penguins-v1|warm-morning-v1)/|assets/bauble-bandit/(?:cat-rig\.glb|baked/cat\.png)$|fbapp-config\.json$)')
sha = lambda data: hashlib.sha256(data).hexdigest()

def require(value, message):
    if not value:
        raise ValueError(message)

def inventory(folder):
    return {p.relative_to(folder).as_posix(): p.read_bytes() for p in folder.rglob('*') if p.is_file()}

def zip_bytes(files):
    output = io.BytesIO()
    with ZipFile(output, 'w', compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for name, data in sorted(files.items()):
            entry = ZipInfo(name, date_time=(2000, 1, 1, 0, 0, 0))
            entry.create_system = 3
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    return output.getvalue()

class Dependencies(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []
    def handle_starttag(self, tag, attrs):
        require(tag != 'base', 'Unexpected base tag')
        for key, value in attrs:
            if key in {'href', 'src'} and value:
                self.refs.append(value)

def main():
    source = ROOT / 'dist-crazygames'
    require((source / 'index.html').is_file(), 'Run build:crazygames first')
    OUT.mkdir(parents=True, exist_ok=True)
    for folder in [OUT / 'build', OUT / 'upload']:
        # Restrict cleanup to these two known generated artifact directories.
        require(folder.resolve().parent == OUT.resolve() and folder.name in {'build', 'upload'}, 'Unsafe artifact path')
        if folder.exists():
            shutil.rmtree(folder)
    shutil.copytree(source, OUT / 'build')
    raw = inventory(source)
    excluded = {name: data for name, data in raw.items() if OMIT.search(name)}
    require(len(excluded) == 44, f'Expected previous 44 exclusions, got {len(excluded)}')
    files = {name: data for name, data in raw.items() if name not in excluded}
    for name, data in files.items():
        path = OUT / 'upload' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        require(not re.search(r'(?:^|/)(?:scripts|__dev)/|fbapp-config|bandit-accessories', name), f'Forbidden path {name}')
        if name.endswith(('.html', '.js', '.css')):
            require(not re.search(rb'connect\.facebook\.net|\bFBInstant\b|@vite/client|campaignPlaytest|dev-level-picker|booster-sandbox|cat-animations', data), f'Forbidden runtime token in {name}')
    parser = Dependencies()
    parser.feed(files['index.html'].decode())
    require(parser.refs.count(SDK) == 1, 'Expected one official SDK v3 script')
    for reference in parser.refs:
        if reference == SDK:
            continue
        require(not urlsplit(reference).scheme and reference.startswith('./') and reference[2:] in files, f'Unexpected index dependency {reference}')
    require([name for name in files if name.endswith('.html')] == ['index.html'], 'Expected root index.html only')
    manifest = ''.join(f'{sha(data)}  {name}\n' for name, data in sorted(files.items())).encode()
    (OUT / 'upload-staged-sha256.txt').write_bytes(manifest)
    (OUT / 'upload-inventory.json').write_text(json.dumps([{'path': name, 'bytes': len(data), 'sha256': sha(data), 'staged': name in files} for name, data in sorted(raw.items())], indent=2)+'\n')
    archive = zip_bytes(files)
    require(archive == zip_bytes(files), 'ZIP is nondeterministic')
    path = OUT / 'x-mas-bandit-crazygames-sdk-44b006c.zip'
    path.write_bytes(archive)
    with ZipFile(path) as check:
        require(check.testzip() is None and check.namelist() == sorted(files), 'Invalid ZIP')
        require(all(check.read(name) == data for name, data in files.items()), 'ZIP mismatch')
    report = {'baseline': '44b006cc141016323087ef27074a7fb356d17741', 'uploadFolder': str(OUT / 'upload'), 'uploadFiles': len(files),
              'uploadBytes': sum(map(len, files.values())), 'productionFiles': len(raw), 'excludedFiles': sorted(excluded),
              'excludedSha256': {name: sha(data) for name, data in sorted(excluded.items())},
              'zipPath': str(path), 'zipBytes': len(archive), 'zipSha256': sha(archive), 'manifestSha256': sha(manifest),
              'zipRootIndex': True, 'repeatZipByteIdentical': True, 'zipMatchesUploadAndManifest': True, 'officialSdkScript': SDK,
              'playbridgePin': json.loads((ROOT / 'vendor/playbridge/pin.json').read_text())}
    (OUT / 'package-verification.json').write_text(json.dumps(report, indent=2)+'\n')
    print(json.dumps({key: value for key, value in report.items() if key not in {'excludedFiles', 'excludedSha256', 'playbridgePin'}}, indent=2))

if __name__ == '__main__':
    main()
