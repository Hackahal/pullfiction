"""Optional Classic talent metadata from the selected local client, never allocations.

Pinned WoWDBDefs describes rank spells and zero-based prerequisite ranks. Public
output uses zero-based grid cells and one-based required ranks. Icons are local
file references, not bundled textures. Missing encrypted sections stay missing.
"""
from classic_db2 import DB2Error, catalog_product
from collections import defaultdict
from classic_sections import EncryptedSectionError, TABLE_IDS as CLIENT_TABLE_IDS
from classic_table_strings import named_table

# File IDs are from the pinned WoWDBDefs manifest.json, not guessed filenames.
TABLE_IDS = {'Talent': 1369062, 'TalentTab': 2178102, 'ChrClasses': 1361031}
LAYOUTS = {'Talent': '147b0045', 'TalentTab': 'b436f3c7', 'ChrClasses': 'afc9b0c2'}
TRAIT_LAYOUTS = {
    'SkillLineXTraitTree': '853b88d6',
    'SkillRaceClassInfo': '24277b48',
    'TraitCond': 'bfdd1994',
    'TraitDefinition': '060a9f4c',
    'TraitNode': 'a01a518a',
    'TraitNodeEntry': '733b015d',
    'TraitNodeGroupXTraitNode': 'b9288eb8',
    'TraitNodeXTraitNodeEntry': '802ed455',
}


def attach_traits(tables, trees):
    """Resolve Forever node/entry pairs using the client's spend groups.

    The three 30-point gates each reference an entire branch, including its
    final talent. The branches follow TalentTab order from left to right.
    Legacy rank spell IDs cannot determine membership because talents moved.
    """
    skills, members, gates, entries = (defaultdict(set) for _ in range(4))
    for row in tables['SkillRaceClassInfo'].values():
        skills[row['SkillID']].add(row['ClassMask'])
    for row in tables['TraitNodeGroupXTraitNode'].values():
        members[row['TraitNodeGroupID']].add(row['TraitNodeID'])
    for row in tables['TraitCond'].values():
        if row['CondType'] == 0 and row['SpentAmountRequired'] == 30:
            gates[row['TraitTreeID']].add(row['TraitNodeGroupID'])
    for row in tables['TraitNodeXTraitNodeEntry'].values():
        entries[row['TraitNodeID']].add(row['TraitNodeEntryID'])
    nodes = tables['TraitNode']
    for link in tables['SkillLineXTraitTree'].values():
        tree_id = link['TraitTreeID']
        masks = skills[link['SkillLineID']]
        if len(masks) != 1 or (mask := next(iter(masks))) <= 0 or mask & (mask - 1):
            raise DB2Error('Ambiguous Forever talent class.')
        tabs = [tree for tree in trees if tree['classId'] == mask.bit_length()]
        groups = [members[key] for key in gates[tree_id]]
        expected = {key for key, row in nodes.items() if row['TraitTreeID'] == tree_id}
        if ([tab['order'] for tab in tabs] != [0, 1, 2] or any('traits' in tab for tab in tabs)
                or len(groups) != 3 or not all(groups) or set.union(*groups) != expected
                or sum(map(len, groups)) != len(expected)):
            raise DB2Error('Incomplete or overlapping Forever talent groups.')
        groups.sort(key=lambda group: min(nodes[key]['PosX'] for key in group))
        for left, right in zip(groups, groups[1:]):
            if max(nodes[key]['PosX'] for key in left) >= min(nodes[key]['PosX'] for key in right):
                raise DB2Error('Ambiguous Forever talent tree order.')
        for tab, group in zip(tabs, groups):
            tab['traits'] = []
            for key in sorted(group, key=lambda k: (nodes[k]['PosY'], nodes[k]['PosX'], k)):
                if not entries[key]:
                    raise DB2Error('Missing Forever talent node entries.')
                for entry_id in sorted(entries[key]):
                    entry = tables['TraitNodeEntry'].get(entry_id)
                    definition = entry and tables['TraitDefinition'].get(entry['TraitDefinitionID'])
                    if not definition or definition['SpellID'] <= 0 or not 1 <= entry['MaxRanks'] <= 20:
                        raise DB2Error('Invalid Forever talent definition or rank.')
                    tab['traits'].append({
                        'nodeID': key, 'id': entry_id, 'maxRank': entry['MaxRanks'],
                        'spellID': definition['SpellID'],
                        'name': definition['OverrideName_lang'], 'iconFile': definition['OverrideIcon'],
                    })


