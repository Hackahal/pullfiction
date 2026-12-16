"""Classic player rigs stored inside the Forever client.

The standard displays have their own models, UV layout and choice IDs.
ChrRaceXChrModel and the five legacy conversion dials point to the enhanced
rigs. Never put their atlas or a geoset from those rigs on a standard mesh.
"""
from collections import defaultdict

from classic_db2 import DB2Error


# Original playable display IDs, indexed by race and sex. Resolve all model,
# material and file references through this installation's own tables.
DISPLAYS = {1:(49, 50), 2:(51, 52), 3:(53, 54), 4:(55, 56),
            5:(57, 58), 6:(59, 60), 7:(1563, 1564), 8:(1478, 1479)}


def standard_links(tables):
    models = defaultdict(list)
    for model in tables['ChrModel'].values():
        models[model['DisplayID']].append(model)
    result = {}
    for key, link in tables['ChrRaceXChrModel'].items():
        race, sex = link['ChrRacesID'], link['Sex']
        if race not in DISPLAYS:
            result[key] = link
            continue
        if sex not in (0, 1):
            raise DB2Error('Invalid playable body sex.')
        candidates = models[DISPLAYS[race][sex]]
        if len(candidates) != 1 or candidates[0]['Sex'] != sex or candidates[0]['CharComponentTextureLayoutID'] != 203:
            raise DB2Error('Missing or ambiguous Forever Classic player model.')
        result[key] = dict(link, ChrModelID=candidates[0]['ID'])
    return result


def standard_tables(tables):
    """Translate legacy choices to estimates on the standard model.

    The client has no separate conversion rows for these rigs. Match authored
    option names and choice positions within the same body. Omit HD-only
    options. Preserve dependent look conditions and reject ambiguous matches.
    """
    links = standard_links(tables)
    bodies = {tables['ChrRaceXChrModel'][key]['ChrModelID']:link
              for key, link in links.items() if link['ChrRacesID'] in DISPLAYS}
    options, choices = tables['ChrCustomizationOption'], tables['ChrCustomizationChoice']
    targets = defaultdict(list)
    for choice in choices.values():
        option = options.get(choice['ChrCustomizationOptionID'])
        if option:
            targets[option['ChrModelID'], option['Name_lang'], choice['OrderIndex']].append(choice['ID'])
    converted = {}
    for key, row in tables['ChrCustomizationConversion'].items():
        race = row['ChrRacesID']
        if race not in DISPLAYS:
            continue
        source = choices[row['ChrCustomizationChoiceID']]
        option = options[source['ChrCustomizationOptionID']]
        body = bodies.get(option['ChrModelID'])
        if not body or body['ChrRacesID'] != race or row['Sex'] not in (-1, body['Sex']):
            raise DB2Error('Legacy choice and player body disagree.')
        name, position = option['Name_lang'], source['OrderIndex']
        # These four enhanced models redirect the beard dial to eyebrows or
        # grime. Their standard models still have a dedicated facial hair dial.
        if body['Sex'] == 0 and race in (1, 2, 4, 7) and row['OptionID'] == 5:
            name, position = 'Facial Hair', row['Data']
        matches = targets[body['ChrModelID'], name, position]
        if len(matches) > 1:
            raise DB2Error('Ambiguous Classic player choice.')
        if matches:
            converted[key] = dict(row, ChrCustomizationChoiceID=matches[0])
    return dict(tables, ChrRaceXChrModel=links, ChrCustomizationConversion=converted)
