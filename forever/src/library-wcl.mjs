// Keep the editor importer as the single source of truth for event paging,
// encounter boundaries, appearance lookups and Forever zone corrections.
import {reportData} from "./library-report-data.ts";
import {BrowserLogs,browserQuery} from "./wcl/wcl-browser.ts";
import {WclSession,WclSignInRequired} from "./wcl/wcl-auth.ts";
import {registeredCallback} from "./wcl/production-callback.ts";
import {raidForZone,resolveFightZone,reportRaids} from "./wcl/raids.mjs";
import {fullRunFight} from "./wcl/wcl-report.mjs";
import {characterClass} from "./wcl/identity-model.ts";
import {readRankings} from "./wcl/wcl-discovery.ts";
import {bossPages} from "./library-progress.ts";
import {boardPreview} from "./library-boards.ts";

const login=typeof STATIC_FOREVER!=="undefined"&&STATIC_FOREVER?location.origin:"http://127.0.0.1:8096";
const version="forever";
const listingFields=`code title startTime endTime visibility zone{id name} region{slug} owner{name} guild{id name faction{name} server{slug region{slug}}}
  fights{id name encounterID size difficulty startTime endTime kill bossPercentage fightPercentage completeRaid friendlyPlayers gameZone{id name}}
  masterData{actors(type:"Player"){id subType name server}}`;

// Read the page in one request. The sidebar only needs report titles and
// dates, so leave its lightweight listings alone.
async function activity(session,kind,id,page){
  const {feeds,query,signal}=session;
  const key=["activity",kind,id,page].join("/");
  const cached=feeds.get(key);
  if(cached&&Date.now()-cached.time<60000)return cached.value;
  const fields=`data{${listingFields}} current_page has_more_pages`;
  const selection=kind==="character"?
    `characterData{character(id:$id){recentReports(page:$page,limit:20){${fields}}}}`:
    `reportData{reports(${kind==="guild"?"guildID":"userID"}:$id,page:$page,limit:20){${fields}}}`;
  const value=query(`query($id:Int!,$page:Int!){${selection}}`,{id,page},version,signal).then(response=>{
    const result=response.characterData?.character?.recentReports??response.reportData?.reports;
    if(!Array.isArray(result?.data)||result.current_page!==page)throw Error("Could not read the report list.");
    return result;
  }).catch(e=>{if(feeds.get(key)?.value===value)feeds.delete(key);throw e;});
  feeds.set(key,{time:Date.now(),value});
  return value;
}

// A single upload can include more than one instance. Prefer the encounter
// mapping used by the importer over the zone WCL assigned to the upload.
export function zoneFights(fights,zone){
  return (fights??[]).filter(f=>{
    const raid=raidForZone(resolveFightZone(f,version).gameZone,version);
    return !raid||raid.zone===zone;
  });
}

// The server prepares scenes by client Map ID. WCL sometimes supplies its
// own zone ID even when the name already identifies the correct raid.
function withClientMap(fight){
  const raid=raidForZone(fight.gameZone,version);
  if(!raid||raid.map===fight.gameZone?.id)return fight;
  return {...fight,reportedZone:fight.reportedZone??fight.gameZone,gameZone:{id:raid.map,name:raid.name}};
}

export function availableRuns(report){
  return reportRaids(report).map(({map,name})=>({map,name}));
}

export function runChapters(fight){
  const chapters=fight.chapters.filter(f=>f.endTime>f.startTime).map(withClientMap);
  if(!chapters.length)throw Error("No timed encounters in this raid.");
  return {...fight,chapters};
}

// The popup handles the registered redirect. The library tab owns the verifier and
// exchanges the one-time authorization code. No access token crosses windows.
async function authorize(auth,signal){
  const popup=window.open(login+"/?forever-rankings&library&from="+encodeURIComponent(location.origin),"_blank","popup,width=560,height=720");
  if(!popup)throw Error("Allow the sign-in popup to connect Warcraft Logs.");
  let cleanup=()=>{};
  try{
    const callback=await new Promise((resolve,reject)=>{
      const start=Date.now();
      let started=false;
      const cancel=()=>reject(Error("Sign-in cancelled."));
      const receive=async event=>{
        if(event.origin!==login||event.source!==popup||event.data?.kind!=="pf-library")return;
        try{
          if(typeof event.data.error==="string")throw Error(event.data.error);
          if(event.data.ready&&!started){
            started=true;
            const url=await auth.begin("/","forever-rankings");
            signal.throwIfAborted();
            popup.postMessage({kind:"pf-library-login",url:url.href},login);
          }else if(started&&typeof event.data.callback==="string"){
            resolve(new URL(event.data.callback));
          }
        }catch(error){reject(error);}
      };
      const poll=setInterval(()=>{
        if(popup.closed)cancel();
        else if(Date.now()-start>(started?600000:15000))
          reject(Error(started?"Warcraft Logs sign-in expired. Try again.":"No reply from the sign-in window. Check popups and the registered callback."));
      },350);
      signal.addEventListener("abort",cancel,{once:true});
      window.addEventListener("message",receive);
      cleanup=()=>{
        clearInterval(poll);
        window.removeEventListener("message",receive);
        signal.removeEventListener("abort",cancel);
      };
    });
    await auth.finish(callback,signal);
  }finally{
    cleanup();
    popup.close();
  }
}

