import {Vector3,type PerspectiveCamera} from "three";

export type CameraMode="orbit"|"fly"|"fit"|"center"|"boss"|"target";
export const modes:Record<CameraMode,string>={orbit:"Orbit",fly:"Fly",fit:"Fit raid",center:"Raid center",boss:"Follow boss",target:"Follow target"};

// Benilla player/camera.rs fly_free and setup.rs world FlyCam, in Z-up axes.
const limit=89*Math.PI/180;
export function turn(direction:Vector3,dx:number,dy:number){
  const yaw=Math.atan2(direction.y,direction.x)-dx*.003;
  const pitch=Math.max(-limit,Math.min(limit,Math.asin(Math.max(-1,Math.min(1,direction.z)))-dy*.003));
  return direction.set(Math.cos(yaw)*Math.cos(pitch),Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch));
}
export function flightStep(direction:Vector3,keys:ReadonlySet<string>,seconds:number,out=new Vector3()){
  const down=(key:string)=>Number(keys.has(key));
  const forward=down("KeyW")-down("KeyS"),side=down("KeyD")-down("KeyA");
  out.set(direction.y,-direction.x,0).normalize().multiplyScalar(side).addScaledVector(direction,forward);
  out.z+=down("Space")-down("KeyC");
  const boost=keys.has("ControlLeft")||keys.has("ShiftLeft");
  return out.normalize().multiplyScalar(seconds*(boost?500:100));
}

// Free flight has no fixed pivot. Weight subjects near the middle of
// the view, smoothly reverting to just the space around the lens when
// looking away. This never changes the camera's position or rotation.
export function flightFocus(){
  const view=new Vector3(),result={distance:5,floor:0};
  return (camera:PerspectiveCamera,points:readonly {x:number;y:number;z:number}[])=>{
    let depth=0,ground=0,total=0;
    for(const point of points){
      view.set(point.x,point.y,point.z+2).applyMatrix4(camera.matrixWorldInverse);
      if(view.z>=-camera.near)continue;
      const offset=(view.x**2+view.y**2)*(camera.projectionMatrix.elements[5]/view.z)**2;
      if(offset>=1)continue;
      const weight=(1-offset)**4;
      depth-=view.z*weight;
      ground+=point.z*weight;
      total+=weight;
    }
    const mix=Math.min(1,total);
    result.distance=5*(1-mix)+depth/Math.max(1,total);
    result.floor=(camera.position.z-5)*(1-mix)+ground/Math.max(1,total);
    return result;
  };
}

// Perspective fit, accounting for the difference in depth between the
// front and back ranks. Check feet and head against both frustum axes.
export function raidFraming(){
  const right=new Vector3(),up=new Vector3(),v=new Vector3();
  let last=-Infinity,radius=0;
  return (points:readonly {x:number;y:number;z:number}[],aim:Vector3,boom:Vector3,fov:number,aspect:number,t:number)=>{
    right.set(-boom.y,boom.x,0).normalize();
    if(!right.lengthSq())right.set(0,1,0);
    up.crossVectors(boom,right).normalize();
    const halfY=Math.tan(fov*Math.PI/360)*.72,halfX=halfY*aspect;
    let desired=14;
    for(const p of points){
      v.set(p.x-aim.x,p.y-aim.y,p.z-aim.z);
      for(let i=0;i<2;i++,v.z+=3){
        desired=Math.max(desired,v.dot(boom)+Math.max((Math.abs(v.dot(right))+1)/halfX,(Math.abs(v.dot(up))+1)/halfY));
      }
    }
    // Back off immediately to retain the whole raid. Ease in when it stacks.
    const dt=t-last;last=t;
    radius=dt<0||dt>350||!Number.isFinite(dt)?desired:desired+Math.max(0,radius-desired)*Math.exp(-dt/950);
    return radius;
  };
}
