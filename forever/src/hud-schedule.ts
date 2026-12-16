// Sample the replay clock only on presentation frames. Deadlines stay in
// wall time, so fast-forward doesn't multiply layout work. A missed deadline
// consumes the latest sample once, even after a long browser stall.
function lane(hz:number,offset=0){
  const period=1000/hz;
  let next=0;
  return (now:number,reset:boolean)=>{
    if(reset){
      next=now+(offset||period);
      return true;
    }
    // Allow for sub-millisecond browser timestamp rounding.
    if(now+.5<next)return false;
    next+=(1+Math.floor((now+.5-next)/period))*period;
    return true;
  };
}

export function hudSchedule(){
  const motion=lane(60),health=lane(30),map=lane(15,1000/60);
  const log=lane(12.5,40),statistics=lane(5,100),panels=lane(5,150);
  let invalid=true,prior=-Infinity,running=false;
  function sample(now:number,time:number,playing:boolean,projection=false){
    // Reproject paused actors without refreshing every meter and timeline.
    // Seeks, selection changes and explicit UI edits still get a full pulse.
    if(projection&&!playing&&!running&&!invalid&&time===prior){
      return {full:false,motion:false,health:false,map:map(now,false),log:false,statistics:false,panels:false};
    }
    const full=invalid||!playing||!running||time<prior||time-prior>450;
    prior=time;
    running=playing;
    invalid=false;
    return {
      full,motion:motion(now,full),health:health(now,full),map:map(now,full),
      log:log(now,full),statistics:statistics(now,full),panels:panels(now,full)
    };
  }
  return {sample,invalidate(){invalid=true;}};
}
export type HudPulse=ReturnType<ReturnType<typeof hudSchedule>["sample"]>;
