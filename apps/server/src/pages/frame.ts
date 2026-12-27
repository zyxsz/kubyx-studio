// What stands around the HTML an agent wrote: the app's colors, and a script that tells the app how tall it is and what was clicked.

/** How wide a conversation is, as most users have it. */
export const COLUMN = 840;

/** Only the font and the colors. Anything more would make every page look like the last one. */
const BASE = `
:root{color-scheme:dark;--background:#151418;--foreground:#eceaf0;--card:#232228;--card-foreground:#eceaf0;--popover:#26252b;--popover-foreground:#eceaf0;--primary:#f7f5fb;--primary-foreground:#17161a;--secondary:#38363e;--secondary-foreground:#eceaf0;--muted:#2b2a30;--muted-foreground:#a3a2a7;--border:rgb(220 216 232/12%);--ring:#cfcbd8;--accent:#cfcbd8;--accent-foreground:#17161a;--success:#7fcf9f;--warning:#e6b968;--destructive:#f4585e;--info:#92aed4;--code-background:#1d1c21;--chart-1:#cfcbd8;--chart-2:#7fa8e0;--chart-3:#7fcf9f;--chart-4:#e6b968;--chart-5:#e88fa2;--chart-6:#a78bda;--radius:14px;--font-sans:"Geist Variable","Segoe UI",system-ui,sans-serif;--font-mono:"Geist Mono Variable",Consolas,monospace}
html{box-sizing:border-box;padding:4px;background:transparent;color:var(--foreground);font:15px/1.5 var(--font-sans);-webkit-font-smoothing:antialiased;scrollbar-width:thin;scrollbar-color:rgb(220 216 232/18%) transparent}
body{margin:0}:where(a){color:inherit;text-underline-offset:3px}code,kbd,pre,samp{font-family:var(--font-mono)}:where(:focus-visible){outline:2px solid var(--ring);outline-offset:2px}
:where([data-choose],[data-open]){cursor:pointer}:where([data-choose][data-chosen]){outline:2px solid var(--accent);outline-offset:2px}
`.trim();

const SCRIPT =
	`(()=>{const log=[];const say=(level,text)=>{if(log.length<40)log.push({level,text:String(text).slice(0,600)})};
const word=v=>{try{return v instanceof Error?v.stack||v.message:typeof v==="object"?JSON.stringify(v):String(v)}catch{return String(v)}};
for(const level of["log","warn","error"]){const own=console[level];console[level]=(...all)=>{say(level,all.map(word).join(" "));own.apply(console,all)}}
addEventListener("error",e=>{const t=e.target;if(t&&t!==window&&(t.src||t.href))say("missing",t.src||t.href);else say("error",e.message+(e.lineno?" (line "+e.lineno+")":""))},true);
addEventListener("unhandledrejection",e=>say("error",word(e.reason)));
const height=()=>Math.ceil(Math.max(document.documentElement.offsetHeight,document.body?document.body.offsetTop+document.body.offsetHeight+4:0));
const frames=n=>new Promise(d=>{const f=()=>n--?requestAnimationFrame(f):d();f()});
window.kubyx={log,height,ready:async()=>{if(document.readyState!=="complete")await Promise.race([new Promise(d=>addEventListener("load",d,{once:true})),new Promise(d=>setTimeout(d,8000))]);await Promise.race([document.fonts.ready,new Promise(d=>setTimeout(d,3000))]);await frames(3);await new Promise(d=>setTimeout(d,450))}};
if(parent===window)return;const tell=m=>parent.postMessage({kubyx:m},"*");let last=0;
const size=()=>{const h=height();if(h!==last){last=h;tell({type:"height",height:h})}};
addEventListener("contextmenu",e=>{const i=e.target instanceof Element&&e.target.closest("img");if(!i||!i.src)return;e.preventDefault();tell({type:"picture",src:i.src,name:i.alt||"",x:e.clientX,y:e.clientY})});
addEventListener("DOMContentLoaded",()=>{new ResizeObserver(size).observe(document.documentElement);new ResizeObserver(size).observe(document.body);size();tell({type:"ready"})});addEventListener("load",size);
addEventListener("message",e=>{if(e.source!==parent||!e.data||!Array.isArray(e.data.fonts))return;for(const f of e.data.fonts)new FontFace(f.family,f.data,{weight:"100 900"}).load().then(x=>{document.fonts.add(x);size()},()=>{})});
document.addEventListener("click",e=>{if(!e.isTrusted||!(e.target instanceof Element))return;const link=e.target.closest("a[href]");if(link&&/^(https?|mailto):/.test(link.href)){e.preventDefault();tell({type:"open",url:link.href});return}
const show=e.target.closest("[data-open],a[href^='model:'],a[href^='design:']");if(show){e.preventDefault();tell({type:"show",target:show.getAttribute("data-open")||show.getAttribute("href")});return}
const one=e.target.closest("[data-choose]");if(!one)return;const isOff=one.hasAttribute("data-chosen");document.querySelectorAll("[data-chosen]").forEach(x=>x.removeAttribute("data-chosen"));if(!isOff)one.setAttribute("data-chosen","");tell({type:"choose",text:isOff?"":one.getAttribute("data-choose")})})})()`.replaceAll(
		"\n",
		"",
	);

