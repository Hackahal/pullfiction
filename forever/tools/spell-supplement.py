"""Produce a local, additive spell pack from one or more check-spells.ts reports.

python -B tools/spell-supplement.py --install WOW --library CASCLIB --wow-definitions WOW_TXT \
    --pack BASE --audit AUDIT.json [--audit OTHER.json ...] --output FRESH_DIRECTORY

Conversion preserves shader IDs and TXAC. Drawing either still requires the
corresponding renderer capability. No local client files or base pack are edited.
"""
import argparse
import base64
from functools import lru_cache
import json
from pathlib import Path
import runpy
import struct
import sys
import zlib

SCRIPTS = Path(__file__).resolve().parents[2] / "scripts"
sys.path.insert(0, str(SCRIPTS))
import classic_compat as cc
import classic_db2 as db
import classic_terrain as terrain
from hosted_assets import CHUNK_BYTES, HEX, ChunkWriter, audit, digest, revision


class ForeverEffect(cc.Adapter):
    """Carry both TXAC mode bytes in PFP6's existing u32 coordinate field.

    The legacy consumer only accepts linear scrolling on multi-layer sprites.
    Separate conversion from rendering support. Validate the original table,
    run all standard checks for the other channels, then put back both bytes.
    """
    def particles(self):
        txac = self.parts.get(b'TXAC')
        if not txac:
            return super().particles()
        _, modes = cc.texture_combiners(self.b, txac)
        if any((v & 255) not in (0, 1, 3) or (v >> 8) not in (0, 1, 3) for v in modes):
            raise cc.CompatError('Unknown texture coordinate selector')
        del self.parts[b'TXAC']
        try:
            records = super().particles()
        finally:
            self.parts[b'TXAC'] = txac
        for i, record in enumerate(records):
            if len(record) != 248:
                raise cc.CompatError('Expected PFP6 particle extension')
            records[i] = record[:152] + struct.pack('<I', modes[i]) + record[156:]
        return records


def convert(model, skins, read_file):
    adapter = ForeverEffect(cc.inline_skeleton(model, read_file), skins, read_file)
    converted = adapter.convert()
    # Existing UV selector layouts are defined for these static combiners.
    # Check that every retained shader and stage count survived conversion.
    for source, profile in zip(skins, cc.table(converted, 0x4c, 44), strict=True):
        count, start = cc.read(profile, '<II', 32)
        old = cc.table(source, 36, 24)
        if count != len(old):
            raise cc.CompatError("Changed batch count")
        for i, batch in enumerate(old):
            for field in (2, 14):
                if cc.read(batch, '<H', field) != cc.read(converted, '<H', start + 24*i + field):
                    raise cc.CompatError("Changed shader or layer count")
    txac = adapter.parts.get(b'TXAC')
    if txac and cc.read(adapter.b, '<I', 0x128)[0]:
        materials, = cc.read(adapter.b, '<I', 0x70)
        magic, start, n = struct.unpack_from('<4sII', converted, len(converted)-12)
        if magic != b'PFP6' or n != cc.read(adapter.b, '<I', 0x128)[0] or any(
                cc.read(converted, '<I', start+248*i+152) != cc.read(txac, '<H', 2*(materials+i))
                for i in range(n)):
            raise cc.CompatError("Changed particle texture coordinates")
    return converted


def base_reader(root, base):
    @lru_cache(maxsize=3)
    def unpack(sha):
        if not HEX.fullmatch(sha) or not 0 < base["chunks"][sha]["rawBytes"] <= CHUNK_BYTES:
            raise ValueError("Invalid base chunk")
        data = (root/"chunks"/(sha+".bin.gz")).read_bytes()
        if digest(data) != sha:
            raise ValueError("Base chunk hash mismatch")
        decoder = zlib.decompressobj(16+zlib.MAX_WBITS)
        raw = decoder.decompress(data, CHUNK_BYTES+1)
        if not decoder.eof or decoder.unused_data or len(raw) != base["chunks"][sha]["rawBytes"]:
            raise ValueError("Invalid base compression")
        return raw

    def read(entry):
        data = b"".join(cc.span(unpack(p["chunk"]), p["offset"], p["length"]) for p in entry["parts"])
        if digest(data) != entry["sha256"]:
            raise ValueError("Base resource hash mismatch")
        return data
    return read


