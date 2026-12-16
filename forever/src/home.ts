import {TourMotion,stops,nextStop,end} from "./tour-motion.ts";
import {liveFlight} from "./home-flight.ts";
import {icon,landscape,seals} from "./library-art.ts";
import {highlights,showcaseRun} from "./guide-examples.ts";

type Raid={id:number;name:string;bosses:number[]};
type HomeOptions={raids:Raid[];signal:AbortSignal;portrait:(id:number)=>string;
  link:(id:number,step?:number)=>string;edited:(id:number)=>boolean;target:string};

const notes=[
  ["Encounter visuals","Onyxia’s floor comes alive",251084,"After Bellowing Roar, lava now bursts through the fissures in the lair. Recorded hits anchor the timing. Where nobody was hit, the replay estimates how the wave spread.",7],
  ["Raid planning","A marker that moves with its target",3337,"Attach a range check to the players carrying Wrath. It follows them across the arena and changes color as they make room. The same plan can follow a different pull.",3],
  ["Replay tools","See the search through the raid’s eyes",3338,"Mist hides the Horror until a raider gets close enough. The replay shares that discovery across the group so you can follow the search from above.",0]
] as const;

// ONSLAUGHT, Bandalar, player 1. Only the cumulative samples used by the strip.
const damage=[[4877,1497],[5271,1592],[5648,1621],[6251,1982],[7344,2214],[8644,2243],[8743,2497],[9232,3740],[9269,4109],[9745,4760],[10087,4858],[10733,5750],[10734,5815],[10766,6536],[11400,6793],[11661,6893],[11823,7622],[12749,7711],[13269,7810],[13729,7953],[13889,9003],[14086,9097],[14643,9224],[15414,9302],[16251,9867],[16736,9932],[17007,10032],[17665,10159],[18654,10590],[18717,10845],[18735,11476],[18809,11857],[19739,12000],[20667,12075],[20753,13052],[20787,13772]];
function dps(t:number){
  const total=(ms:number)=>damage.findLast(([at])=>at<=ms)![1];
  return Math.round((total(t)-total(t-5000))/5);
}
function graph(url:string,target:string){
  const y=(ms:number)=>92-dps(ms)/17;
  const line=Array.from({length:221},(_,i)=>`${i*2},${y(10000+i*50)}`).join(" ");
  return `<a class="filmGraph" href="${url}&ms=15950" ${target} inert aria-label="Open damage at 15.95 seconds">
    <span>Damage per second</span><small>0:15.95 ↗</small>
    <svg viewBox="0 0 440 96" preserveAspectRatio="none">
      <path d="M0 24H440M0 56H440M0 92H440" stroke="#ffffff30"/>
      <polygon fill="#82e6d11c" points="0,92 ${line} 440,92"/>
      <polyline stroke="#86ecdc" stroke-width="2" fill="none" points="${line}" pathLength="1"/>
      <g><path d="M238 0V96" stroke="#fbdfaf"/><circle cx="238" cy="${y(15950)}" r="5" fill="#fbdfaf"/></g>
    </svg>
  </a>`;
}

