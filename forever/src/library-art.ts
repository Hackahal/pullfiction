import {paintedBoss} from "./library-portraits.ts";

const paths:Record<string,string>={
  pin:"M10 3H20L18 6V12L21 15H5L8 12V6ZM13 15 10 22",
  edit:"M4 16 16 4 20 8 8 20 3 21ZM13 7 17 11",
  more:"M5 12h.2M12 12h.2M19 12h.2",
  shapes:"M4 3H12V11H4ZM16 21a5 5 0 1 1 0-10 5 5 0 0 1 0 10M2 20 6 13 10 20Z",
  share:"M8 11 16 6M8 13 16 18M5 15a3 3 0 1 0 0-6 3 3 0 1 0 0 6M18 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6M18 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6",
  folder:"M3 5H10L12 8H21V20H3ZM3 10H21",
  upload:"M12 16V3M7 8 12 3 17 8M3 15V20H21V15",
  eye:"M2 12Q12 -2 22 12Q12 26 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  trash:"M4 6H20M9 6V3H15V6M6 6 7 21H17L18 6M10 10V17M14 10V17",
  like:"M3 10H7V21H3ZM7 10Q11 7 12 3Q16 2 14 9H20Q22 9 21 12L19 19Q19 21 16 21H7",
  dislike:"M21 14H17V3H21ZM17 14Q13 17 12 21Q8 22 10 15H4Q2 15 3 12L5 5Q5 3 8 3H17",
  Druid:"M12 21V12M12 17Q4 18 3 6Q10 7 12 13Q14 7 21 6Q20 18 12 17ZM9 8 12 3 15 8",
  Hunter:"M4 20 20 4M15 4H20V9M3 5Q17 5 19 21L3 5M3 17 7 21",
  Mage:"M12 2 17 11 12 21 7 11ZM5 7 2 12 6 16M19 7 22 12 18 16M12 9V13",
  Paladin:"M12 3 18 8 16 17 12 21 8 17 6 8ZM6 9 2 7 4 13 7 14M18 9 22 7 20 13 17 14M10 11H14M12 9V15",
  Priest:"M12 3V21M6 9H18M5 5Q12 1 19 5M3 10Q3 16 9 18M21 10Q21 16 15 18",
  Rogue:"M4 3 13 9 16 14 14 16 9 13ZM11 19 19 11M15 15 21 21M20 3 15 7M7 15 3 20",
  Shaman:"M13 2 4 14H11L9 22 20 9H13ZM4 9 7 5M20 14 17 18",
  Warlock:"M5 9Q11 4 19 9V15L15 17V21H9V17L5 15ZM5 10 2 3 9 7M19 10 22 3 15 7M8 12 10 13M16 12 14 13",
  Warrior:"M4 3 8 4 19 16 16 19 4 7ZM14 20 20 14M18 18 21 21M3 21 6 18M4 14 10 20M6 16 9 13M13 9 17 4 21 3 20 7 16 11",
  calendar:"M4 5H20V21H4ZM8 3V7M16 3V7M4 10H20M8 14H10M14 14H16M8 17H10",
  globe:"M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12H22M12 2C6 7 6 17 12 22C18 17 18 7 12 2",
  spark:"M12 2Q13 11 22 12Q13 13 12 22Q11 13 2 12Q11 11 12 2ZM19 2V7M16.5 4.5H21.5",
  heal:"M9 3H15V9H21V15H15V21H9V15H3V9H9Z",
  sort:"M4 5H20M4 12H15M4 19H10",
  home:"M3 10 12 3 21 10V21H15V14H9V21H3Z",
  logs:"M4 20V10H7V20ZM11 20V4H14V20ZM18 20V7H21V20Z",
  plans:"M3 5 9 3 15 6 21 4V19L15 21 9 18 3 20ZM9 3V18M15 6V21",
  rankings:"M7 3H17V9C17 17 7 17 7 9ZM7 5H3Q3 12 8 11M17 5H21Q21 12 16 11M12 15V20M7 21H17",
  search:"M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15 21 21",
  right:"M4 12H20M14 6 20 12 14 18",
  back:"M20 12H4M10 6 4 12 10 18",
  next:"M9 5 16 12 9 19",down:"M6 9 12 15 18 9",prev:"M15 5 8 12 15 19",
  play:"M6 4 19 12 6 20Z",time:"M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6V12L16 14",
  book:"M12 6Q7 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q17 3 12 6V20",
  person:"M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21C4 12 20 12 20 21",
  close:"M5 5 19 19M5 19 19 5", check:"M4 12 10 18 21 6",
  plus:"M12 4V20M4 12H20",layers:"M2 8 12 3 22 8 12 13ZM2 12 12 17 22 12M2 16 12 21 22 16",
  link:"M14 10C10 6 1 14 4 19S17 17 14 14M10 14C14 18 23 10 20 5S7 7 10 10",
  swords:"M4 3 8 4 19 16 16 19 4 7ZM14 20 20 14M18 18 21 21M3 21 6 18M4 14 10 20M6 16 9 13M8 18 11 15M13 9 17 4 21 3 20 7 16 11",
  star:"M12 2 15 9 22 10 17 15 18 22 12 18 6 22 7 15 2 10 9 9Z",
  save:"M6 3H18V21L12 17 6 21Z",
};
export const icon=(name:string)=>`<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="${name==="play"?"currentColor":"none"}" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`;
// Discord mark from Simple Icons (https://github.com/simple-icons/simple-icons/blob/develop/icons/discord.svg).
export const discordMark=`<svg aria-hidden="true" width="21" height="21" fill="currentColor" viewBox="0 0 24 24"><path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z"/></svg>`;
// GitHub Octicons, mark-github-16 (https://github.com/primer/octicons).
export const githubMark=`<svg aria-hidden="true" width="20" height="20" fill="currentColor" viewBox="0 0 16 16"><path d="M6.766 11.328c-2.063-.25-3.516-1.734-3.516-3.656 0-.781.281-1.625.75-2.188-.203-.515-.172-1.609.063-2.062.625-.078 1.468.25 1.968.703.594-.187 1.219-.281 1.985-.281.765 0 1.39.094 1.953.265.484-.437 1.344-.765 1.969-.687.218.422.25 1.515.046 2.047.5.593.766 1.39.766 2.203 0 1.922-1.453 3.375-3.547 3.64.531.344.89 1.094.89 1.954v1.625c0 .468.391.734.86.547C13.781 14.359 16 11.53 16 8.03 16 3.61 12.406 0 7.984 0 3.563 0 0 3.61 0 8.031a7.88 7.88 0 0 0 5.172 7.422c.422.156.828-.125.828-.547v-1.25c-.219.094-.5.156-.75.156-1.031 0-1.64-.562-2.078-1.609-.172-.422-.36-.672-.719-.719-.187-.015-.25-.093-.25-.187 0-.188.313-.328.625-.328.453 0 .844.281 1.25.86.313.452.64.655 1.031.655s.641-.14 1-.5c.266-.265.47-.5.657-.656"/></svg>`;
export const crest=`<svg class="crest" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="M3 21V3h16L9 13M9 8v11L21 7"/></svg>`;
// Hand-drawn raid and encounter art. A path describes the left half of a crest,
// in local coordinates around its centerline. The second path cuts the highlights.
type Seal=[string,string,string,string,string];
export const seals:Record<number,Seal>={
  3337:["Bandalar, Summit Guardian","Bandalar","89f2aa","M0 12 -5 22 -17 15 -13 26 -35 12 -26 31 -41 26 -28 40 -15 42 -20 56 0 84Z","M0 23 -6 33 -24 27 -12 39 -5 38 0 51M0 76 -14 55 -9 45 -7 56 0 60M-6 49 -15 44 -10 50Z"],
  3338:["Old Gloomlurker","Gloomlurker","8cdc84","M0 30 -9 24 -13 31 -29 18 -25 37 -41 30 -30 51 -36 66 -21 61 -14 77 0 83Z","M0 57 -13 55 -27 63 -22 51 -11 49 -7 53 0 51M-19 35 -7 41 -12 46 -20 43M0 77 -14 68 -9 61 -7 68 -3 65Z"],
  3345:["Gharalis the Abyssal","Gharalis","42e1e4","M0 14 Q-27 21 -19 44L-34 28Q-38 49 -17 58Q-39 60 -34 79Q-31 63 -16 69L-21 82 -8 75 0 87Z","M0 23 -13 43 -5 39 0 53M-4 58Q-33 42 -27 79Q-23 56 -10 66L-7 78ZM-6 50 -15 44 -12 51Z"],
  3346:["Kathris the Haunted","Kathris","bc98ff","M0 12 -20 26 -34 70 -19 62 -22 84 -6 69 0 81Z","M0 23 -17 38 -26 60 -9 38 0 40M-4 51 -13 46 -10 53 -5 55M0 72 -13 55 -16 72 -10 63Z"],
  3341:["Anara Chillwind","Anara","83dfff","M0 4 -8 27 -20 13 -17 33 -39 28 -23 47 -41 55 -19 59 -25 79 -7 67 0 90Z","M0 11 -3 38 -32 32 -9 49 -31 55 -8 55 -18 70 -2 58 0 83M0 40 -5 48 0 56Z"],
  3342:["Elder Minderel","Minderel","d6a1fb","M0 32 -15 25 -28 12Q-44 35 -21 52L-30 65 -9 63 0 85Z","M0 37Q-24 34 -28 21Q-31 44 -10 47L-13 56 -4 53 0 75M0 29 -6 20 0 9Z"],
  3343:["Tracker Stillwind","Stillwind","78e4ad","M0 10 -7 31 -32 17 -21 48 -37 36 -29 63 -8 60 0 87Z","M0 17 -2 52 -26 25 -12 50 -31 44 -14 57 -4 56 0 80M-4 73 -21 69 -8 65Z"],
  3344:["Ancient of Decay","Ancient","c8e86c","M0 12Q-32 10 -38 47L-15 51 -11 65 -23 80 -5 74 0 85Z","M0 42 -32 43Q-4 40 -11 20Q-2 18 0 25M-3 50 -11 52 -6 61 -14 74 -4 67M-30 37Q-28 25 -20 30Q-15 36 -30 37Z"],
  3340:["Sylvestris Dusksong","Sylvestris","fa8fcd","M0 36 -9 28 -29 10 -22 33 -40 25 -26 55 -12 60 -18 76 -4 64 0 86Z","M0 69 -7 49 -20 52 -32 34 -13 42 -21 23 -2 42M0 29 -4 18 0 10M-8 62 -30 65 -15 70Z"],
  3347:["Council of Thorns","Council","faa399","M0 14 -6 37 -23 17 -20 39 -38 31 -23 56 -33 62 -12 65 0 83Z","M0 20 -3 55 -18 28 -14 53 -29 42 -15 60 -5 59 0 76M-15 71 -37 65 -29 77Z"],
  3348:["Nythus the Dreambound","Nythus","67e7ae","M0 21 -13 30 -32 9 -28 38 -41 29 -31 49 -20 55 -13 75 0 85Z","M0 28 -10 41 -29 18 -19 47 -6 54 -4 71 0 76M-6 48 -20 41 -13 49M0 15 -6 9 0 4Z"],
  3339:["Time-Lost Battalion","Battalion","ffd182","M0 17 -20 17 -24 25 -15 27 -15 39 -6 50 -15 61 -15 72 -24 75 -20 83 0 83Z","M0 26 -11 26 -11 37 0 49M0 55 -11 66 -11 74 0 74M-18 46 -34 23 -31 51 -18 61Z"],
  3349:["The Wild King","Wild King","ffc678","M0 28 -12 34 -22 19 -21 5 -29 23 -39 11 -34 35 -18 48 -15 68 0 87Z","M0 40 -7 31 -9 15 -15 28 -18 20 -16 38 -31 27 -13 51 -4 54 0 73M0 82 -9 68 -4 71M-8 55 -19 50 -14 57Z"],
  3491:["Chillhowl","Chillhowl","92e8ff","M0 28 -12 32 -31 10 -27 41 -37 57 -19 57 -24 70 -8 67 0 84Z","M0 73 -9 50 -24 46 -16 41 -27 21 -10 39 -4 36M0 78 -9 69 0 68M-9 52 -22 48 -14 55Z"],
  3486:["Elder Tangleclaw","Tangleclaw","85edcc","M0 20 -8 11 -9 30 -24 21 -36 31 -24 54 -15 42 -14 69 0 85Z","M0 27 -8 40 -26 28 -23 40 -12 37 -7 62 0 70M0 48 -10 44 -6 50M0 78 -9 70 0 72Z"],
  3489:["Khalith the Dreadspinner","Khalith","db9aff","M0 24Q-20 23 -13 45L-36 19 -40 48 -33 31 -14 53 -35 41 -41 68 -31 50 -13 61 -29 64 -26 86 -21 69 -6 68 0 80Z","M0 32 -9 38 0 50M-3 59 -10 55 -6 62Z"],
  3483:["Well of Sorrow","Well","809bff","M0 6Q-12 26 -19 33Q-29 54 0 63M0 70Q-31 68 -37 51L-28 73 0 84Z","M0 22Q-29 51 0 57M0 77 -24 69 -14 77Z"],
  3485:["Ravus and Darlissa","Ravus & Darlissa","ee8ba7","M0 46 -13 23 -37 13 -28 34 -37 46 -24 72 -10 68 0 83Z","M-4 62 -16 35 -30 25 -24 44 -12 48 -15 60 -22 55 -17 66M0 34 -6 21 0 14Z"],
  3487:["Del’lynar Songwood","Songwood","92ec8d","M0 8 -14 32 -32 24 -26 48 -36 44 -26 64 -5 70 0 89Z","M0 19 -3 49 -24 32 -12 52 -28 50 -12 63 -3 62 0 82M-30 71 -20 68 -13 77Z"],
  3484:["Amethrax","Amethrax","ca99ff","M0 6 -14 31 -30 20 -36 56 -15 73 0 87Z","M0 14 -11 35 0 76M-15 39 -27 29 -32 50 -12 68M-39 61 -19 77 -30 79Z"],
  3490:["Sonya Darkhallow","Darkhallow","db7bd7","M0 10 -24 28 -35 58 -19 54 -13 70 0 88Z","M0 18 -21 35 -28 48 -10 38 0 54M-4 55 -16 49 -9 59M0 78 -10 62 -6 76M-19 67 -37 59 -26 76Z"],
  251084:["Onyxia","Onyxia","ff8154","M0 21 -10 33 -31 5 -27 32 -42 22 -29 50 -18 55 -11 77 0 86Z","M0 28 -6 46 -26 16 -17 43 -34 33 -22 48 -9 53 -4 67 0 74M-6 55 -20 47 -14 56M0 81 -9 72 0 74Z"]
};
// Paint in a 100×100 frame so the silhouette reads at inventory-icon size.
function barrowArt(id:number){
  const mirrored=(path:string)=>path+`<g transform="translate(100 0) scale(-1 1)">${path}</g>`;
  const warden=(tone:string,hair:string,eye:string)=>`<path fill="${hair}" d="M-5 106Q7 71 8 38Q12 1 43 -5Q81 -12 90 44L108 96L71 88L64 109Z"/>
    <path fill="#181423" d="M12 114L26 72L5 19L35 38L74 17L81 61L72 77L58 114Z"/>
    <path fill="${tone}" d="M38 31Q59 7 72 22L83 52L77 54L81 65L70 83L53 79L48 86L31 64L-2 14L33 41Z"/>
    <path fill="#402850" d="M7 25L35 48L29 52ZM35 43L63 48L57 56L39 53L54 61L48 70L56 80L40 72L31 61ZM68 41L77 56L68 58L73 53ZM61 67L77 64L70 70Z"/>
    <path fill="#ded5ee" opacity=".66" d="M68 28L77 47L69 43ZM56 75L72 73L70 78ZM30 38L10 19L39 37Z"/>
    <path fill="${eye}" d="M40 43L60 48L56 52L46 51ZM72 45L80 39L78 45Z"/>
    <path fill="${hair}" d="M74 2Q62 25 21 29L33 47Q35 76 8 94L18 60L16 32L0 22L22 1Z"/>
    <path fill="#fff" opacity=".23" d="M19 26Q42 -3 74 1Q51 2 45 14Q68 7 66 8ZM11 86Q28 72 30 54L31 79Z"/>
    <path fill="#422839" d="M0 66Q26 74 54 100H0ZM75 100L97 57L105 95Z"/>
    <path fill="#e1ae67" d="M-5 66Q36 77 54 100L36 91L38 96L23 85L26 91L0 80ZM85 82L95 61L90 89Z"/>`;
  const drawings:Record<number,()=>string>={
    3489:()=>`<g fill="none" stroke="#bfa6dc" opacity=".45">${mirrored('<path d="M50 0V60L2 1M-3 15Q25 31 50 17M-3 41Q22 52 50 31M0 70Q21 61 50 49"/>')}</g>
      <ellipse cx="50" cy="57" rx="34" ry="38" fill="#190f22"/>
      ${mirrored(`<path fill="#37213d" stroke="#130d1c" stroke-width="3" d="M33 51L14 -4L-9 11L13 9L17 39L-6 28L-1 75L7 46L25 61L3 77L2 103L12 87L32 75Z"/>
        <path fill="#995390" d="M33 50L14 -4L12 2L22 43L-4 30L15 45Z M47 23Q23 19 24 61L33 42Z"/>
        <path fill="#f3bd81" d="M22 64Q17 84 44 97Q28 85 36 70Z"/><path fill="#a96c5a" d="M36 70L29 80L44 97Q27 85 36 70"/>
        <circle cx="40" cy="54" r="8" fill="#f43830"/><circle cx="40" cy="52" r="4" fill="#ffcf66"/><circle cx="29" cy="48" r="4" fill="#ff7541"/><circle cx="39" cy="40" r="3" fill="#ff7f46"/>`)}`,
    3483:()=>`${mirrored('<path fill="#152133" d="M0 0L42 0L12 14L22 18L15 55L29 64L0 79Z"/><path fill="#648b9e" d="M7 16L19 17L11 23L14 45Z"/>')}
      <ellipse cx="50" cy="86" rx="57" ry="28" fill="#142136"/><ellipse cx="50" cy="72" rx="50" ry="19" fill="#8da7b7"/><ellipse cx="50" cy="72" rx="44" ry="15" fill="#3c57c6"/><ellipse cx="50" cy="73" rx="33" ry="9" fill="#51e6f4"/>
      <path fill="#89ffff" opacity=".8" d="M24 72Q55 56 41 36Q30 19 53 5Q38 22 55 31Q74 44 61 65L80 73Z"/>
      <path fill="#e1ffff" d="M20 74Q57 69 47 38Q62 46 55 66L73 74Z"/>
      <path fill="#1e3759" d="M3 80L24 87L26 102H20ZM39 89H62L53 100Z M83 85L99 80L90 99H81Z"/>`,
    3485:()=>`<g transform="translate(-12 0) scale(.8 .92)">${warden("#9996b9","#432736","#ffe78d")}</g><g transform="translate(119 12) scale(-.82 .96)">${warden("#9e79a7","#271e37","#ceffff")}</g>`,
    3487:()=>warden("#b993c0","#245448","#ffed9a")+`<path fill="#d2af60" d="M12 1L41 21 83 0 46 27 38 41 33 29Z"/><path fill="#e3efa7" d="M32 6L41 21 38 35 33 22Z"/>`,
    3490:()=>warden("#997ab3","#382342","#bff4ff")+`<path fill="#1d1429" d="M0 83L9 16L55 -18L93 1L94 38L71 22L20 42Z"/><path fill="#bc8a55" d="M0 68L12 23L65 3L92 23L70 16L17 32Z"/><path fill="#694676" d="M12 20L45 -1H73L56 7Z"/>`,
    3484:()=>`<path fill="#321b50" d="M100 6L70 25L76 3L56 15L46 0L31 36L27 17L14 51L3 66L12 76L36 71L57 59L51 84L32 100H100Z"/>
      <path fill="#ae70e0" d="M20 50L37 34L56 27L93 8L73 34L85 42L56 46L24 62L4 66Z M56 74L90 46L82 81L62 99L46 98Z"/>
      <path fill="#7345a0" d="M4 66L25 56L32 61L63 38L73 35L56 54L20 70ZM45 35L55 7L42 14L32 38ZM56 85L93 54L80 82L91 79L54 103Z"/>
      <path fill="#f4cfeb" d="M6 62L37 34L31 46ZM52 29L90 10L63 29ZM48 37L43 17L50 9ZM48 92L72 68L66 82ZM12 74L24 70L20 82Z"/>
      <path fill="#241437" d="M28 52L60 36L45 52Z"/><path fill="#ffca65" d="M33 50L52 43L45 50Z"/>`
  };
  return drawings[id]?.();
}

