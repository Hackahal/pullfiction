"""Compare the serialized Forever catalog with installed DB2 rows. Never writes a pack."""
import argparse
from collections import defaultdict
import json
from pathlib import Path
import runpy

from classic_creatures import creature_catalog
from classic_db2 import f32
from classic_table_strings import DEFINITIONS, named_table
from forever_templates import creature_templates

TABLES = {'CreatureDisplayInfo': 'displays', 'CreatureModelData': 'models', 'CreatureDisplayInfoExtra': 'extras'}
ALIASES = {
    'TextureVariationFileDataID': 'textures', 'ExtendedDisplayInfoID': 'extraDisplayID',
    'PortraitTextureFileDataID': 'portraitFileDataID', 'NPCSoundID': 'npcSoundID',
    'CreatureModelAlpha': 'alpha', 'CreatureModelScale': 'scale', 'ModelScale': 'scale',
    'GeoBox': 'bounds', 'FootprintTextureLength': 'footprintLength', 'FootprintTextureWidth': 'footprintWidth',
    'DisplayRaceID': 'race', 'DisplaySexID': 'sex', 'DisplayClassID': 'classID',
    'HDBakeMaterialResourcesID': 'hdBakeMaterialResourcesID',
}


def verify_table(storage, name, packed):
    rows, _ = named_table(storage.read(f'dbfilesclient/{name.lower()}.db2'), name)
    if set(map(str, rows)) != set(packed):
        raise ValueError(f'{name} row IDs differ from installed DB2.')
    columns = (DEFINITIONS / (name + '.dbd')).read_text().split('\n\n')[0]
    floats = {line.split()[1].rstrip('?') for line in columns.splitlines() if line.startswith('float ')}
    checked = unknown = 0
    for key, raw in rows.items():
        target = packed[str(key)]
        for field, value in raw.items():
            if field == 'ID':
                continue
            if field.startswith('Field_'):
                unknown += bool(value)
                continue
            if field in floats:
                value = [f32(v) for v in value] if isinstance(value, list) else f32(value)
            elif field == 'Flags':
                value &= 0xffffffff
            elif field in ('BloodID', 'FootprintTextureID') and value >= 2**31:
                value -= 2**32
            prop = ALIASES.get(field, field[0].lower() + field[1:])
            optional = field in ('NPCSoundID', 'PortraitCreatureDisplayInfoID', 'ObjectEffectPackageID',
                                 'AnimReplacementSetID', 'StateSpellVisualKitID', 'MountPoofSpellVisualKitID',
                                 'DissolveEffectID', 'DissolveOutEffectID', 'ConditionalCreatureModelID')
            if target.get(prop, 0 if optional else None) != value:
                raise ValueError(f'{name}[{key}].{field} differs from catalog {prop}.')
            checked += 1
    return {'rows': len(rows), 'fieldsChecked': checked, 'nonzeroUnnamedFields': unknown}


def verify_transforms(effects, catalog, templates):
    rows, layout, coverage = effects
    if not coverage['complete']:
        raise ValueError('SpellEffect has unreadable sections. Cannot verify every transform.')
    grouped = defaultdict(list)
    for row in rows:
        if row['Effect'] == 6 and row['EffectAura'] == 56:
            grouped[row['SpellID']].append((row['DifficultyID'], row['EffectMiscValue'][0]))
    expected = {}
    for spell, variants in grouped.items():
        defaults = [entry for difficulty, entry in variants if difficulty == 0]
        if spell > 0 and defaults and defaults[0] > 0 and all(entry == defaults[0] for _, entry in variants):
            expected[str(spell)] = defaults[0]
    if catalog['transformTemplates'] != expected or catalog['transformCoverage'] != {
            'layout': layout, 'sourceRecords': coverage['sourceRecords'], 'includedRecords': coverage['includedRecords']}:
        raise ValueError('Catalog differs from installed Transform effects.')
    def resolved(entry):
        display = templates.get(str(entry), {}).get('displayID')
        model = catalog['displays'].get(str(display), {}).get('modelID')
        return bool(catalog['models'].get(str(model), {}).get('fileDataID'))
    return {'records': coverage['includedRecords'], 'directEffects': sum(map(len, grouped.values())),
            'templates': len(expected), 'unresolvedSpells': len(grouped) - len(expected),
            'zeroEntryEffects': sum(entry == 0 for group in grouped.values() for _, entry in group),
            'localEntryDisplayModelJoins': sum(resolved(entry) for entry in expected.values())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--install', required=True, type=Path)
    parser.add_argument('--library', required=True, type=Path)
    parser.add_argument('--wow-definitions', type=Path)
    parser.add_argument('--catalog', type=Path, help='Existing creature JSON. Default builds fresh catalog in memory.')
    args = parser.parse_args()
    pack = runpy.run_path(str(Path(__file__).with_name('prepare-hosted-assets.py')))
    assets = pack['assets']
    build = assets.client_build(args.install, 'wowf')
    templates = (creature_templates(args.install, build) or {}).get('templates', {})
    with assets.CascStorage(args.install, args.library, 'wowf', definitions=args.wow_definitions) as storage:
        if args.catalog:
            catalog = json.loads(args.catalog.read_bytes())
        else:
            catalog = creature_catalog(storage.read, build)
            pack['add_transform_templates'](storage, build, catalog)
            catalog = json.loads(pack['json_bytes'](catalog))
        if catalog['source'] != build:
            raise ValueError('Catalog and installed Forever build differ.')
        result = {key: verify_table(storage, name, catalog[key]) for name, key in TABLES.items()}
        result['transforms'] = verify_transforms(pack['transform_tools'].load_effects(storage), catalog, templates)
    displays = catalog['displays'].values()
    result.update(version=build['version'], localTemplateCount=len(templates),
                  displaysWithoutModelFile=sum(not catalog['models'][str(d['modelID'])]['fileDataID'] for d in displays),
                  transparentDisplays=sum(d['alpha'] == 0 for d in displays),
                  fourthSlotDisplays=sum(bool(d['textures'][3]) for d in displays))
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
