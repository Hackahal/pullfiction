// A single triangle with an animated root. Keys move it one yard in a second.
export function worldModel(uv=false) {
  const b=Buffer.alloc(1280);
  b.write("MD20"); b.writeUInt32LE(256,4); b.write("PFM1",0x144); b.writeUInt32LE(1,0x148);
  let p=0x14c;
  function array(field:number,n:number,stride:number) {
    b.writeUInt32LE(n,field); b.writeUInt32LE(p,field+4);
    p+=n*stride;
    return p-n*stride;
  }
  b.writeFloatLE(1,0xcc);
  b.writeUInt32LE(1000,array(0x1c,1,68)+8);
  const joint=array(0x34,1,108);
  b.writeInt16LE(-1,joint+8); b.writeInt16LE(1,joint+12); b.writeInt16LE(-1,joint+14);
  b.writeUInt32LE(1,array(joint+16,1,8)+4);
  b.writeUInt32LE(1000,array(joint+24,2,4)+4);
  b.writeFloatLE(1,array(joint+32,2,12)+12);
  const v=array(0x44,3,48);
  for (let i=0;i<3;i++) b[v+48*i+12]=255;
  b.writeFloatLE(1,v+48); b.writeFloatLE(1,v+96+4);
  const view=array(0x4c,1,44);
  for (const field of [view,view+8]) b.set([0,0,1,0,2,0],array(field,3,2));
  b.writeUInt16LE(3,array(view+24,1,32)+10);
  const batch=array(view+32,1,24);
  b.writeInt16LE(-1,batch+8); b.writeUInt16LE(1,batch+14); b.writeUInt16LE(65535,batch+20);
  array(0x84,1,4); array(0x94,1,2); array(0x9c,1,2);
  const tex=array(0x5c,1,16), path="__classic/3.blp\0";
  b.write(path,array(tex+8,path.length,1));
  if (uv) {
    b.writeUInt16LE(4,b.readUInt32LE(0x88)+2); // SrcAlpha + One
    b.writeUInt32LE(2000,array(0x14,1,4));
    const offset=array(0x74,1,84);
    b.writeInt16LE(1,offset);
    b.writeUInt32LE(1,array(offset+4,1,8)+4);
    b.writeUInt32LE(2000,array(offset+12,2,4)+4);
    b.writeFloatLE(1,array(offset+20,2,12)+12);
    array(0xac,1,2);
  }
  return b;
}