export function landing(main:HTMLElement,{raids,portrait,signal,link,edited,target}:HomeOptions){
  const replay="/?fight=4&run="+showcaseRun(3337)+"&reviewFight=4&workspace=review";
  const guides=(raid:Raid)=>raid.bosses.filter(id=>highlights.has(id));
  const preview=raids.filter(r=>guides(r).length);
  const action=(url:string,text:string)=>`<a class="filmLink" href="${url}" ${url.startsWith("/")?target:""}>${text} ${icon("right")}</a>`;
  const chapters=[
    ["Replay","World of Warcraft Forever","Your raid,<br><em>in 3D.</em>",
      "Turn a Warcraft Logs report into a fight you can fly through. See what happened on your last pull and plan the next one.",
      action("#logs","Replay your raid")],
    ["Camera","Bandalar · Free camera","Every<br><em>perspective.</em>",
      "Fly over the raid or follow one player through the pull. Rewind and watch the same moment from the tank’s side.",
      action(replay+"&ms=14400","Take the camera")],
    ["Review","Bandalar · Combat analysis","See beyond<br><em>the numbers.</em>",
      "Pick a point on the damage graph. See where you stood, what you cast and what made you move.",
      action(replay+"&subject=1&ms=15950&graph=damage","Explore the replay")],
    ["Onyxia","Onyxia · Showcase","Know the fight<br><em>before you pull.</em>",
      "Watch a real kill one mechanic at a time. Pause as Onyxia takes flight and look across the lair from any angle.",
      action(link(251084),"Play the Onyxia showcase")],
    ["Deep Breath","Onyxia · Deep Breath","See where<br><em>to move.</em>",
      "As Onyxia lines up her breath, move to either side of her flight path. Replay the pass to see how the raid clears the lane.",
      action(link(251084,5),"Replay Deep Breath")],
    ["Wild King","The Wild King · Planning","Make your<br><em>own strategy.</em>",
      "Sketch positions right on the arena. Give the tank room and show melee where to gather behind the boss.",
      action("/?fight=63&run="+showcaseRun(3349)+"&reviewFight=63&workspace=plan&guide=3349&opening=edit&ms=141750","Try the planner")],
    ["Wild Spirit","The Wild King · Wild Spirit","A plan that<br><em>follows the fight.</em>",
      "Kite the spirit through the boss so melee can hit both. Tie the route to Fixate and it appears when the spell lands, even on another pull.",
      action(link(3349,4),"Replay Wild Spirit")]
  ];
  const chapterNames=[...chapters.map(([name])=>name),"Showcases"];
  main.innerHTML=`<div class="launch">
    ${stops.map(p=>`<div aria-hidden="true" class="reelStop" style="--at:${p/end}"></div>`).join("")}
    <section class="reel" aria-label="Explore Pull Fiction">
      <div class="cinema">
        <div class="flight" aria-hidden="true">
          <img src="/tour/flight/0.webp" fetchpriority="high" alt="">
          <svg class="planInk" viewBox="0 0 800 450"></svg>
        </div>
        <div class="filmShade"></div>
        <div class="filmLayout">
          ${chapters.map(([,label,title,description,cta],i)=>`<article class="scenePitch" ${i?"inert":""}>
            <div class="eyebrow"><i></i>${label}</div>
            <h${i?2:1}>${title}</h${i?2:1}>
            <p>${description}</p>${cta}
          </article>`).join("")}
          ${graph(replay+"&subject=1&graph=damage",target)}
          <article id="demoGuides" inert>
            <div class="launchHeading"><h2>Showcases</h2></div>
            <div class="atlas demoAtlas">${preview.map(raid=>`<button type="button" class="zone${raid.id}" aria-expanded="false" aria-controls="bossDemos" data-raid="${raid.id}">${landscape(raid.id)}
              <small>${guides(raid).length} ${guides(raid).length===1?"showcase":"showcases"}</small><span>${raid.name}</span>${icon("down")}
            </button>`).join("")}</div>
            <div id="bossDemos" hidden></div>
          </article>
          <div class="flightNav">
            <button type="button" class="explore">${icon("down")} <span>Scroll to explore</span></button>
            <span class="orbitHint">Drag to orbit</span>
            <div class="reelChapters" role="group" aria-label="Explore features">
              ${chapterNames.map((name,i)=>`<button type="button" aria-label="0${i+1} ${name}"><i></i><span>0${i+1}</span><b>${name}</b></button>`).join("")}
            </div>
          </div>
        </div>
      </div>
    </section>
    <div class="launchWidth">
      <section class="dispatches"><div class="launchHeading"><h2>What’s new</h2></div>
        ${notes.map(([tag,title,id,copy,step])=>`<details><summary>${portrait(id)}<small>${tag}</small><b>${title}</b>${icon("plus")}</summary><div><p>${copy}</p>
          <a href="${link(id,step)}" ${target}>Open ${seals[id][1]} guide ${icon("right")}</a></div></details>`).join("")}
      </section>
    </div>
  </div>`;
  const el=<T extends HTMLElement=HTMLElement>(s:string)=>main.querySelector<T>(s)!;
  const reduced=matchMedia("(prefers-reduced-motion: reduce)");
  const demo=el("#demoGuides"),list=el("#bossDemos");
  const buttons=main.querySelectorAll<HTMLButtonElement>(".demoAtlas button");
  const reveal=(raid:Raid)=>{
    buttons.forEach(b=>b.setAttribute("aria-expanded",String(raid.id===Number(b.dataset.raid))));
    list.hidden=false;
    list.scrollTop=0;
    const bosses=guides(raid);
    list.innerHTML=`<div class="demoNote">${raid.name} <span>Play any showcase without signing in</span></div>
      <div class="bossList">${bosses.map(id=>`<a href="${link(id)}" ${target}>${portrait(id)}<span><b>${seals[id][0]}</b><small>${edited(id)?"Your guide":highlights.get(id)![1]}</small></span>${icon("play")}</a>`).join("")}</div>`;
  };
  const chart=el<HTMLAnchorElement>(".filmGraph");
  const plot=chart.querySelector("svg")!,cursor=plot.querySelector("g")!;
  function selectTime(x=238){
    const t=10000+x*25;
    const label="0:"+(t/1000).toFixed(2);
    chart.href=replay+"&subject=1&graph=damage&ms="+t;
    chart.querySelector("small")!.textContent=label+" ↗";
    chart.setAttribute("aria-label","Open damage at "+label);
    cursor.setAttribute("transform","translate("+(x-238)+",0)");
    cursor.querySelector("circle")!.setAttribute("cy",String(92-dps(t)/17));
  }
  const point=(e:PointerEvent)=>{
    const box=plot.getBoundingClientRect();
    selectTime(Math.round(Math.min(1,Math.max(0,(e.clientX-box.left)/box.width))*440));
  };
  plot.onpointermove=plot.onpointerdown=point;
  chart.onpointerleave=()=>selectTime();
  const motion=new TourMotion();
  reveal(preview[0]);
  buttons.forEach((b,i)=>b.onclick=()=>{
    if(b.getAttribute("aria-expanded")!=="true")reveal(preview[i]);
  });
  const reel=el(".reel"),stage=el(".cinema"),explore=el(".explore");
  const pitches=main.querySelectorAll<HTMLElement>(".scenePitch,#demoGuides");
  const tabs=main.querySelectorAll<HTMLButtonElement>(".reelChapters button");
  const frame=liveFlight(stage,signal,queue);
  const boundaries=[0,.175,.44,.715,1,1.28,1.57,1.865,end];
  const unit=(x:number)=>Math.max(0,Math.min(x,1));
  const ease=(a:number,b:number,x:number)=>{
    const u=unit((x-a)/(b-a));
    return u*u*(3-2*u);
  };
  let raf=0,last=0,active=-1,start=0,span=1,applied=-1,nativeUntil=0,nativeDirection=0;
  function measure(){
    // On resize the browser may already have clamped scrollY to the new
    // page height. Compare the last painted position with the old bounds.
    const pinned=applied!==-1&&applied<=start+span*end+1;
    const top=reel.getBoundingClientRect().top+scrollY;
    el(".launch").style.setProperty("--bar",top+"px");
    start=top-parseFloat(getComputedStyle(stage).top);
    span=Math.max(1,reel.offsetHeight-stage.offsetHeight)/end;
    if(pinned)apply();
    queue();
  }
  function queue(){
    if(!raf&&!signal.aborted)raf=requestAnimationFrame(paint);
  }
  function apply(){
    const y=Math.round(start+motion.position*span);
    if(Math.abs(scrollY-y)>.5)window.scrollTo({top:y,behavior:"instant"});
    applied=scrollY;
  }
  // Focusing a link inside a sticky scene can scroll the outer document
  // as well as the list. Don't interpret that as a request to rewind.
  function keepShowcases(){
    if(demo.inert||scrollY>=start+span*end-1)return;
    nativeDirection=0;
    motion.reset(end);
    apply();
    queue();
  }
  demo.addEventListener("focusin",keepShowcases,{signal});
  demo.addEventListener("click",keepShowcases,{signal});
  function paint(now:number){
    raf=0;
    const dt=now-last;
    last=now;
    // Scrollbar dragging, restored scroll positions and links below the
    // scene stay native. Only resume a glide after direct scrolling ends.
    if(applied!==scrollY){
      const offset=scrollY-start;
      const anchor=stops.find(p=>Math.abs(p*span-offset)<=1);
      const inside=offset>0&&offset<span*end;
      const follow=applied>=0&&!reduced.matches&&inside&&anchor===undefined;
      nativeDirection=follow?Math.sign(scrollY-applied):0;
      nativeUntil=now+150;
      motion.reset(anchor??unit(offset/(span*end))*end);
      applied=scrollY;
    }
    if(nativeDirection&&now>=nativeUntil){
      motion.go(nextStop(motion.position,nativeDirection));
      nativeDirection=0;
    }
    if(motion.moving){
      if(reduced.matches)motion.reset(motion.destination);
      else motion.advance(now,dt);
      apply();
    }
    if(nativeDirection||motion.moving)queue();
    const progress=motion.position;
    const i=boundaries.findLastIndex(x=>progress>=x);
    const index=Math.min(i,chapterNames.length-1);
    const p=reduced.matches?stops[index]:progress;
    const boss=index<3?3337:index<5?251084:3349;
    const wanted=boss===3337?(85*ease(0,.32,p)+86*ease(.32,.574,p)+48*ease(.574,.715,p))/264:
      boss===251084?ease(.715,1.24,p):ease(1.28,end,p);
    // Start the next map as visitors enter the preceding chapter. A
    // visitor who stays on the opening slide downloads only Bandalar.
    const nearby:[number,number]|undefined=
      boss===3337&&p>.175?[251084,0]:
      boss===251084&&p>.86?[3349,0]:
      boss===251084&&p<.84?[3337,.83]:
      boss===3349&&p<1.57?[251084,1]:undefined;
    const actual=scrollY>=start+reel.offsetHeight?0:frame(boss,wanted,reduced.matches,now,nearby);
    // Do not announce a new boss or switch its links until the frame is ready.
    if(actual<0&&active>=0&&index<chapters.length)return;
    if(index!==active){
      active=index;
      pitches.forEach((node,j)=>node.inert=j!==active);
      tabs.forEach((node,j)=>node.setAttribute("aria-current",String(j===active)));
      explore.querySelector("span")!.textContent=active===chapters.length?"What’s new":active===chapters.length-1?"Showcases":"Scroll to explore";
      stage.dataset.beat=String(index);
      chart.inert=index!==2;
      explore.setAttribute("aria-label",active===chapters.length?"What’s new":"Next chapter · "+chapterNames[active+1]);
    }
    const focus=boss===3337?76-49*ease(0,.32,actual)+40*ease(.51,1,actual):66;
    stage.style.setProperty("--subject",focus+"%");
    stage.style.setProperty("--mobileFocus",focus+"%");
    stage.style.setProperty("--right",String(ease(.125,.24,p)-ease(.63,.75,p)));
    stage.style.setProperty("--chart",String(ease(.43,.555,p)));
    const ink=boss===251084?ease(.61,.86,actual):boss===3349?
      (ease(0,.08,actual)-ease(.18,.32,actual)+ease(.49,.62,actual)-ease(.71,.95,actual)):0;
    stage.style.setProperty("--ink",String(ink));
    tabs.forEach((node,j)=>node.style.setProperty("--played",String(unit((p-boundaries[j])/(boundaries[j+1]-boundaries[j])))));
  }
  const jump=(i:number)=>{
    nativeDirection=0;
    if(reduced.matches||motion.position===stops[i]){
      motion.reset(stops[i]);
      apply();
    }else motion.go(stops[i]);
    queue();
  };
  function drive(delta:number){
    if(reduced.matches||scrollY<start-1||scrollY>start+span*end+1)return false;
    if((delta>0&&motion.position===end)||(delta<0&&motion.position===0))return false;
    nativeDirection=0;
    motion.push(delta,performance.now());
    queue();
    return true;
  }
  function browsing(target:EventTarget|null,dy:number){
    if(!(target instanceof Element)||!demo.contains(target))return false;
    return [list,demo].some(node=>node.scrollHeight>node.clientHeight&&
      (dy<0?node.scrollTop>0:node.scrollTop+node.clientHeight<node.scrollHeight-1));
  }
  reel.addEventListener("wheel",event=>{
    if(event.ctrlKey||event.metaKey||event.shiftKey||event.defaultPrevented||!event.cancelable||
       Math.abs(event.deltaY)<=Math.abs(event.deltaX))return;
    if(browsing(event.target,event.deltaY))return;
    if(drive(event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?innerHeight:1)))event.preventDefault();
  },{passive:false,signal});

  let touch:Touch|undefined;
  reel.addEventListener("touchstart",e=>{touch=e.touches.length===1?e.touches[0]:undefined;},{passive:true,signal});
  reel.addEventListener("touchmove",e=>{
    if(!touch||e.touches.length!==1||!e.cancelable)return;
    const prev=touch;
    touch=e.touches[0];
    const dy=prev.clientY-touch.clientY;
    if(browsing(e.target,dy))return;
    if(Math.abs(dy)>Math.abs(prev.clientX-touch.clientX)&&drive(dy))e.preventDefault();
  },{passive:false,signal});
  window.addEventListener("keydown",event=>{
    if(event.defaultPrevented||event.ctrlKey||event.altKey||event.metaKey||
       (event.target as Element).closest("dialog,input,textarea,select,button,[contenteditable]"))return;
    const dir=event.key==="PageDown"||event.key==="ArrowDown"?1:
      event.key==="PageUp"||event.key==="ArrowUp"?-1:event.key===" "?(event.shiftKey?-1:1):0;
    if(dir&&!browsing(event.target,dir)&&drive(dir*110))event.preventDefault();
  },{signal});
  tabs.forEach((button,i)=>button.onclick=()=>jump(i));
  explore.onclick=()=>{
    if(active<chapters.length)return jump(active+1);
    el(".dispatches").scrollIntoView({behavior:reduced.matches?"instant":"smooth"});
  };
  const observer=new IntersectionObserver(entries=>{
    for(const entry of entries)if(entry.isIntersecting){
      entry.target.classList.add("entered");observer.unobserve(entry.target);
    }
  });
  observer.observe(el(".dispatches"));
  window.addEventListener("scroll",queue,{passive:true,signal});
  window.addEventListener("resize",measure,{signal});
  reduced.addEventListener("change",queue,{signal});
  signal.addEventListener("abort",()=>{observer.disconnect();cancelAnimationFrame(raf);},{once:true});
  measure();
}
