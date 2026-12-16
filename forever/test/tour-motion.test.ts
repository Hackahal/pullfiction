import test from "node:test";
import assert from "node:assert/strict";
import {TourMotion,stops,maximumSpeed} from "../src/tour-motion.ts";

function glide(delta:number,interval:number,held=false){
  const motion=new TourMotion();
  let time=0;
  motion.push(delta,time);
  while(motion.moving&&time<6000){
    if(held)motion.push(delta,time);
    const previous=motion.position;
    time+=interval;
    motion.advance(time,interval);
    assert.ok(motion.position>=previous);
    assert.ok(motion.position-previous<=maximumSpeed*interval/1000+1e-10);
  }
  assert.equal(motion.position,stops[1]);
  return time;
}
test("a gentle nudge coasts to the second scene while heavier and sustained input increase speed within the cap",()=>{
  const gentle=glide(18,10),flick=glide(10000,10),sustained=glide(120,10,true);
  assert.ok(gentle>flick&&flick>sustained);
  assert.ok(Math.abs(gentle-glide(18,1000/144))<50);
  assert.ok(Math.abs(gentle-glide(18,1000/30))<100);
});
test("reversing mid-flight heads to the prior stop even when closer to the next",()=>{
  const m=new TourMotion();
  m.reset(.51);
  m.push(100,0);
  m.advance(20,20);
  assert.ok(m.position>.51);
  m.push(-10,21);
  const from=m.position;
  m.advance(40,20);
  assert.ok(m.position<from);
  for(let t=60;t<4000;t+=20)m.advance(t,20);
  assert.equal(m.position,stops[1]);
});
test("a last input just before a stop cannot carry into another chapter",()=>{
  const m=new TourMotion();
  m.reset(stops[2]-.0001);
  m.push(8000,0);
  m.advance(50,50);
  assert.equal(m.position,stops[2]);
  assert.equal(m.moving,false);
  m.push(40,60);
  assert.equal(m.destination,stops[3]);
});
test("a suspended tab never catches up with one large camera jump",()=>{
  const m=new TourMotion();
  m.go(1);
  m.advance(60_000,60_000);
  assert.ok(m.position<=maximumSpeed*.05);
});
test("each scene can be reached in both directions without overshooting",()=>{
  const m=new TourMotion();
  for(const direction of [1,-1]){
    for(const stop of (direction===1?stops.slice(1):stops.slice(0,-1).reverse())){
      m.push(direction*60,0);
      for(let t=10;t<=5000&&m.moving;t+=10)m.advance(t,10);
      assert.equal(m.position,stop);
    }
    m.push(direction*100,0);
    assert.equal(m.moving,false);
  }
});