def tint_correction(data, source):
    """Reconstruct only the missing constant keys in older verified PFM1 packs."""
    n = cc.read(data, '<I', 0x1C)[0]
    if n < 2:
        return
    white = struct.pack('<3f', 1, 1, 1)
    rows = []
    for index, track in enumerate(cc.table(data, 0x54, 56)):
        if cc.read(track, '<Hh', 0) != (0, -1):
            continue
        count, start = cc.read(track, '<II', 20)
        if count != n or cc.span(data, start, 12) == white or cc.span(data, start+12, (n-1)*12) != white*(n-1):
            continue
        rows.append((index, start))
    if not rows:
        return
    md = source()
    count, base = cc.read(md, '<II', 0x48)
    if count != cc.read(data,'<I',0x54)[0] or n != cc.read(md,'<I',0x1C)[0]:
        return
    changed = []
    out = bytearray(data)
    for index, start in rows:
        rgb = cc.constant_rgb(md, base + 40*index)
        if rgb is None:
            continue
        tint = struct.pack('<3f', *rgb)
        if cc.span(data, start, 12) != tint:
            raise ValueError('Material tint differs from installed game')
        out[start+12:start+12*n] = tint*(n-1)
        changed.append(index)
    if changed:
        return dict(before=digest(data), after=digest(out), rows=changed), bytes(out)


def particle_correction(data, md):
    """Certify missing scalar defaults against this build's original MD21.

    Store only emitter and channel indices. Reapplying the correction copies
    the existing first key, never a supplied float or arbitrary byte offset.
    """
    sequences = cc.table(md, 0x1c, 64)
    slots = len(sequences)
    count, base = cc.read(md, '<II', 0x128)
    clips = cc.table(data, 0x1c, 68)
    old_count, records = cc.read(data, '<II', 0x13c)
    if (count != old_count or slots != len(clips) or
            any(seq[:4] != clip[:4] or cc.read(seq, '<I', 4)[0] !=
                cc.read(clip, '<I', 8)[0] - cc.read(clip, '<I', 4)[0]
                for seq, clip in zip(sequences, clips))):
        raise ValueError('Particle layout differs from installed game')
    out = bytearray(data)
    tracks = []
    for i in range(count):
        emitter = base + 492*i
        constants = cc.particle_constants(md, emitter, sequences)
        for offset, (value,) in constants.items():
            if offset == 132 and cc.read(md, '<I', emitter+4)[0] & 0x800000:
                _, _, z = struct.unpack('<bbh', struct.pack('<I', value))
                value = cc.vertical_gravity(z)
            default = 1 if offset == 152 else 0
            if value == default:
                continue
            bind = struct.pack('<f', default)
            first = struct.pack('<f', value)
            channel = cc.PARTICLE_SCALARS.index(offset)
            at = records + 504*i + 52 + 28*channel
            mode, clock, nr, ranges, nt, times, nv, keys = cc.read(data, '<Hh6I', at)
            if ((mode, clock, nr, nt, nv) != (0, -1, slots, slots, slots) or
                    keys < 0x14c or keys + 4*slots > records or
                    cc.span(data, keys, 4) != first or
                    any(cc.read(data, '<II', ranges+8*j) != (j, j) or
                        cc.read(data, '<I', times+4*j) != cc.read(clip, '<I', 4)
                        for j, clip in enumerate(clips))):
                raise ValueError('Particle track differs from installed game')
            rest = cc.span(data, keys+4, 4*(slots-1))
            if rest == first*(slots-1):
                continue
            if rest != bind*(slots-1):
                raise ValueError('Unexpected particle defaults')
            out[keys+4:keys+4*slots] = first*(slots-1)
            tracks.append((i, channel))
    if tracks:
        return dict(before=digest(data), after=digest(out), tracks=tracks)