export function emblem(id:number){
  const scene=paintedBoss(id)??barrowArt(id);
  if(scene)return `<svg class="painting" viewBox="0 0 100 100" aria-hidden="true">${scene}</svg>`;
  const [, ,hex,body,light]=seals[id]??["","","8ea6b8","M0 17 -28 27 -22 65 0 82Z","M0 27 -18 35 -10 56 0 68Z"];
  return `<svg class="emblem" viewBox="-50 0 100 100" style="--shine:#${hex};--sky:#${hex}40;--shade:#0b0e16" aria-hidden="true">
    <circle cx="0" cy="50" r="43" fill="none" stroke="#${hex}" opacity=".28" stroke-dasharray="14 2 3 2"/>
    ${[1,-1].map(s=>`<g transform="scale(${s},1)"><path d="${body}" fill="#090e18" stroke="#${hex}" stroke-width="1.7" stroke-linejoin="round"/><path d="${light}" fill="#${hex}"/></g>`).join("")}</svg>`;
}
// Original cut-paper silhouettes, composed for a very wide raid selector.
export function landscape(zone:number){
  if(zone===3002)return "";
  const cave=zone===3003;
  const colors=cave?["#0c182a","#3e6ba2","#83f3db","#123553","#0b172a"]:["#35101e","#cc4324","#ffc65d","#711929","#210e1a"];
  const [ink,mid,glow,rock,dark]=colors;
  const scatter=(n:number,draw:(i:number)=>string)=>Array.from({length:n},(_,i)=>draw(i)).join("");
  const crags=(count:number)=>scatter(count,i=>`<path d="M${i*610/count-20} 0l${15+i*19%39} ${9+i*71%57} 15 -75Z"/>`);
  return `<svg class="scene" viewBox="0 0 600 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs><radialGradient id="light${zone}" cx=".69" cy=".62" r=".65"><stop stop-color="${glow}"/><stop offset=".46" stop-color="${mid}"/><stop offset="1" stop-color="${ink}"/></radialGradient></defs>
    <path d="M0 0H600V200H0Z" fill="url(#light${zone})"/>
    <g fill="${rock}">${crags(32)}<path d="M0 0H216L280 70 303 61 351 141 421 161 552 110 570 71 600 25V200H0Z"/></g>
    ${cave?`<path fill="${glow}" opacity=".57" d="M354 46H365V156H354ZM342 65H348V147H342ZM471 34H480V150H471ZM327 157L512 148 452 160 493 166 383 169 400 175 291 170Z"/>
    <path fill="${dark}" fill-rule="evenodd" d="M321 150H493L475 139H454L460 62Q490 53 478 29Q474 50 436 50L417 29 398 50Q353 51 354 28Q344 55 373 62L380 139H344ZM394 138V89L417 64 439 89V138Z"/>
    <path fill="none" stroke="${glow}" stroke-width="2" d="M417 42L424 51 417 60 410 51Z M383 78L388 126M448 78L445 126"/>
    ${scatter(12,i=>`<g transform="translate(${(i%2?480:221)+i*13%81} ${149+i*23%54}) rotate(${i*37%55-30}) scale(${.45+(i%5)/5})"><path fill="#44b8cb" d="M0 0 -12 -38 0 -59 9 -34Z"/><path fill="#aafcf1" d="M0 0 -12 -38 0 -59 -3 -33Z"/></g>`)}`:
    `<path fill="${glow}" d="M258 147L507 151 410 158 476 164 431 169 523 190 400 196 408 187 347 165 377 161Z"/>
    <path fill="${dark}" d="M484 200Q434 164 438 125L427 133Q428 94 409 93L382 99 359 93 367 82 391 71 388 62 412 61 448 27 437 50 463 39 438 64 473 57 446 76 471 78 449 86 477 103 460 104 485 119 475 120 514 158 563 178 600 181V200Z"/>
    <path fill="${glow}" d="M396 75L414 69 406 78ZM365 87L372 84 368 89ZM379 95L384 104 388 95Z"/>
    <path fill="${ink}" d="M323 144Q337 59 285 20Q344 38 378 78L345 65 357 90 339 80ZM477 130Q482 36 596 6L558 44 578 34Q537 67 513 144L516 86Z"/>
    <path fill="${mid}" d="M517 79L570 22 510 68 489 97ZM456 161L440 135 454 148Z"/>`}
    <path fill="${dark}" d="M0 0H224L287 31 228 49 252 96 276 91 303 160 374 191 419 200H0ZM600 0H568L540 57 575 46 529 141 491 160 453 200H600Z"/>
    <g fill="${glow}">${scatter(65,i=>`<circle cx="${195+i*97%399}" cy="${i*i*23%195}" r="${.3+i%4*.35}" opacity="${.3+i%6*.12}"/>`)}</g></svg>`;
}
