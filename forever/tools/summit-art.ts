// Cut-paper landscape. All coordinates are in the same 1600 x 520 composition.
function roll(seed:number){
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
const repeat=(count:number,fn:(i:number)=>string)=>Array.from({length:count},(_,i)=>fn(i)).join("");
const group=(fill:string,content:string)=>`<g fill="${fill}">${content}</g>`;
const path=(d:string,fill:string)=>`<path fill="${fill}" d="${d}"/>`;
const place=(x:number,y:number,scale:number,content:string)=>`<g transform="translate(${x} ${y}) scale(${scale})">${content}</g>`;
function gradient(id:string,colors:string[],radial=false){
  const tag=radial?"radialGradient":"linearGradient";
  return `<${tag} id="${id}" ${radial?"":'x2="0" y2="1"'}>`+colors.map((c,i)=>`<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join("")+`</${tag}>`;
}
export function summitArt(){
  const rnd=roll(49),r=(n:number)=>Math.floor(n*rnd());
  const pine=()=>'<path d="M-1 0V-28L-17 -22'+repeat(10,i=>{
    const w=17-i*1.45-r(4)*.35,y=23+i*7;
    return `L${5-w} ${-y-8}l-2 1 5 -7L${2-w} ${-y-6}`;
  })+'L0 -100'+repeat(10,i=>{
    const w=4+i*1.45,y=85-i*7;
    return `L${w} ${-y}l-4 -2 5 7 -3 -1 3 4`;
  })+'L1 -28V0Z"/>';
  const pines=(x:number,y:number,count:number,spread:number,size:number,color:string)=>
    group(color,repeat(count,()=>`<use href="#fir" transform="translate(${x+r(spread)} ${y+r(15)}) scale(${(.18+rnd()*size).toFixed(2)})"/>`));
  function ridge(y:number,height:number,color:string,tree:number){
    let d="M0 540",forest="";
    for(let i=0;i<165;i++){
      const x=i*10;
      const top=Math.round(y+height*(Math.sin(i/6+tree)*.36+Math.sin(i/4)*.26+Math.cos(i/17+tree)*.38)+r(14)-Math.abs(x-970)*.18);
      d+="L"+x+" "+top;
      if(tree)forest+=pines(x,top+9,3,14,tree,color);
    }
    return path(d+"V550Z",color)+forest;
  }
  // Individually broken edges and flecks keep the leaf crowns from looking like circles.
  function leaves(x:number,y:number,w:number,h:number,fill:string){
    const d="M"+repeat(116,i=>{
      const a=i/116*2*Math.PI,f=.83+.11*Math.sin(5*a)+.06*Math.sin(13*a)+rnd()*.18;
      return Math.round(x+Math.cos(a)*w*f)+" "+Math.round(y+Math.sin(a)*h*f)+" ";
    });
    return path(d+"Z"+repeat(70,()=>{
      const u=x+r(w*2)-w,v=y+r(h*2)-h;
      return `M${u} ${v}l${r(9)-5} -${r(5)} 6 1 -4 3Z`;
    }),fill);
  }
  const cliff="M904 522 920 423 936 416 930 386 950 381 962 363 952 310 961 290 988 285 1011 261 1071 264 1108 245 1184 248 1222 271 1274 275 1321 332 1344 447 1389 524Z";
  const trunk=`M988 292Q1067 259 1084 221Q1088 204 1073 181Q1026 163 985 169L943 152 906 113 863 100 924 109 945 137 952 108 947 70 964 113 957 146Q992 157 1018 152L988 136 973 96 993 125 1015 136 1004 92 1018 118 1035 146 1071 155Q1056 129 1053 96L1022 64 1059 83 1066 112 1087 136 1100 91 1131 50 1113 94 1112 144 1146 131 1173 83 1211 71 1184 102 1170 135 1212 131 1243 105 1250 79 1253 105 1296 79 1265 115 1210 150 1156 155Q1112 169 1119 188Q1145 181 1174 168L1222 163 1264 137 1235 172 1186 185Q1141 213 1144 220Q1150 245 1236 274L1160 264 1117 247 1137 265 1112 260 1076 256Z`;
  const arch=(x:number,y:number,s:number)=>place(x,y,s,`<path fill-rule="evenodd" d="M-31 6 -27 -59 -19 -61 -18 -80 -7 -115 -8 -84 -2 -77 2 -77 8 -84 7 -115 18 -80 19 -61 27 -59 31 6H14V-35Q14 -50 0 -62Q-14 -50 -14 -35V6Z M-5 -73 0 -83 5 -73 0 -65Z"/><path d="M-3 -72 0 -79 3 -72 0 -69Z" fill="#ffdf91"/>`);
  const tree=path(trunk,"#173c43")+path("M1030 275Q1122 226 1082 167L1047 146 1094 163 1095 154 1104 181Q1108 221 1078 250L1109 224 1122 180Q1112 230 1149 250L1110 235Z","#34565a")+
    path("M978 164Q1060 160 1081 183L1088 205 1076 183 1030 167Z M1042 271Q1110 221 1093 183Q1116 223 1042 271 M1122 174Q1163 142 1220 145L1162 151Z","#d68751")+
    group("#225257",repeat(41,i=>{
      const x=927+i*8,y=108+r(23);
      return `<path d="M${x} ${y}q-3 ${r(58)+25} 1 ${r(44)+39}l1 -55Z"/>`;
    }))+
    repeat(4,i=>repeat(12,j=>{
      const x=879+j*39+r(38),y=100-19*i+Math.round(.00072*(x-1090)**2)+r(22);
      return leaves(x,y,55+r(38),23+r(19),[["#153f47","#153943"],["#195355","#185354"],["#296960","#236364"],["#428276","#33756a"]][i][r(2)]);
    }))+repeat(22,()=>leaves(851+r(233),45+r(81),17+r(31),5+r(7),"#a8a859"));
  const falls=repeat(17,i=>path(`M${977+i*2} ${294-r(6)-Math.max(0,i-7)}l${-r(8)} ${80+r(92)}h${r(4)+1}Z`,["#70b5ad","#a0c8b3","#679ea0","#579896"][r(4)]));
  const clouds=repeat(29,()=>{
    const x=415+r(1190),y=42+r(160);
    return path(`M${x} ${y}l57 -5 18 -5 27 1 29 -6 37 7 110 3 -118 2Z`,"#ffc989");
  });
  const scene=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 520" width="1600" height="520">
  <defs>${gradient("sky",["#255362","#65a19b","#ffd493","#ffb976","#4d939a"])}
  ${gradient("sun",["#fffadd","#ffd77b","#ed9464"] ,true)}
  ${gradient("rock",["#284748","#1b404a","#568185"])}
  ${gradient("ground",["#132831","#0a171e","#0c1219"])}
  <radialGradient id="light"><stop stop-color="#ffeb98"/><stop offset="1" stop-color="#ffaf47" stop-opacity="0"/></radialGradient>
  <g id="fir">${pine()}</g>
  <filter id="grain"><feTurbulence baseFrequency=".52" numOctaves="3" stitchTiles="stitch"/></filter>
  </defs>
  <path fill="url(#sky)" d="M0 0H1600V520H0z"/>
  <ellipse cx="820" cy="228" rx="480" ry="298" fill="url(#light)"/>
  <circle cx="819" cy="211" r="68" fill="#fff5c0"/>
  <g opacity=".45">${clouds}</g>
  ${ridge(275,65,"#cc896a",0)}
  ${path("M422 294 661 131 696 157 709 155 774 241 796 222 815 246 851 276 948 208 968 224 1001 235 1041 194 1176 234 1244 180 1305 197 1353 122 1381 147 1400 124 1478 55 1584 90 1610 330 422 330Z","#946e62")}
  ${path("M661 131 653 188 673 174 695 213 690 185 749 242 709 155 696 157Z M1353 122 1364 193 1338 177 1296 249 1381 147Z","#efb57e")}
  ${ridge(311,53,"#725d59",.04)}
  ${ridge(342,65,"#465860",.19)}
  <path fill="#67908e" d="M0 364H1600V520H0z"/>
  ${repeat(90,()=>path(`M${r(1600)} ${366+r(119)}l${r(141)} -1 -48 3Z`,"#88a29a"))}
  ${group("#39555b",arch(754,315,.73)+arch(726,322,.42)+arch(1281,267,.9))}
  ${pines(963,297,20,303,.57,"#315357")}${path(cliff,"url(#rock)")}
  ${path("M953 310 961 290 988 285 1010 261 1071 264 1108 245 1133 263 1023 278 1010 284 992 295Z","#ad935e")}
  ${path("M1004 296 1027 279 1025 347 1038 320 1056 312 1052 352 1031 385 1021 421Z M1099 275 1120 258 1158 275 1130 313 1135 282 1115 293 1097 363 1088 366Z","#15333e")}
  ${falls}${tree}${group("#1b3842",arch(1155,262,.6)+arch(1180,266,.36)+arch(1031,270,.33))}
  ${pines(1035,353,32,144,.73,"#183743")}
  ${path("M0 0H296L680 269 721 295 795 335 842 375 907 412 929 487 1120 489 1165 383 1302 352 1524 221 1612 221V524H0Z","url(#ground)")}
  ${pines(1126,427,56,131,1.12,"#112931")}${pines(1497,319,38,151,2.52,"#0a1d26")}
  ${pines(594,326,27,110,1.66,"#112733")}${pines(685,376,25,78,1.03,"#102632")}${pines(742,414,21,91,.58,"#0b1c25")}
  ${pines(441,349,35,135,2.53,"#0a1922")}
  <path fill="#0b151e" d="M1102 520 1216 416 1199 389 1223 380 1210 355 1286 338 1304 323 1368 330 1399 321 1493 326 1603 238V521Z"/>
  <path fill="#cb8350" d="M1209 356 1286 338 1304 323 1368 330 1311 329 1262 348Z"/>
  ${ranger}
  ${pines(1461,395,31,190,2.5,"#091620")}
  ${pines(1561,402,9,55,4.7,"#09131b")}
  ${repeat(9,i=>place(755+r(169),125+r(67),.4+rnd(),path("M-12 -5 Q-3 -5 0 0 Q4 -8 14 -9 Q4 -5 0 4Z","#4a4841")))}
  ${repeat(155,()=>path(`M${r(1600)} ${r(506)}l${r(7)} -${r(7)} -2 5Z`,"#f8c46b"))}
  <path fill="#fff" opacity=".11" filter="url(#grain)" d="M0 0H1600V520H0Z"/>
  </svg>`;
  return scene;
}
const ranger=`<g transform="translate(1322 327) scale(1.16)">
<path fill="#101423" stroke="#eab168" stroke-width="1" d="M-35 2 -32 -5 -24 -8 -20 -34 -19 -62 -30 -45 -33 -30 -41 -36 -35 -64 -44 -68 -33 -74 -31 -84 -14 -89 -23 -98 -18 -110 -7 -116 4 -113 11 -98 26 -108 13 -88 31 -85 41 -68 30 -62 34 -49 22 -41 18 -13 26 1H8L1 -39 -9 -27 -17 1Z"/>
<path fill="#101423" d="M-35 -39 -32 -33 -69 -1 -76 3Z M-48 -36 -34 -32 -27 -21 -26 -27 -31 -35 -44 -40Z M-24 -78 -43 -124 -32 -111 -18 -77Z"/>
<path fill="#963d36" d="M-12 -83 Q21 -105 43 -86 Q67 -71 92 -86 Q84 -80 76 -77L103 -80 Q62 -62 44 -73 Q76 -47 116 -54 L92 -48 110 -46 Q74 -39 61 -44 Q75 -32 90 -34 Q69 -23 42 -35 L69 -17 Q18 -23 7 -53L-5 -21 -1 -55Z"/>
<path fill="#501f2f" d="M66 -18Q27 -37 20 -65L56 -46 41 -60 87 -45 39 -71 4 -85 -6 -77 -4 -28 6 -50Q21 -23 66 -18"/>
<path fill="#f3b35f" d="M-42 -68 -31 -84 -11 -87 -19 -73 -19 -82 -29 -80Z M-12 -84 Q9 -100 34 -90L48 -82 27 -88 8 -89Z M-19 -100 -15 -97 -20 -97Z"/>
<path fill="#283445" d="M-6 -111 3 -105 0 -92 11 -103 7 -111 29 -127 6 -117 -6 -127Z"/>
<path fill="#dea152" d="M2 -83 11 -71 2 -56 -6 -72Z"/><path fill="#5b2433" d="M2 -79 8 -71 2 -61 -3 -72Z"/>
</g>`;