def base_corrections(read, base, chunks, store, material_txac, spell_models, tints, particles):
    """Compare old PFP6 emitter words with the matching installed MD21.

    Verify shifted TXAC tables and missing physics independently. Record
    indices and hashes, never replacement model files or client offsets.
    """
    repairs = {}
    models = [(k, v) for k, v in base["files"].items() if k.startswith("model:id:")]
    for key, entry in sorted(models, key=lambda row: row[1]["parts"][0]["chunk"]):
        data = read(entry)
        if key in spell_models:
            tint = tint_correction(data, lambda: chunks(store.read_raw(key.removeprefix('model:')))['MD21'])
            if tint:
                tints[key], data = tint
        if data[-12:-8] != b'PFP6':
            continue
        start, n = cc.read(data, '<II', len(data)-8)
        material = cc.read(data, '<I', 0x84)[0]
        check_particles = key in spell_models and cc.read(data, '<I', 0x1c)[0] > 1
        if not n or not (material or check_particles):
            continue
        parts = chunks(store.read_raw(key.removeprefix("model:")))
        txac = parts.get("TXAC")
        if material and txac:
            materials, modes = cc.texture_combiners(parts["MD21"], txac)
            if any(materials):
                material_txac[key.removeprefix("model:id:")] = materials
            old = tuple(cc.read(data, '<I', start+248*i+152)[0] for i in range(n))
            if old != modes:
                if n != len(modes) or old != (materials+modes)[:n]:
                    raise ValueError("Unexpected base TXAC layout: " + key)
                updated = bytearray(data)
                for i, mode in enumerate(modes):
                    struct.pack_into('<I', updated, start+248*i+152, mode)
                repairs[key] = dict(before=digest(data), after=digest(updated), modes=modes)
                data = updated
        # Apply last so the input hashes of existing repairs stay valid.
        if check_particles:
            correction = particle_correction(data, parts['MD21'])
            if correction:
                particles[key] = correction
    return repairs


def repair_terrain(store, base, read):
    """Keep the original verified pack usable without rebuilding the world."""
    repairs, predominant = {}, {}
    for key, entry in base['files'].items():
        if not key.startswith('world:') or not key.endswith('.wdt'):
            continue
        wdt = dict(terrain.chunks(read(entry)))
        if 'MAID' not in wdt:
            continue
        for i, ids in enumerate(struct.iter_unpack('<8I', wdt['MAID'])):
            tile = f'{key[:-4]}_{i % 64}_{i // 64}.adt'
            if not ids[3] or tile not in base['files']:
                continue
            bodies = [b for t, b in terrain.chunks(read(base['files'][tile])) if t == 'MCNK']
            packed = [dict(terrain.chunks(b[128:])) for b in bodies]
            if not any(c.get('MCLY') for c in packed):
                continue
            # MPTX lives in the geometry ADT. The old pack retained only
            # the low two bits in the MCNK header and lost layers 4 and up.
            if any(len(c.get('MCLY', b'')) > 64 for c in packed):
                source = [c for t, c in terrain.chunks(store.read_raw(f'id:{ids[0]}')) if t == 'MCNK']
                for index, (cell, body, cached) in enumerate(zip(source, bodies, packed, strict=True)):
                    high = dict(terrain.chunks(cell[128:])).get('MPTX')
                    if high == cached.get('MPTX'):
                        continue
                    if ('MPTX' in cached or not high or len(high) != 16 or
                            cell[4:12] != body[4:12] or cell[64:88] != body[64:88]):
                        raise ValueError(f'Unexpected predominant texture data in {tile}')
                    predominant.setdefault(tile, []).append([index, high.hex()])
            cells = [dict(terrain.chunks(b)) for t, b in terrain.chunks(store.read_raw(f'id:{ids[3]}')) if t == 'MCNK']
            for index, (cell, cached) in enumerate(zip(cells, packed, strict=True)):
                rows = list(struct.iter_unpack('<4I', cell.get('MCLY', b'')))
                for j, (_, flags, start, _) in enumerate(rows):
                    if flags & 0x300 != 0x100:
                        continue
                    end = rows[j + 1][2] if j + 1 < len(rows) else len(cell['MCAL'])
                    raw = cell['MCAL'][start:end]
                    if len(raw) != 4096:
                        continue
                    offset = struct.unpack_from('<I', cached['MCLY'], 16*j + 8)[0]
                    if cached['MCAL'].startswith(terrain.rle_literal(raw), offset):
                        continue
                    legacy = bytes(v for b in raw[:2048] for v in ((b & 15)*17, (b >> 4)*17))
                    if not cached['MCAL'].startswith(terrain.rle_literal(legacy), offset):
                        raise ValueError(f'Unexpected cached mask in {tile}')
                    repairs.setdefault(tile, []).append([index, j, base64.b64encode(raw).decode()])
    return repairs, predominant


