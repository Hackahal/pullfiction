#!/usr/bin/env python3
"""Import saved db.icy-veins.com/api/catalog/wowf/npc/{id} JSON files offline."""
import argparse
import json
from pathlib import Path
import re
import tempfile


def require(condition, message):
    if not condition:
        raise ValueError(message)


def unique_object(pairs):
    result = dict(pairs)
    require(len(result) == len(pairs), 'Duplicate JSON object key.')
    return result


def read(path):
    value = json.loads(path.read_bytes(), object_pairs_hook=unique_object)
    require(isinstance(value, dict), f'Expected a JSON object in {path}.')
    return value


def positive(value, label, maximum=999_999):
    require(type(value) is int and 0 < value <= maximum, f'Invalid {label}.')
    return value


def key_id(key):
    require(re.fullmatch(r'[1-9][0-9]{0,5}', key), 'Invalid numeric reference key.')
    return int(key)


def model_file(display, displays, models):
    row = displays.get(str(positive(display, 'display ID')))
    require(isinstance(row, dict), f'Display {display} is absent from the local catalog.')
    model = positive(row.get('modelID'), 'model ID')
    record = models.get(str(model))
    require(isinstance(record, dict), f'Display {display} refers to missing model {model}.')
    return model, positive(record.get('fileDataID'), 'model file ID', 0xffffffff)


def catalog(creatures, observations):
    source = creatures.get('source')
    require(isinstance(source, dict) and source.get('product') == 'wowf', 'Expected a Forever creature catalog.')
    version, key = source.get('version'), source.get('buildKey')
    require(isinstance(version, str) and re.fullmatch(r'1\.60\.1\.[1-9][0-9]*', version) and
            isinstance(key, str) and re.fullmatch(r'[0-9a-f]{32}', key), 'Invalid Forever catalog build.')
    displays, models = creatures.get('displays'), creatures.get('models')
    require(isinstance(displays, dict) and isinstance(models, dict) and displays and models,
            'Missing creature displays or models.')
    if observations is not None:
        require(observations.get('buildKey') == key, 'Observations belong to another build.')
        patches = observations.get('displayPatches', {})
        require(isinstance(patches, dict), 'Invalid display patches.')
        for label in patches:
            display = key_id(label)
            model, _ = model_file(display, patches, models)
            if label in displays:
                require(model_file(display, displays, models)[0] == model,
                        f'Display {display} has conflicting models.')
        displays = patches | displays  # Only fill absent rows.
    return version, key, displays, models


def validate_variants(entry, variants, displays, models):
    require(isinstance(variants, list) and 1 <= len(variants) <= 64, f'Invalid variant count for NPC {entry}.')
    seen, signatures = set(), set()
    for row in variants:
        require(isinstance(row, list) and len(row) == 3, f'Invalid display tuple for NPC {entry}.')
        display, scale, file = row
        model, expected = model_file(display, displays, models)
        require(positive(file, 'model file ID', 0xffffffff) == expected, f'Model file mismatch for NPC {entry}.')
        require(type(scale) in (float, int) and 0 < scale <= 100, f'Invalid scale for NPC {entry}.')
        require(display not in seen, f'Duplicate display for NPC {entry}.')
        seen.add(display)
        signatures.add((model, scale))
    require(len(signatures) == 1, f'Multiple models or scales for NPC {entry}.')


