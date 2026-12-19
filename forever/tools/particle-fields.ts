// Offsets in one converted PFM1 particle record (not the 492-byte source
// or the separate PFP6 directory). Names follow classic_compat.particles
// and src/particles.ts. Preserve opaque copies as unknown, not padding.
export const particleFields: [string,number,number][] = [
  ["unknown0",0,4], ["flags",4,8],
  ["origin.x",8,12], ["origin.y",12,16], ["origin.z",16,20],
  ["bone",20,22], ["texture",22,24],
  ["geometryName.length",24,28], ["geometryName.offset",28,32],
  ["recursionName.length",32,36], ["recursionName.offset",36,40],
  ["blend",40,42], ["shape",42,44],
  ["head",44,45], ["palette",45,46], ["priorityPlane",46,48],
  ["rows",48,50], ["columns",50,52],

  // Converted channel headers are 28 bytes. Key arrays live outside this record.
  ["speed",52,80], ["speedVariation",80,108],
  ["latitude",108,136], ["longitude",136,164], ["gravity",164,192],
  ["life",192,220], ["rate",220,248],
  ["length",248,276], ["width",276,304], ["z",304,332],

  // Compatibility defaults and first-cell copies. The authored lifetime
  // curves themselves are in PFP6, not these fixed-size legacy fields.
  ["legacyMidpoint",332,336],
  ["legacyColor0",336,340], ["legacyColor1",340,344], ["legacyColor2",344,348],
  ["legacyScale0",348,352], ["legacyScale1",352,356], ["legacyScale2",356,360],
  ["legacyHeadCells",360,372], ["legacyTailCells",372,380],
  ["tail",380,384], ["twinkle.frequency",384,388], ["twinkle.chance",388,392],
  ["twinkle.minimum",392,396], ["twinkle.maximum",396,400],
  ["unknown400",400,404], ["drag",404,408], ["legacySpin",408,412],
  ["unknown412",412,436], ["unknown436",436,468],
  ["spline.count",468,472], ["spline.offset",472,476],
  ["enabled",476,504],
];

// PFP6 footer points at one extension per particle. It carries the modern
// values actually needed by the renderer, including replacement curves.
export const extensionFields:[string,number,number][] = [
  ["lifeVariation",0,4], ["rateVariation",4,8],
  ["headCell",8,16], ["tailCell",16,24], ["color",24,32], ["alpha",32,40], ["size",40,48],
  ["sizeVariation.x",48,52], ["sizeVariation.y",52,56],
  ["angle",56,60], ["angleVariation",60,64], ["spin",64,68], ["spinVariation",68,72],
  ["independentAxes",72,76], ["flags",76,80],
  ["texture0",80,84], ["texture1",84,88], ["texture2",88,92],
  ["zoom.x",92,96], ["zoom.y",96,100],
  ["scroll0",100,108], ["scroll1",108,116], ["scrollVariation0",116,124], ["scrollVariation1",124,132],
  ["colorMultiplier",132,136], ["alphaMultiplier",136,140], ["cutoff",140,148],
  ["zSource",148,152], ["txac",152,156], ["hasExp2",156,160], ["vectorGravity",160,164],
  ["gravity.x",164,192], ["gravity.y",192,220], ["gravity.z",220,248],
];