def ground_effects(store, base, read):
    used = set()
    for key, entry in base["files"].items():
        if not key.startswith("world:") or not key.endswith(".adt"):
            continue
        for tag, cell in terrain.chunks(read(entry)):
            if tag != "MCNK":
                continue
            for kind, body in terrain.chunks(cell[128:]):
                if kind == "MCLY":
                    used.update(v[3] for v in struct.iter_unpack("<4I", body) if v[3] not in (0, 0xffffffff))
    a, textures = db.decode(store.read_raw("id:1308499"))
    b, doodads = db.decode(store.read_raw("id:1308057"))
    if (a, b) != ("d93d5678", "cfd94a21"):
        raise ValueError("Unsupported GroundEffectTexture/Doodad layout")
    effects, files = {}, set()
    for key in sorted(used.intersection(textures)):
        density, _, ids, weights, _ = textures[key]
        slots = []
        for i, weight in zip(ids, weights):
            if not i:
                slots.append(None)
                continue
            model, flags, anim, push, low, high, start, end, _ = doodads[i]
            files.add(model)
            slots.append(dict(file=model, weight=weight & 255, scale=[db.f32(low), db.f32(high)],
                              yaw=[db.f32(start), db.f32(end)]))
        effects[key] = dict(density=density, slots=slots)
    return dict(effects=effects, missing=sorted(used.difference(textures))), files


def missing_models(audits, base):
    ids = set()
    for path in audits:
        report = json.loads(path.read_bytes())
        if report["summary"]["build"] != base["build"]["version"]:
            raise ValueError(f"Audit must match the base pack build: {path}")
        for key, entry in report["files"].items():
            if entry["status"] != "missing":
                continue
            file = int(key)
            if not 0 < file < 0xffffffff or f"model:id:{file}" in base["files"]:
                raise ValueError(f"Expected missing FileDataIDs from check-spells.ts: {path}")
            ids.add(file)
    return sorted(ids)


