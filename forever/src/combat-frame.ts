import type {Group,InterleavedBufferAttribute,Matrix4,Mesh,InstancedBufferGeometry,ShaderMaterial,Vector4} from "three";

// A packet is consumed in the same unit / socket / missile order in which
// actors() produced it. No Three objects or per-emitter messages cross the
// worker boundary. Keep joints at CPU precision for sockets and picking.
export class CombatFrame {
  private doubles:Float64Array;
  private floats:Float32Array;
  private cursor=0;
  // A lane owns the same actor (including its attached emitters) for the
  // whole pull. Free-standing effects have their own stable seed. Consume
  // each lane in scene order so rendering never depends on completion order.
  peers?:CombatFrame[];
  lane=0;
  lanes=1;
  select(id:number,instance=0){
    const index=((Math.imul(id,31)+instance)>>>0)%this.lanes;
    if(this.writing)return index===this.lane?this:undefined;
    const packet=this.peers?.[index]??this;
    packet.verify=this.verify;
    return packet;
  }
  verify=false;
  rotated=false;
  // The host pose and the effect socket determine particle space. If the
  // view turned, a billboard may have moved this socket, but a billboard
  // elsewhere on the same actor need not invalidate its attached effects.
  placement(matrix:Matrix4){
    const at=this.cursor;
    this.cursor+=16;
    if(this.writing){
      this.reserve(this.cursor);
      this.doubles.set(matrix.elements,at);
    }else if(this.rotated){
      for(let i=0;i<16;i++)if(matrix.elements[i]!==this.doubles[at+i])return false;
    }
    return true;
  }
  readonly writing:boolean;
  constructor(writing:boolean,buffer=new ArrayBuffer(512*1024)){
    this.writing=writing;
    this.doubles=new Float64Array(buffer);
    this.floats=new Float32Array(buffer);
  }
  get buffer(){return this.floats.buffer as ArrayBuffer;}
  private reserve(end:number){
    if(end<=this.doubles.length)return;
    const grown=new Float64Array(Math.max(this.doubles.length*2,end));
    grown.set(this.doubles);
    this.doubles=grown;
    this.floats=new Float32Array(grown.buffer);
  }
  private check(ok:boolean){
    if(!ok)throw Error("Combat frame out of sync at word "+this.cursor);
  }
  end(){
    if(this.peers) for(let i=1;i<this.peers.length;i++)this.peers[i].end();
    if(this.writing){
      this.reserve(this.cursor+1);
      this.doubles[this.cursor]=NaN;
    }else this.check(Number.isNaN(this.doubles[this.cursor]));
  }
  pose(id:number,instance:number,display:number,clip:number,matrices?:Matrix4[]){
    let at=this.cursor;
    if(this.writing){
      this.reserve(at+5+(matrices?.length??0)*16);
      const data=this.doubles;
      data[at++]=id;data[at++]=instance;data[at++]=display;data[at++]=clip;
      data[at++]=matrices?.length??-1;
      if(matrices)for(const m of matrices){data.set(m.elements,at);at+=16;}
    }else{
      const data=this.doubles;
      this.check(data[at++]===id&&data[at++]===instance&&data[at++]===display&&data[at++]===clip);
      const count=data[at++];
      if(count<0){this.cursor=at;return false;}
      this.check(count===matrices?.length&&at+16*count<=data.length);
      for(const m of matrices!){
        if(this.verify&&!this.rotated)for(let k=0;k<16;k++)if(Math.abs(m.elements[k]-data[at+k])>1e-8)
          throw Error("Pose differs "+id+" "+display+" "+clip+" "+k+" "+m.elements[k]+" "+data[at+k]);
        m.fromArray(data,at);at+=16;
      }
    }
    this.cursor=at;
    return !!matrices;
  }
  // Geometry uses exactly the instance / strip prefixes sent to WebGL.
  stream(id:number,group:Group,ribbon=false){
    let at=this.cursor;
    if(this.writing){
      this.reserve(at+2);
      this.doubles[at++]=id;
      this.doubles[at++]=group.visible?group.children.length:0;
      if(!group.visible){this.cursor=at;return false;}
    }else{
      this.check(this.doubles[at++]===id);
      const count=this.doubles[at++];
      group.visible=!!count;
      if(!count){this.cursor=at;return false;}
      this.check(count===group.children.length);
    }
    for(const child of group.children){
      const geo=(child as Mesh).geometry as InstancedBufferGeometry;
      const buffer=(geo.attributes.position as InterleavedBufferAttribute);
      const target=(ribbon?buffer:geo.attributes.center as InterleavedBufferAttribute).data;
      const tint=ribbon?((child as Mesh).material as ShaderMaterial).uniforms.tint.value as Vector4:undefined;
      if(this.writing){
        const n=child.visible?(ribbon?(geo.drawRange.count/6+1)*2:geo.instanceCount):0;
        const length=n*target.stride;
        this.reserve(at+1+(n&&tint?4:0)+Math.ceil(length/2));
        this.doubles[at++]=n;
        if(n&&tint){tint.toArray(this.doubles,at);at+=4;}
        if(n)this.floats.set(target.array.subarray(0,length),at*2);
        at+=Math.ceil(length/2);
      }else{
        const n=this.doubles[at++];
        this.check(n>=0&&n<=target.count);
        child.visible=!!n;
        if(ribbon)geo.setDrawRange(0,n?(n/2-1)*6:0);
        else geo.instanceCount=n;
        if(!n)continue;
        if(tint){
          if(this.verify&&!this.rotated)for(let k=0;k<4;k++)
            this.check(Math.abs(tint.getComponent(k)-this.doubles[at+k])<=1e-8);
          tint.fromArray(this.doubles,at);at+=4;
        }
        const length=n*target.stride;
        if(this.verify&&!this.rotated)for(let k=0;k<length;k++)if(Math.abs(target.array[k]-this.floats[at*2+k])>1e-5)
          throw Error("Stream differs "+id+" "+ribbon+" "+k+" "+target.array[k]+" "+this.floats[at*2+k]);
        target.array.set(this.floats.subarray(at*2,at*2+length));
        target.clearUpdateRanges();
        target.addUpdateRange(0,length);
        target.needsUpdate=true;
        at+=Math.ceil(length/2);
      }
    }
    this.cursor=at;
    return true;
  }
}