export function warcraft(clientId,onExpired){
  let connection;
  function disconnect(){
    connection?.controller.abort();
    connection?.auth.disconnect();
    connection=undefined;
  }
  function current(){
    if(!connection?.ready)throw Error("Connect Warcraft Logs to search online.");
    return connection;
  }
  return {
    async connect(restore=false){
      disconnect();
      if(!clientId)throw Error("Configure the local Warcraft Logs client before signing in.");
      const controller=new AbortController();
      const pending=new Map();
      const auth=new WclSession({clientId,redirectUri:registeredCallback(login)},{
        getItem:key=>pending.get(key)??null,
        setItem:(key,value)=>pending.set(key,value),
        removeItem:key=>pending.delete(key),
      });
      const request=browserQuery(auth);
      const query=async (...args)=>{
        try{return await request(...args);}
        catch(error){
          if(error instanceof WclSignInRequired&&connection===session&&session.ready)onExpired?.();
          throw error;
        }
      };
      const logs=new BrowserLogs(query);
      const session=connection={auth,logs,query,controller,signal:controller.signal,ready:false};
      session.feeds=new Map();
      session.boards=new Map();
      session.bosses=new Map();
      try{
        if(restore){
          if(!await auth.restore(controller.signal)){
            if(connection===session)disconnect();
            return;
          }
        }else await authorize(auth,controller.signal);
        const account=await logs.account(version,controller.signal);
        controller.signal.throwIfAborted();
        session.ready=true;
        return account;
      }catch(error){
        if(connection===session)disconnect();
        throw error;
      }
    },
    disconnect,
    async recent(zone,page,startTime,guild){
      const {query,signal,feeds}=current();
      const key=[zone,page,guild].join("/");
      const cached=!startTime&&feeds.get(key);
      if(cached&&Date.now()-cached.time<60000)return cached.value;
      // Share the initial request even while the home page is still loading.
      const value=query(`query($zone:Int!,$page:Int!,$start:Float,$guild:Int){
        reportData{reports(zoneID:$zone,page:$page,limit:20,startTime:$start,guildID:$guild){
          data{${listingFields}} current_page has_more_pages
        }}}`,{zone,page,start:startTime,guild},version,signal).then(response=>{
          const result=response.reportData?.reports;
          if(!Array.isArray(result?.data)||result.current_page!==page)throw Error("No report feed is available for this raid.");
          return {...result,data:result.data.map(r=>({...r,fights:zoneFights(r.fights,zone)}))};
        }).catch(e=>{if(feeds.get(key)?.value===value)feeds.delete(key);throw e;});
      if(!startTime&&!guild&&page===1)feeds.set(key,{time:Date.now(),value});
      return value;
    },
    async realms(region){
      const {logs,signal}=current();
      return logs.realms(region,version,signal);
    },
    async guild(id){
      const {query,signal}=current();
      const result=await query(`query($id:Int!){
        guildData{guild(id:$id){name faction{name} server{slug region{slug}}}}
      }`,{id},version,signal);
      return result.guildData.guild;
    },
    async guilds(realm,region,page){
      const {query,signal}=current();
      const result=await query(`query($realm:String!,$region:String!,$page:Int!){
        guildData{guilds(serverSlug:$realm,serverRegion:$region,page:$page,limit:30){
          data{id name faction{name} server{name slug region{slug}}} has_more_pages
        }}}`,{realm,region,page},version,signal);
      return result.guildData.guilds;
    },
    async profile(id,zone,metric){
      const {query,signal}=current();
      const result=await query(`query($id:Int!,$zone:Int!){
        characterData{character(id:$id){name level hidden guilds{name faction{name} server{slug region{slug}}}
          zoneRankings(zoneID:$zone,metric:${metric==="hps"?"hps":"dps"})
        }}}`,{id,zone},version,signal);
      return result.characterData.character;
    },
    async standings(zone,region,realm){
      const {query,signal}=current();
      const response=await query(`query($zone:Int!,$region:String,$realm:String){
        progressRaceData{progressRace(zoneID:$zone,serverRegion:$region,serverSlug:$realm)}
      }`,{zone,region:region||null,realm:realm||null},version,signal);
      return response.progressRaceData?.progressRace;
    },
    async roster(id,page){
      const {query,signal}=current();
      const response=await query(`query($id:Int!,$page:Int!){
        guildData{guild(id:$id){members(limit:50,page:$page){
          data{id name level classID guildRank server{slug region{slug}}} current_page has_more_pages
        }}}
      }`,{id,page},version,signal);
      const result=response.guildData?.guild?.members;
      if(!Array.isArray(result?.data)||result.current_page!==page)throw Error("Guild membership is unavailable.");
      return {...result,data:result.data.map(p=>({...p,role:characterClass(p.classID)}))};
    },
    async history(id,encounter,metric){
      const {query,signal}=current();
      const response=await query(`query($id:Int!,$encounter:Int!,$metric:CharacterRankingMetricType!){
        characterData{character(id:$id){encounterRankings(encounterID:$encounter,metric:$metric,includeHistoricalGraph:true)}}
      }`,{id,encounter,metric},version,signal);
      return response.characterData?.character?.encounterRankings;
    },
    async career(id,zones,metric){
      const {query,signal}=current();
      if(zones.some(z=>!Number.isSafeInteger(z)||z<1))throw Error("Invalid raid.");
      const fields=zones.map(z=>`z${z}:zoneRankings(zoneID:${z},metric:${metric==="hps"?"hps":"dps"})`).join("\n");
      const response=await query(`query($id:Int!){characterData{character(id:$id){${fields}}}}`,{id},version,signal);
      return response.characterData?.character;
    },
    async reports(search){
      if(search.detailed)return activity(current(),search.guildID?"guild":"user",search.guildID||search.userID,search.page);
      const {logs,signal,feeds}=current();
      if(!search.userID||search.page!==1)return logs.reports(search,version,signal);
      const key="uploads/"+search.userID;
      const cached=feeds.get(key);
      if(cached&&Date.now()-cached.time<60000)return cached.value;
      const value=logs.reports(search,version,signal).catch(e=>{feeds.delete(key);throw e;});
      feeds.set(key,{time:Date.now(),value});return value;
    },
    async find(kind,name,realm,region,page,detailed=false){
      const session=current(),{logs,signal,feeds}=session;
      const search={name,realm:realm.trim().toLowerCase().replaceAll("'","").replace(/\s+/g,"-"),region:region.toLowerCase()};
      async function load(){
        if(kind==="character"){
          const player=await logs.character(search,version,signal);
          const result=detailed?await activity(session,kind,player.id,page):await logs.characterReports(player.id,page,version,signal);
          return {...result,player:{...player,className:characterClass(player.classID)}};
        }
        const guild=await logs.guild(search,version,signal);
        return {...await logs.reports({guildID:guild.id,page},version,signal),guild};
      }
      // The starred list and profile page share the same first page.
      if(page!==1)return load();
      const key=JSON.stringify([kind,name.toLowerCase(),search.realm,search.region,detailed]);
      const cached=feeds.get(key);
      if(cached&&Date.now()-cached.time<60000)return cached.value;
      const value=load().catch(e=>{if(feeds.get(key)?.value===value)feeds.delete(key);throw e;});
      feeds.set(key,{time:Date.now(),value});return value;
    },
    ...reportData(current),
    async report(code){
      const {logs,signal}=current();
      const report=await logs.report(code,version,{signal});
      return {...report,fights:report.fights.map(withClientMap)};
    },
    async replay(code,id,cancel,onProgress){
      const {logs,signal}=current();
      const result=await logs.replay(code,id,version,undefined,{signal:AbortSignal.any([signal,cancel]),onProgress});
      return {...result,fight:withClientMap(result.fight)};
    },
    async run(report,map,cancel){
      const {logs,signal}=current();
      const combined=AbortSignal.any([signal,cancel]);
      // The report page already has every boundary. Read events alongside
      // player details, then check the revision before joining those results.
      const fight=runChapters(fullRunFight(report,map));
      const foreign=report.fights.filter(f=>!f.completeRaid&&raidForZone(f.gameZone,version)&&f.gameZone.id!==map)
        .map(f=>[f.startTime-fight.startTime,f.endTime-fight.startTime]);
      const range={report:{code:report.code},gameVersion:version,fight,stream:{foreign}};
      const header=logs.replayHeader(report.code,"run",version,map,{signal:combined});
      return {
        chapters:fight.chapters,
        async read(chapters,request,onProgress){
          const start=chapters[0].startTime-fight.startTime;
          const end=Math.max(...chapters.map(c=>c.endTime))-fight.startTime;
          const [raw,events]=await Promise.all([header,logs.replayRange(range,start,end,false,{
            signal:AbortSignal.any([combined,request]),onProgress
          })]);
          const {stream,...metadata}=raw;
          if(stream.revision!==report.revision||stream.reportEnd!==report.endTime)
            throw Error("The report changed. Reload it to open the latest run.");
          return {...metadata,fight,section:chapters.map(c=>c.id),events};
        }
      };
    },
    async raids(){
      const s=current();
      return s.catalog??=s.logs.rankingRaids(version,s.signal).catch(e=>{s.catalog=undefined;throw e;});
    },
    async boards(selection,metrics){
      const {query,signal,boards}=current();
      return boardPreview(query,signal,boards,selection,metrics,readRankings);
    },
    async bosses(ids,search){
      const s=current();
      return bossPages(s.query,s.signal,s.bosses,ids,search,readRankings);
    },
    async ranking(search){
      const {logs,signal}=current();
      return logs.rankingPage(search.metric==="tanks"?{...search,metric:"dps",className:"Tanks"}:search,version,signal);
    },
  };
}