def talent_catalog(read, source, table=None):
    # Both products use the same three pinned talent layouts.
    forever = catalog_product(source) == 'wowf'
    tables, layouts, coverage, unavailable = {}, {}, {}, []
    required = LAYOUTS | TRAIT_LAYOUTS if forever else LAYOUTS
    for name, expected_layout in required.items():
        file_id = CLIENT_TABLE_IDS[name]
        try:
            if table is None:
                rows, layout = named_table(read('id:' + str(file_id)), name)
                report = {'complete': True, 'includedRecords': len(rows)}
            else:
                result = table(name)
                rows = {row['ID']: row for row in result['rows']}
                layout, report = result['layout'], result['coverage']
            if layout != expected_layout:
                raise DB2Error(f'Unsupported {name} talent layout {layout}; expected {expected_layout}.')
            tables[name], layouts[name], coverage[name] = rows, layout, report
        except EncryptedSectionError:
            tables[name] = {}
            coverage[name] = {'complete': False, 'includedRecords': 0}
            unavailable.append(name)
    complete = all(coverage[name]['complete'] for name in LAYOUTS)
    trees = []
    for row in tables['TalentTab'].values():
        mask = row['ClassMask']
        classes = [key for key in tables['ChrClasses'] if 1 <= key <= 32 and mask & (1 << (key - 1))]
        if len(classes) != 1:
            if not coverage['ChrClasses']['complete']:
                continue
            raise DB2Error('Talent tab must identify exactly one readable player class.')
        if not isinstance(row['Name_lang'], str) or not row['Name_lang'] or not 0 <= row['OrderIndex'] <= 2:
            raise DB2Error('Invalid Classic talent tab name or order.')
        trees.append({'id': row['ID'], 'classId': classes[0], 'name': row['Name_lang'],
                      'icon': 'id:' + str(row['SpellIconID']) if row['SpellIconID'] > 0 else '',
                      'order': row['OrderIndex'], 'nodes': []})
    by_id = {tree['id']: tree for tree in trees}
    for row in tables['Talent'].values():
        tree = by_id.get(row['TabID'])
        if tree is None:
            if not complete:
                continue
            raise DB2Error('Talent node names an absent tree.')
        ranks = row['SpellRank']
        populated = [value for value in ranks if value]
        # Forever 1.60.1 leaves Talent.ClassID unset. The validated single-class
        # TalentTab.ClassMask is authoritative. Never accept a conflicting ID.
        use_tab = forever and row['ClassID'] == 0
        if ((not use_tab and row['ClassID'] != tree['classId']) or not 0 <= row['TierID'] <= 6 or
                not 0 <= row['ColumnIndex'] < 4 or not 1 <= len(populated) <= 5 or
                ranks[:len(populated)] != populated or any(value <= 0 for value in populated)):
            raise DB2Error('Invalid Classic talent node class, grid or rank spells.')
        prerequisites = [{'id': key, 'rank': rank + 1}
                         for key, rank in zip(row['PrereqTalent'], row['PrereqRank']) if key]
        tree['nodes'].append({'id': row['ID'], 'row': row['TierID'], 'column': row['ColumnIndex'],
                              'maxRank': len(populated), 'ranks': populated, 'prerequisites': prerequisites})
    for tree in trees:
        nodes = {node['id']: node for node in tree['nodes']}
        cells = {(node['row'], node['column']) for node in tree['nodes']}
        if len(cells) != len(nodes):
            raise DB2Error('Multiple talent nodes occupy the same grid cell.')
        for node in tree['nodes']:
            for prereq in node['prerequisites']:
                parent = nodes.get(prereq['id'])
                if (parent is None and complete) or (parent is not None and not 1 <= prereq['rank'] <= parent['maxRank']):
                    raise DB2Error('Invalid talent prerequisite or required rank.')
        tree['nodes'].sort(key=lambda node: (node['row'], node['column'], node['id']))
    trees.sort(key=lambda tree: (tree['classId'], tree['order'], tree['id']))
    complete = all(report['complete'] for report in coverage.values())
    if forever and complete:
        attach_traits(tables, trees)
    return {'schema': 1, 'source': source, 'layouts': layouts, 'trees': trees,
            'classes': [{'id': key, 'name': row['Name_lang']} for key, row in sorted(tables['ChrClasses'].items())],
            'readable': bool(trees), 'partial': not complete,
            'coverage': {'complete': complete, 'tables': coverage, 'unavailableTables': unavailable},
            'reason': 'Some local talent sections are encrypted or unavailable.' if not complete else ''}
