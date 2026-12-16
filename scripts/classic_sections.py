"""Read available fixed WDC5 sections without decrypting or zero-filling holes.

The callback reads exact offline ranges and raises EncryptedSectionError only
for a missing encryption key. Other failures remain fatal. Returned bytes are a
standalone WDC5 subset with logical string offsets rebased to its included rows.
Coverage is mandatory: a readable subset must never masquerade as a full table.
"""
import struct
from bisect import bisect_right

from classic_db2 import DB2Error, unpack
from classic_spells import schema, DEFINITIONS

LIMIT = 128 * 1024 * 1024

# Public WoWDBDefs manifest, pinned in third_party/wowdbdefs/SOURCE.md.
# Forever storage uses numeric references even for tables that Classic names.
TABLE_IDS = {
    'AnimKit': 1304323,
    'AnimKitBoneSet': 1375433,
    'AnimKitBoneSetAlias': 1266937,
    'AnimKitConfig': 1300872,
    'AnimKitConfigBoneSet': 1300873,
    'AnimKitPriority': 1266540,
    'AnimKitSegment': 1304324,
    'AnimationData': 1375431,
    'AreaTable': 1353545,
    'CharComponentTextureLayouts': 1360262,
    'CharComponentTextureSections': 1360263,
    'CharHairGeosets': 1256914,
    'CharacterFacialHairStyles': 1369752,
    'ChrClasses': 1361031,
    'ChrCustomizationChoice': 3450554,
    'ChrCustomizationConversion': 3463337,
    'ChrCustomizationElement': 3512765,
    'ChrCustomizationGeoset': 3456171,
    'ChrCustomizationMaterial': 3459652,
    'ChrCustomizationOption': 3384247,
    'ChrModel': 3384313,
    'ChrModelMaterial': 3566562,
    'ChrModelTextureLayer': 3548976,
    'ChrRaceXChrModel': 3490304,
    'ChrRaces': 1305311,
    'ComponentModelFileData': 1349053,
    'ComponentTextureFileData': 1278239,
    'CreatureDisplayInfo': 1108759,
    'CreatureDisplayInfoExtra': 1264997,
    'CreatureModelData': 1365368,
    'CreatureSoundData': 1344466,
    'Curve': 892585,
    'CurvePoint': 892586,
    'HelmetGeosetData': 2821752,
    'Item': 841626,
    'ItemAppearance': 982462,
    'ItemDisplayInfo': 1266429,
    'ItemDisplayInfoMaterialRes': 1280614,
    'ItemModifiedAppearance': 982457,
    'ItemRangedDisplayInfo': 1270315,
    'ItemVisuals': 1343605,
    'Light': 1375579,
    'LightData': 1375580,
    'LightParams': 1334669,
    'LightSkybox': 1308501,
    'LiquidType': 1371380,
    'Map': 1349477,
    'ModelFileData': 1337833,
    'ParticleColor': 1284820,
    'Positioner': 1251523,
    'PositionerState': 1251506,
    'PositionerStateEntry': 1251533,
    'SpellCastTimes': 1134089,
    'SpellChainEffects': 1343310,
    'SpellDuration': 1137828,
    'SpellItemEnchantment': 1362771,
    'SpellMisc': 1003144,
    'SpellMissileMotion': 897955,
    'SpellName': 1990283,
    'SpellProceduralEffect': 1140477,
    'SpellVisual': 897952,
    'SpellVisualAnim': 1140479,
    'SpellVisualEffectName': 897948,
    'SpellVisualEvent': 1685317,
    'SpellVisualKit': 897949,
    'SpellVisualKitAreaModel': 897951,
    'SpellVisualKitEffect': 1140480,
    'SpellVisualKitModelAttach': 897953,
    'SpellVisualMissile': 897954,
    'SpellXSpellVisual': 1101657,
    'Talent': 1369062,
    'TalentTab': 2178102,
    'SkillLineXTraitTree': 4505477,
    'SkillRaceClassInfo': 1240406,
    'TraitCond': 4543085,
    'TraitDefinition': 4420327,
    'TraitNode': 4420297,
    'TraitNodeEntry': 4420298,
    'TraitNodeGroupXTraitNode': 4420302,
    'TraitNodeXTraitNodeEntry': 4420304,
    'TextureFileData': 982459,
    'TransformMatrix': 1338702,
    'WMOAreaTable': 1355528,
    'WMOMinimapTexture': 1323241,
}
TABLE_PATHS = {'dbfilesclient/' + name.lower() + '.db2': name for name in TABLE_IDS}


def section_reader(read, read_range, coverage):
    """Provide existing adapters their normal DB2 bytes with explicit coverage."""
    def selected(path):
        name = TABLE_PATHS.get(path.lower())
        if not name:
            return read(path)
        resource = 'id:' + str(TABLE_IDS[name])
        data, report = readable_table(lambda at, size: read_range(resource, at, size), name)
        coverage[name] = report
        return data
    return selected


class EncryptedSectionError(OSError):
    pass


