"""Audit and repack local Forever resources without modifying the source."""
from functools import lru_cache
import gzip
import json
from pathlib import Path

from hosted_assets import ChunkWriter, audit, digest
from classic_compat import CompatError
from classic_world import adapt_wmo_group, chunks, pack, parts

# Current runtime readers rebuild collision from MOVT/MOVI/MOPY, not the source
# BSP. MPY2 is redundant only after its validated MOPY conversion. Preserve all
# unlisted chunks, including unknown chunks and repeated UV/color layers.
UNUSED_GROUP_TABLES = frozenset(("MOBN", "MOBR", "MPY2"))


def trim_wmo_group(data):
    """Drop only audited non-runtime tables; keep every other chunk byte-for-byte.

    Reject MPY2 without an already matching converted MOPY. Re-running the
    existing adapter validates modern sentinel/material semantics too, without
    silently repairing an unconverted resource during optimization.
    """
    value = parts(data)
    if 'MOGP' not in value:
        return data
    group = value['MOGP']
    if len(group) < 68:
        raise CompatError('Truncated WMO group header')
    children = list(chunks(group[68:]))
    if any(tag == 'MPY2' for tag, _ in children):
        if not any(tag == 'MOPY' for tag, _ in children) or adapt_wmo_group(data, value) != data:
            raise CompatError('WMO group is not already normalized for the runtime')
    if not any(tag in UNUSED_GROUP_TABLES for tag, _ in children):
        return data
    value['MOGP'] = group[:68] + b''.join(pack({tag:body}) for tag,body in children
                                          if tag not in UNUSED_GROUP_TABLES)
    return pack(value)


def keep_runtime_raw(key, payload, appearance_inputs):
    if key in appearance_inputs:
        return True
    if payload[:4] in (b'BLP1', b'BLP2'):
        return True
    return payload[:4] in (b'\x00\x01\x00\x00', b'OTTO', b'true', b'ttcf')


def repack_hosted_assets(source, destination, replacements=None, excluded_world=None):
    """Audit, prune conversion-only raw bytes, write a fresh pack, then audit it.

    Prepared catalog/model/world/map entries survive by default. Exclusions are
    explicit full world: keys only. Replacement payloads can update a raid WDT
    and map while preserving all unrelated entries and manifest metadata.
    """
    source, destination = Path(source), Path(destination)
    if destination.resolve().is_relative_to(source.resolve()):
        raise ValueError('Repacked output must be outside the source pack')
    before = audit(source)
    manifest = json.loads((source/'manifest.json').read_bytes())
    replacements, excluded_world = dict(replacements or {}), set(excluded_world or ())
    if any(not key.startswith('world:') for key in excluded_world):
        raise ValueError('Only explicit world resources may be excluded')
    if set(replacements) & excluded_world:
        raise ValueError('A replaced resource cannot also be excluded')
    if any(not key.startswith(('world:', 'map:')) for key in replacements):
        raise ValueError('Only world/map resources may be replaced')
    if destination.exists():
        raise FileExistsError('Output must be a fresh directory')
    appearance = set(manifest.get('appearanceInputs', []))
    @lru_cache(maxsize=4)
    def chunk(sha):
        compressed = (source/'chunks'/(sha+'.bin.gz')).read_bytes()
        if digest(compressed) != sha:
            raise ValueError('Source chunk changed after audit')
        return gzip.decompress(compressed)
    def resource(entry):
        payload = b''.join(chunk(p['chunk'])[p['offset']:p['offset']+p['length']] for p in entry['parts'])
        if len(payload) != entry['bytes'] or digest(payload) != entry['sha256']:
            raise ValueError('Source resource changed after audit')
        return payload
    writer = ChunkWriter(destination, manifest['build'])
    order = {sha:i for i,sha in enumerate(manifest['chunks'])}
    def locality(key):
        entries = manifest['files'][key]['parts']
        return (order[entries[0]['chunk']], entries[0]['offset'], key) if entries else (-1, 0, key)
    removed = []
    group_tables = {"files":0, "savedBytes":0}
    for key in sorted(manifest['files'], key=locality):
        if key in excluded_world:
            removed.append(key); continue
        payload = bytes(replacements.pop(key)) if key in replacements else resource(manifest['files'][key])
        if key.startswith('read:') and not keep_runtime_raw(key, payload, appearance):
            removed.append(key); continue
        if key.startswith('world:') and key.endswith('.wmo'):
            trimmed = trim_wmo_group(payload)
            if trimmed != payload:
                group_tables['files'] += 1
                group_tables['savedBytes'] += len(payload)-len(trimmed)
            payload = trimmed
        writer.add(key, payload)
    for key, payload in sorted(replacements.items()):
        writer.add(key, payload)
    metadata = {key:value for key,value in manifest.items() if key not in ('schema','build','files','chunks','revision')}
    writer.finish(**metadata)
    after = audit(destination)
    return {'before': before, 'after': after, 'removed': sorted(removed),
            'groupTables':group_tables, 'savedBytes': before['bytes']-after['bytes'],
            'savedCompressedBytes': before['compressedBytes']-after['compressedBytes']}