def parse_args(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    for key in ("install", "library", "wow-definitions", "pack", "output"):
        parser.add_argument("--"+key, type=Path, required=True)
    parser.add_argument("--audit", type=Path, action="append", required=True,
                        help="Base pack check-spells.ts report (repeat for additional reports)")
    return parser.parse_args(argv)


def main():
    args = parse_args()
    base = json.loads((args.pack/"manifest.json").read_bytes())
    assets = runpy.run_path(str(SCRIPTS / "classic-assets.py"))
    build = assets["client_build"](args.install, "wowf")
    if (base["schema"] != 1 or base["status"] != "ready" or base["build"] != build or
            base["revision"] != revision(base)):
        raise ValueError("Install and base pack must match")
    ids = missing_models(args.audit, base)
    if args.output.exists() or args.output.resolve().is_relative_to(args.pack.resolve()):
        raise ValueError("Choose a fresh output directory outside the base pack")

    # This converter writes the actual pixel preset rather than substituting
    # a simpler legacy material. Coordinate validation remains in the adapter.
    cc.MODERN_STATIC_COMBINERS.update({0x8021: 2, 0x8022: 1, 0x8007: 2})
    additions, textures, material_txac = {}, {}, {}
    read = base_reader(args.pack, base)
    catalog = json.loads(read(base["files"]["catalog:spells"]))
    # Procedural beams reference textures directly rather than through M2 TXID.
    texture_ids = {row["textureFileDataIDs"][0] for row in catalog.get("chainEffects", {}).values()
                   if row.get("rendererCompatible")}
    # Legacy chain profiles use the first layer, without joint distortion.
    for chain_id in ("7782", "8227", "9394"):
        layer = catalog.get("chainEffects", {}).get(chain_id, {}).get("textureFileDataIDs")
        if layer and layer[0]:
            texture_ids.add(layer[0])
    texture_ids.add(186183)  # Textures/ShadowBlob.blp, projected unit shadow
    with assets["CascStorage"](args.install, args.library, "wowf", definitions=args.wow_definitions) as store:
        clutter, models = ground_effects(store, base, read)
        masks, predominant = repair_terrain(store, base, read)
        if predominant:
            additions["catalog:terrain-predominant"] = json.dumps(predominant, separators=(",", ":")).encode()
            print(sum(map(len, predominant.values())), "MPTX repairs across", len(predominant), "tiles")
        if masks:
            additions["catalog:terrain-alpha"] = json.dumps(masks, separators=(",", ":")).encode()
            print(sum(map(len, masks.values())), "terrain mask repairs across", len(masks), "tiles")
        additions["catalog:clutter"] = json.dumps(dict(buildKey=build["buildKey"], **clutter),
                                                   allow_nan=False, separators=(",", ":")).encode()
        ids = sorted(set(ids).union(n for n in models if f"model:id:{n}" not in base["files"]))
        # Combat logs can contain only the exposure, not the area spell.
        # Follow the client kits for Rain of Arrows and Lunar Bombardment.
        children = {catalog["effects"][str(part["effect"])]["fileDataID"]
                    for kit in ("252411", "265218") for part in catalog["kits"].get(kit, {}).get("effects", [])}
        ids = sorted(set(ids).union(n for n in children if f"model:id:{n}" not in base["files"]))
        print(len(clutter["effects"]), "ground effects,", len(models), "models,",
              len(clutter["missing"]), "missing effect IDs")
        for file in ids:
            raw = store.read_raw(f"id:{file}")
            info, _ = assets["inspect_asset"](raw)
            parts = assets["chunks"](raw)
            if raw[:4] != b'MD21' or any(assets["ids"](parts.get(tag, b"")) for tag in ("GPID", "RPID")):
                raise ValueError(f"Expected a self-contained modern spell model: {file}")
            profiles = assets["ids"](parts.get("SFID", b""))[:info["views"]]
            if len(profiles) != info["views"]:
                raise ValueError(f"Missing skin profile: {file}")
            skins = [store.read_raw(f"id:{n}") for n in profiles]
            additions[f"model:id:{file}"] = convert(raw, skins, store.read_raw)
            # PFP6 stores emitter selectors. Retain the preceding material
            # selectors alongside the model without changing its layout.
            if parts.get("TXAC"):
                material_txac[str(file)], _ = cc.texture_combiners(parts["MD21"], parts["TXAC"])
            texture_ids.update(assets["ids"](parts.get("TXID", b"")))
        for n in sorted(texture_ids):
            key = f"read:id:{n}"
            data = store.read_raw(f"id:{n}")
            if data[:4] != b"BLP2":
                raise ValueError(f"Expected BLP2 texture: {n}")
            textures[key] = digest(data)
            if key not in base["files"]:
                additions[key] = data
            elif base["files"][key]["sha256"] != textures[key]:
                raise ValueError(f"Base texture differs from installed game: {n}")
        tints, particles = {}, {}
        spell_models = {f"model:id:{e['fileDataID']}" for e in catalog["effects"].values() if e.get('assetFormat') == 'm2'}
        repairs = base_corrections(read, base, assets["chunks"], store, material_txac, spell_models, tints, particles)

    writer = ChunkWriter(args.output, build)
    for key, data in sorted(additions.items()):
        writer.add(key, data)
    writer.finish(status="ready", kind="spell-supplement", parentRevision=base["revision"],
                  textures=textures, materialTxac=material_txac, txacOrder="materials-first", txacRepairs=repairs,
                  tintRepairs=tints, particleRepairs=particles)
    audit(args.output)
    print(build["version"], len(ids), "models,", len(textures), "verified textures,",
          len(additions)-len(ids), "new textures,", len(repairs), "base TXAC repairs,",
          len(particles), "base particle repairs,", writer.total, "bytes")


if __name__ == "__main__":
    main()
