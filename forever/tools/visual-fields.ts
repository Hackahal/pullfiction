// Byte ranges inside each converted PFM1 record, not its MD21 source.
// classic_compat.Adapter.pack_track writes a 28-byte descriptor. Group
// related channels by function, as for the skeletal animation tracks.
export const visualFields:Record<string,[string,number,number][]> = {
  playableLookup:[["resolvedId",0,2],["directionFlags",2,4]],
  colors:[["rgb",0,28],["alpha",28,56]],
  textures:[["type",0,4],["flags",4,8],["pathLength",8,12],["pathOffset",12,16]],
  alpha:[
    ["interpolation",0,2],["globalSequence",2,4],
    ["rangeCount",4,8],["rangeOffset",8,12],["timeCount",12,16],["timeOffset",16,20],
    ["valueCount",20,24],["valueOffset",24,28],
  ],
  uvAnimations:[["translation",0,28],["rotation",28,56],["scale",56,84]],
  materials:[["flags",0,2],["blendMode",2,4]],
  collisionVertices:[["x",0,4],["y",4,8],["z",8,12]],
  collisionNormals:[["x",0,4],["y",4,8],["z",8,12]],
  // See benilla-formats/src/models/records.rs and benilla-m2::parse_cameras.
  lights:[
    ["type",0,2],["bone",2,4],["position",4,16],
    ["ambientColor",16,44],["ambientIntensity",44,72],
    ["diffuseColor",72,100],["diffuseIntensity",100,128],
    ["attenuationStart",128,156],["attenuationEnd",156,184],["visibility",184,212],
  ],
  cameras:[
    ["type",0,4],["fieldOfView",4,8],["farClip",8,12],["nearClip",12,16],
    ["positionTrack",16,44],["positionBase",44,56],
    ["targetTrack",56,84],["targetBase",84,96],["roll",96,124],
  ],
  // benilla-formats/src/ribbons.rs and readRibbons identify bone at +4
  // and position at +8. The remaining prefix bytes are not interpreted.
  ribbons:[
    ["unknown0",0,4],["bone",4,6],["unknown6",6,8],["position",8,20],
    ["textureCount",20,24],["textureOffset",24,28],["materialCount",28,32],["materialOffset",32,36],
    ["color",36,64],["alpha",64,92],["heightAbove",92,120],["heightBelow",120,148],
    ["edgesPerSecond",148,152],["edgeLifetime",152,156],["gravity",156,160],
    ["textureRows",160,162],["textureColumns",162,164],["textureSlot",164,192],["visibility",192,220],
  ],
};