def readable_table(read_range, name):
    def exact(offset, size):
        if offset < 0 or size < 0 or offset + size > LIMIT:
            raise DB2Error('WDC5 range exceeds resource limit.')
        data = bytes(read_range(offset, size))
        if len(data) != size:
            raise DB2Error('Truncated WDC5 range.')
        return data

    header = bytearray(exact(0, 204))
    if header[:4] != b'WDC5':
        raise DB2Error('Expected WDC5.')
    values = list(unpack(header, '<9I2H7I', 136))
    records, fields, stride = values[:3]
    total_fields, count = values[11], values[-1]
    if (values[9] & 1 or not stride or not 0 < count <= 4096 or
            not 0 < fields == total_fields <= 4096 or values[14] != fields * 24):
        raise DB2Error('Unsupported fixed WDC5 section layout.')
    descriptors = exact(204, count * 40)
    sections = [unpack(descriptors, '<Q8I', i * 40) for i in range(count)]
    if sum(row[2] for row in sections) != records or sum(row[3] for row in sections) != values[3]:
        raise DB2Error('WDC5 section totals disagree with header.')
    metadata_start = 204 + count * 40
    metadata = exact(metadata_start, total_fields * 4 + values[14] + values[15] + values[16])
    metadata_end = metadata_start + len(metadata)
    fields, _, _ = schema(name, f'{values[5]:08x}')
    if len(fields) != total_fields:
        raise DB2Error('WDC5 field count disagrees with pinned schema.')
    columns = (DEFINITIONS / (name + '.dbd')).read_text().split('\n\n')[0]
    text_names = {line.split()[1].rstrip('?') for line in columns.splitlines()
                  if line.startswith(('string ', 'locstring '))}
    text_offsets = []
    for index, field in enumerate(fields):
        if field not in text_names:
            continue
        bit, bits, _, kind, *_ = unpack(metadata, '<HH5I', total_fields * 4 + index * 24)
        if kind != 0 or not bits or bits % 32 or bit % 8 or bit + bits > stride * 8:
            raise DB2Error(f'Unsupported {name}.{field} string storage.')
        text_offsets.extend(bit // 8 + i * 4 for i in range(bits // 32))

    included, omitted = [], []
    prior_records = prior_strings = 0
    previous_end = metadata_end
    for index, row in enumerate(sections):
        key, offset, rows, strings, sparse_end, ids, relations, sparse, copies = row
        size = rows * stride + strings + ids + copies * 8 + relations
        if sparse_end or sparse or ids not in (0, rows * 4) or offset < previous_end:
            raise DB2Error('Unsupported or overlapping WDC5 section.')
        previous_end = offset + size
        try:
            payload = bytearray(exact(offset, size))
        except EncryptedSectionError:
            if not key:
                raise DB2Error('An unencrypted WDC5 section could not be read.')
            omitted.append({'section': index, 'keyName': f'{key:016X}', 'records': rows, 'copies': copies})
        else:
            included.append((row, payload, prior_records, prior_strings))
        prior_records += rows
        prior_strings += strings
    if not included:
        raise EncryptedSectionError('No readable WDC5 sections.')

    kept_records = sum(row[2] for row, *_ in included)
    kept_strings = sum(row[3] for row, *_ in included)
    values[0], values[3], values[-1] = kept_records, kept_strings, len(included)
    struct.pack_into('<9I2H7I', header, 136, *values)
    offset = 204 + len(included) * 40 + len(metadata)
    directories, payloads = [], []
    # A later section may reuse a string from an earlier one. Map each
    # retained string interval into the compacted table before moving rows.
    starts, ranges = [], []
    new_strings = 0
    for row, _, _, old_strings in included:
        if row[3]:
            starts.append(old_strings)
            ranges.append((old_strings + row[3], new_strings - old_strings))
            new_strings += row[3]
    new_records = 0
    for row, payload, old_records, _ in included:
        for record in range(row[2]):
            for field in text_offsets:
                at = record * stride + field
                relative = unpack(payload, '<i', at)[0]
                if not relative:
                    continue
                # WDC5 points into a virtual concatenation of all records followed
                # by all string blocks, rather than physical section file offsets.
                logical = (old_records + record) * stride + field + relative - records * stride
                block = bisect_right(starts, logical) - 1
                if block < 0 or logical >= ranges[block][0]:
                    raise DB2Error(f'{name} string is outside its section.')
                rebased = kept_records * stride + logical + ranges[block][1] - (new_records + record) * stride - field
                if not -(1 << 31) <= rebased < (1 << 31):
                    raise DB2Error('WDC5 string offset overflow.')
                struct.pack_into('<i', payload, at, rebased)
        descriptor = list(row)
        descriptor[0], descriptor[1] = 0, offset
        directories.append(struct.pack('<Q8I', *descriptor))
        payloads.append(payload)
        offset += len(payload)
        new_records += row[2]
    coverage = {'complete': not omitted, 'sourceRecords': records,
                'includedRecords': kept_records,
                'includedCopies': sum(row[8] for row, *_ in included),
                'sourceSections': count, 'includedSections': len(included),
                'omittedSections': omitted, 'zeroFilledBytes': 0}
    return bytes(header) + b''.join(directories) + metadata + b''.join(payloads), coverage