def npc(document, build, displays, models):
    entry = positive(document.get('id'), 'NPC ID')
    entity, children, history = (document.get(field) for field in ('entity', 'children', 'history'))
    require(document.get('type') == 'npc' and document.get('product') == 'wowf' and
            isinstance(entity, dict) and entity.get('product') == 'wowf' and
            positive(entity.get('id'), 'entity ID') == entry, f'Invalid Forever NPC {entry}.')
    added = positive(entity.get('added_in_build'), 'added build')
    require(added <= build and 'removed_in_build' in entity and entity['removed_in_build'] is None,
            f'Inactive NPC {entry}.')
    require(isinstance(history, list) and history, f'Missing build history for NPC {entry}.')
    has_build = False
    for event in history:
        require(isinstance(event, dict), f'Invalid history for NPC {entry}.')
        number = positive(event.get('build'), 'history build')
        require(added <= number and event.get('version') == f'1.60.1.{number}',
                f'Incompatible history for NPC {entry}.')
        if number <= build:
            has_build = True
            continue
        # Earth and Wind totems received a health-only hotfix in 71427.
        # Require a full earlier record and reject any later appearance change.
        diff = event.get('diff')
        changes = json.loads(diff, object_pairs_hook=unique_object) if isinstance(diff, str) else None
        require(event.get('change_kind') == 1 and isinstance(changes, dict)
                and set(changes) == {'health_multiplier'}, f'Incompatible history for NPC {entry}.')
    require(has_build, f'Missing compatible history for NPC {entry}.')
    rows = children.get('npc_display') if isinstance(children, dict) else None
    require(isinstance(rows, list) and 1 <= len(rows) <= 64, f'Invalid display count for NPC {entry}.')
    variants, weights = [None] * len(rows), [None] * len(rows)
    for row in rows:
        require(isinstance(row, dict) and row.get('product') == 'wowf' and
                positive(row.get('npc_id'), 'display owner') == entry and row.get('removed_in_build') is None,
                f'Invalid display owner or inactive display for NPC {entry}.')
        index, weight = row.get('order_index'), row.get('probability')
        require(type(index) is int and 0 <= index < len(rows) and variants[index] is None,
                f'Invalid display order for NPC {entry}.')
        require(type(weight) in (float, int) and 0 <= weight < float('inf'), f'Invalid probability for NPC {entry}.')
        weights[index] = weight
        display = row.get('display_id')
        variants[index] = [display, row.get('scale'), model_file(display, displays, models)[1]]
    # A sole probability-one display is unambiguous. Some invisible
    # triggers also list a zero-probability editor/debug representation.
    if set(weights) == {0, 1} and weights.count(1) == 1:
        variants = [variants[weights.index(1)]]
    else:
        require(len(set(weights)) == 1, f'Unequal display weights for NPC {entry}.')
    validate_variants(entry, variants, displays, models)
    return str(entry), variants


def update(inputs, creatures, observations, output):
    paths = [*inputs, creatures] + ([observations] if observations else [])
    require(inputs and not output.is_symlink() and all(path.resolve() != output.resolve() for path in paths),
            'Use a separate output file.')
    version, key, displays, models = catalog(read(creatures), read(observations) if observations else None)
    entries = {}
    if output.exists():
        old = read(output)
        require(set(old) == {'version', 'buildKey', 'entries'} and old['version'] == version and
                old['buildKey'] == key and isinstance(old['entries'], dict),
                'Existing output is not a matching Forever reference file.')
        entries = old['entries']
        for label, variants in entries.items():
            validate_variants(key_id(label), variants, displays, models)
    incoming = {}
    for path in inputs:
        try:
            label, variants = npc(read(path), int(version.rsplit('.', 1)[1]), displays, models)
            require(label not in incoming, f'Duplicate input for NPC {label}.')
            incoming[label] = variants
        except ValueError as exc:
            raise ValueError(f'{path}: {exc}') from exc
    entries.update(incoming)
    lines = [f'    "{k}": {json.dumps(entries[k], separators=(",", ":"), allow_nan=False)}'
             for k in sorted(entries, key=int)]
    text = ('{\n  "version": "' + version + '",\n  "buildKey": "' + key + '",\n  "entries": {\n' +
            ',\n'.join(lines) + '\n  }\n}\n')
    with tempfile.NamedTemporaryFile(dir=output.parent, delete=False) as stream:
        temp = Path(stream.name)
    try:
        temp.write_bytes(text.encode('ascii'))
        temp.replace(output)
    finally:
        temp.unlink(missing_ok=True)
    return len(entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('inputs', type=Path, nargs='+', help='Saved Icy Veins NPC JSON files')
    parser.add_argument('--creatures', required=True, type=Path)
    parser.add_argument('--observations', type=Path, help='Build-matched local creature templates JSON')
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    try:
        count = update(args.inputs, args.creatures, args.observations, args.output)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(f'Validated {count} NPC references in {args.output}.')


if __name__ == '__main__':
    main()
