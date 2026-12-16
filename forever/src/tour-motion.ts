// Chapter spacing and speeds share a scale independent of the reel length.
// Input changes the speed, never the number of chapters queued.
export const stops=[0,.305,.574,.86,1.14,1.42,1.72,2.01] as const;
export const end=stops[stops.length-1];
export const maximumSpeed=.16;
const coast=.103;

export function nextStop(position:number,direction:number){
  return direction>0?stops.find(p=>p>position)??end:stops.findLast(p=>p<position)??0;
}

export class TourMotion {
  position=0;
  destination=0;
  private speed=0;
  private boost=0;
  private lastInput=-Infinity;
  private direction=0;

  get moving(){return this.position!==this.destination;}

  reset(p:number){
    this.position=this.destination=p;
    this.speed=this.boost=this.direction=0;
    this.lastInput=-Infinity;
  }

  go(p:number){
    this.destination=p;
    this.direction=0;
    this.boost=1;
    this.lastInput=-Infinity;
  }

  push(pixels:number,now:number){
    const sign=Math.sign(pixels);
    if(!sign)return;
    if(!this.moving&&now-this.lastInput>140)this.reset(this.position);
    if(sign!==this.direction)this.boost=0;
    this.boost=Math.min(1,this.boost+Math.abs(pixels)/420);
    this.lastInput=now;
    this.direction=sign;
    this.destination=nextStop(this.position,sign);
  }

  advance(now:number,elapsedMs:number){
    if(!this.moving)return;
    // A held gesture can travel through a stop. A single large wheel
    // event cannot leave any residual travel beyond the next stop.
    const dt=Math.max(0,Math.min(elapsedMs,50))/1000;
    const distance=this.destination-this.position;
    const sign=Math.sign(distance);
    const held=this.direction===sign&&now-this.lastInput<110;
    if(this.direction&&now-this.lastInput>220)this.boost*=Math.exp(-dt/.7);
    const cruise=coast+(maximumSpeed-coast)*this.boost;
    const braking=held?1:Math.sqrt(Math.abs(distance)/.04);
    const desired=sign*Math.min(cruise,braking*cruise);
    if(this.speed*sign<0)this.speed=0;
    this.speed+=(desired-this.speed)*(1-Math.exp(-dt/(held ? .14 : .11)));
    const step=this.speed*dt;
    if(Math.abs(step)<Math.abs(distance)){
      this.position+=step;
      return;
    }
    this.position=this.destination;
    // Keep velocity for the next event of an ongoing gesture, but wait
    // for that event before continuing beyond this presentation.
    if(!held)this.reset(this.position);
  }
}
