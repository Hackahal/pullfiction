"""Transitive model and world references needed for the Forever asset pack."""
import struct

from classic_compat import read
from classic_world import records, text


def inventory(catalogs, source):
    """Deduplicate actual file IDs while retaining all source record associations."""
    result = {}
    for path, catalog in catalogs:
        if catalog.get('source') != source:
            raise ValueError(f'Catalog build disagrees with installed client: {path}')
        def add(value, category, key):
            if isinstance(value, int) and value > 0:
                result.setdefault(value, []).append(f'{category}:{key}')
        for key, model in catalog.get('models', {}).items():
            add(model.get('fileDataID'), 'creature', key)
        for key, value in catalog.get('characterModelPaths', {}).items():
            add(value, 'character', key)
        for key, effect in catalog.get('effects', {}).items():
            if effect.get('assetFormat') != 'wmo':
                add(effect.get('fileDataID'), 'spell-effect', key)
        for key, slots in catalog.get('itemVisuals', {}).items():
            for file in slots:
                add(file, 'item-visual', key)
        for key, display in catalog.get('displays', {}).items():
            for slot in display.get('models', []):
                for model in slot:
                    add(model.get('file'), 'item-display', key)
    return dict(sorted(result.items()))


def excluded_model_consumers(catalogs):
    return [{'catalog':str(path), 'record':'spell-effect:' + str(key),
             'fileDataID':effect.get('fileDataID'), 'assetFormat':'wmo', 'consumer':'world-WMO'}
            for path, catalog in catalogs for key, effect in catalog.get('effects', {}).items()
            if effect.get('assetFormat') == 'wmo' and effect.get('fileDataID')]


def appearance_dependencies(catalogs):
    """Include replaceable textures supplied by creature and equipment displays."""
    result = {}
    for _, catalog in catalogs:
        models = catalog.get('models', {})
        for display in catalog.get('displays', {}).values():
            if 'modelID' in display:
                model_id = models.get(str(display['modelID']), {}).get('fileDataID', 0)
                textures = display.get('textures', [])
                extra = catalog.get('extras', {}).get(str(display.get('extraDisplayID', 0)), {})
                textures = [*textures, extra.get('bakeFileDataID', 0)]
                files = [model_id]
            else:
                files = [model['file'] for slot in display.get('models', []) for model in slot]
                textures = [texture['file'] for slot in display.get('textures', []) for texture in slot]
            for file_id in files:
                if file_id:
                    result.setdefault(file_id, set()).update(t for t in textures if t)
    return result


def object_dependencies(value):
    refs = set()
    for offset in records(value.get('MDDF', b''), 36):
        name_id = read(value['MDDF'], '<I', offset)[0]
        flags = read(value['MDDF'], '<H', offset+34)[0]
        if flags & 0x40:
            if name_id:
                refs.add(f'id:{name_id}')
        else:
            string_offset = read(value.get('MMID', b''), '<I', name_id*4)[0]
            refs.add(text(value.get('MMDX', b''), string_offset))
    return sorted(refs)


def root_dependencies(value):
    refs = set()
    for name in ('GFID', 'MODI'):
        refs.update(f'id:{i[0]}' for i in struct.iter_unpack('<I', value.get(name, b'')) if i[0])
    if not value.get('MOTX'):
        for offset in records(value.get('MOMT', b''), 64):
            refs.update(f'id:{read(value["MOMT"], "<I", offset+field)[0]}' for field in (12, 24, 36)
                        if read(value['MOMT'], '<I', offset+field)[0])
    else:
        refs.update(p.decode(errors='replace') for p in value['MOTX'].split(b'\0') if p)
    return sorted(refs)