/** The whole document, ready for the frame. What the agent wrote comes last, so it wins. */
export function toDocument(html: string) {
	const head = `<meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${BASE}</style><script>${SCRIPT}</script>`;
	const own = html.replace(/^\s*<!doctype[^>]*>/i, "");
	const [opening] =
		own.match(/<head(?:\s[^>]*)?>/i) ?? own.match(/<html(?:\s[^>]*)?>/i) ?? [];
	return `<!doctype html>${opening ? own.replace(opening, () => opening + head) : head + own}`;
}

/** Nothing of the app, no other page, and nothing on this PC can be reached from inside. */
export const POLICY = [
	"sandbox allow-scripts",
	"default-src 'none'",
	"script-src 'unsafe-inline' https:",
	"style-src 'unsafe-inline' https:",
	"img-src data: blob: https:",
	"media-src 'self' data: blob: https:",
	"font-src data: https:",
	"connect-src https:",
].join("; ");

/** How the app itself looks, for agents. It's a hand to draw with, not a layout to fill in, so it never says what a page consists of. */
export const LOOK = `How this app looks, so your page feels at home in it:
- Mood: calm, compact, premium. Near-black charcoal with a slight violet tint, and pale lavender-white (--accent) as its signature. Most of a page is grey tones, and color carries meaning: green, amber and red for good, careful and bad, chart colors for data, the subject's own colors where it has some.
- Things stand directly on the background and are held together by space and alignment. A surface (--card) is for something that really is an object. Never a box in a box, no colored edge on one side, no outlines around everything. Thin lines (--border) separate rows.
- Type: Geist in regular and medium, bold rarely. 15 px for text, 13 for what's secondary in --muted-foreground, 20 to 32 for the one number or word that matters. Sentence case, short plain words, tabular figures for numbers that change, --font-mono for code and values only. No small caps, no labels above headings.
- Controls: buttons are pills, 30 px high, --secondary with --secondary-foreground, and one main one in --primary with --primary-foreground, darker on hover. Large soft corners elsewhere. Sliders and checkboxes take accent-color: var(--accent).
- Motion: 100 to 200 ms, cubic-bezier(.2,0,0,1), and things glide instead of jumping. Something may loop when the movement is the point, otherwise it reacts to the user. Respect prefers-reduced-motion.
- Texture, if you want one: fine dithered pixels in lavender-white, very faint. No gradients as decoration, no glow, no glass, no blue tint, no emoji as icons: draw a small SVG instead.
This is only the hand it's drawn with. What's on the page and how it's arranged comes from the subject.`;
