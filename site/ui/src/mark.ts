/**
 * The mark, as an object. On a dark page three bars stand in a dark room and are
 * the only thing in it that gives light. On a light page the room is bright, and
 * they colour what comes through them.
 *
 * One full-screen triangle, signed distance fields traced from the paths of
 * assets/brand/logo.svg. It draws only while it is on screen, and not at all where
 * the processor would have to: a picture of it, from scripts/still.ts, stays there.
 */
import { PAPER } from './lib/site';

const VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;

const FRAGMENT = `#version 300 es
precision highp float;
out vec4 pixel;
uniform vec2 size;
uniform float time;
uniform vec2 look;
/** Middle of the mark in screen heights from the centre, and its scale. */
uniform vec3 place;
/** Left and right end of what it stands on, how round its corners are, and how far down something covers it. */
uniform vec4 ledge;
/** On a light page it is coloured glass in a bright room instead, still with its light inside. */
uniform bool light;

const vec3 BLUE=vec3(.075,.31,1.);
const vec3 INDIGO=vec3(.09,.06,1.);
const vec3 MINT=vec3(.10,.86,.62);
const float DEPTH=17.;
const float BEVEL=6.5;
/** The light page, and what the glass lets through of a bright room. */
const vec3 PAGE=vec3(${[1, 3, 5].map((at) => (parseInt(PAPER.light.slice(at, at + 2), 16) / 255).toFixed(4))});
const vec3 BLUE_GLASS=vec3(.13,.47,1.);
const vec3 INDIGO_GLASS=vec3(.30,.27,1.);
const vec3 MINT_GLASS=vec3(.22,.86,.70);
/** The logo's corners, taken off as far as glass needs it. */
const float CORNER=5.;

vec3 turn(vec3 p,vec2 a){
  float c=cos(a.x),s=sin(a.x);p.xz=vec2(c*p.x+s*p.z,c*p.z-s*p.x);
  c=cos(a.y);s=sin(a.y);p.yz=vec2(c*p.y-s*p.z,c*p.z+s*p.y);return p;
}
vec2 along(vec2 p,vec2 from,vec2 way){p-=from;return vec2(dot(p,way),p.y*way.x-p.x*way.y);}

/** Two half planes, with a round corner between them. */
float cut(float a,float b){vec2 w=vec2(a,b)+CORNER;return min(max(w.x,w.y),0.)+length(max(w,0.))-CORNER;}
/** Outlines, in the units of the logo with its middle at the origin. */
float bar1(vec2 p){
  vec2 q=along(p,vec2(-119.96,-55.9),vec2(.7071));
  if(q.x<0.)return length(q)-27.33;
  vec2 c=vec2(q.x-155.9,-q.y+13.4);
  if(c.x>0.&&c.y>0.)return length(c)-40.72;
  return cut(q.x-196.6,abs(q.y)-27.33);
}
float bar2(vec2 p){
  vec2 q=along(p,vec2(2.32,-54.3),vec2(.7071));
  if(q.x<0.)return length(q)-27.33;
  return cut(q.x-109.,abs(q.y)-27.33);
}
float bar3(vec2 p){
  vec2 q=along(p,vec2(119.1,-57.3),vec2(-.7071,.7071));
  if(q.x<0.)return length(q)-28.;
  return cut(q.x-27.4,abs(q.y)-28.);
}
float solid(float d,float z,float deep){
  vec2 w=vec2(d+BEVEL,abs(z)-deep+BEVEL);
  return min(max(w.x,w.y),0.)+length(max(w,0.))-BEVEL;
}
vec3 bars(vec3 p){
  return vec3(solid(bar1(p.xy),p.z+16.,DEPTH),solid(bar2(p.xy),p.z,DEPTH),solid(bar3(p.xy),p.z-16.,DEPTH));
}
float scene(vec3 p){vec3 d=bars(p);return min(d.x,min(d.y,d.z));}
vec3 normal(vec3 p){
  vec2 e=vec2(.6,-.6);
  return normalize(e.xyy*scene(p+e.xyy)+e.yyx*scene(p+e.yyx)+e.yxy*scene(p+e.yxy)+e.xxx*scene(p+e.xxx));
}
/** How much light runs in a bar at u, 0 at its foot and 1 at its tip. */
float run(float u,float shift){
  float base=mix(.16,1.,smoothstep(-.1,1.,u));
  float head=fract(time*.085+shift)*2.4-.7;
  return base+1.5*exp(-pow((u-head)*3.4,2.));
}
/** Light that a ray inside the glass meets on its way past the filament a-b. */
vec3 filament(vec3 o,vec3 r,vec3 a,vec3 b,vec3 tint,float shift){
  vec3 ab=b-a,ao=o-a;
  float bb=dot(ab,ab),br=dot(ab,r),k=bb-br*br;
  float t=max((br*dot(ab,ao)-bb*dot(r,ao))/max(k,1.),0.);
  float u=clamp(dot(ao+r*t,ab)/bb,0.,1.);
  float d=length(ao+r*t-ab*u);
  float power=run(u,shift);
  vec3 c=tint*(.65/(1.+d*d*.014)+.8*exp(-d*d*.036));
  /* The tube itself, with an edge to it. */
  return (c+mix(tint,vec3(.80,.90,1.),.6)*smoothstep(2.9,2.1,d)*.7+vec3(.80,.90,1.)*exp(-d*d*.55)*.9)*power;
}
vec3 inside(int id,vec3 o,vec3 r){
  if(id==0)return filament(o,r,vec3(-119.96,-55.9,-16.),vec3(2.,66.,-16.),BLUE,0.);
  if(id==1)return filament(o,r,vec3(2.32,-54.3,0.),vec3(67.,10.4,0.),INDIGO*1.35,.14);
  return filament(o,r,vec3(118.4,-56.6,16.),vec3(109.,-47.2,16.),MINT*.8,.26);
}
/** A studio: a long lamp above and a narrow one at each side. */
float studio(vec3 r){
  float top=smoothstep(.80,.95,r.y);
  float left=smoothstep(.10,.03,abs(r.x+.70+r.y*.22))*smoothstep(-.35,.35,r.y);
  float right=smoothstep(.06,.0,abs(r.x-.86))*smoothstep(-.6,.2,r.y)*.6;
  return top*.8+left*1.1+right;
}
/** Noise that no eye finds a grain in. */
float even(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}

/** Set where one sample is not enough: along an outline and on a turning edge. */
bool rim;
vec3 soft(vec3 s){return s/(1.+max(s.r,max(s.g,s.b))*.22);}
vec3 tone(vec3 s){return light?s:soft(s);}
vec3 shade(vec2 uv){
  vec2 a=vec2(-.52,.20)+look*vec2(.16,-.10)+vec2(sin(time*.23)*.03,cos(time*.19)*.018);
  vec3 from=turn(vec3((uv-place.xy)*place.z*.62,-620.),a);
  vec3 ray=normalize(turn(vec3((uv-place.xy)*place.z*.38/620.,1.),a));
  float t=380.,near=1e5;vec3 glow=vec3(0),p;bool hit=false;
  for(int i=0;i<110;i++){
    p=from+ray*t;vec3 d=bars(p);float m=min(d.x,min(d.y,d.z));
    near=min(near,m);
    float s=max(m,.3);
    vec3 l=vec3(exp(-d.x*.030),exp(-d.y*.034),exp(-d.z*.040));
    glow+=(BLUE*l.x*.55+INDIGO*l.y*.7+MINT*l.z*.34)*min(s,14.)*.0015;
    if(m<.12){hit=true;break;}
    t+=s*.92;if(t>900.)break;
  }
  /* A ray that ran out of steps beside the glass has met it. */
  if(!hit&&scene(p)<.5)hit=true;
  float dot_=place.z/size.y;
  rim=!hit&&near<dot_*1.6;
  if(!hit){
    if(!light)return glow;
    /* Its light falls on the page and takes the other colours out of it. */
    float most=max(glow.r,max(glow.g,glow.b));
    return PAGE-(most-glow)*1.1/(1.+most*1.5);
  }
  vec3 n=normal(p),d=bars(p);
  rim=dot(n,ray)>-.55;
  int id=d.x<d.y&&d.x<d.z?0:d.y<d.z?1:2;
  vec3 tint=id==0?BLUE:id==1?INDIGO:MINT;
  float turned=1.-clamp(-dot(n,ray),0.,1.);
  float fresnel=.04+.96*pow(turned,5.);
  /* Into the glass, to its far wall, and once back from there. */
  vec3 in_=refract(ray,n,.70);
  float far=2.;
  for(int i=0;i<20;i++){
    vec3 e=bars(p+in_*far);float m=id==0?e.x:id==1?e.y:e.z;
    if(m>-.15)break;far+=max(-m,.6);
  }
  vec3 wall=p+in_*far,back=normal(wall);
  vec3 bounce=reflect(in_,back);
  if(light){
    vec3 glass=id==0?BLUE_GLASS:id==1?INDIGO_GLASS:MINT_GLASS;
    /* The deeper the way through it, the more colour. */
    vec3 c=mix(vec3(1.),glass,1.-exp(-far*.065));
    c*=1.-.10*smoothstep(.95,.3,abs(back.z));
    c+=(inside(id,p,in_)*.30+inside(id,wall,bounce)*.12);
    c*=mix(vec3(1.),glass,pow(turned,3.)*.55);
    return min(c+studio(reflect(ray,n))*(fresnel*.9+.10),vec3(1.));
  }
  vec3 c=tint*.035;
  c+=inside(id,p,in_)*.62;
  c+=inside(id,wall,bounce)*.42*(.4+.6*smoothstep(.95,.3,abs(back.z)));
  c+=tint*studio(refract(in_,-back,1.3))*.12;
  c*=1.-fresnel*.7;
  /* What the neighbours throw on it. */
  vec3 e=bars(p+n*9.);
  c+=(id!=0?BLUE*exp(-max(e.x,0.)*.05):vec3(0))*.10
    +(id!=1?INDIGO*exp(-max(e.y,0.)*.05):vec3(0))*.14
    +(id!=2?MINT*exp(-max(e.z,0.)*.05):vec3(0))*.08;
  c+=studio(reflect(ray,n))*(fresnel*1.5+.07)*vec3(.90,.95,1.);
  /* Glass is brightest where it turns away: a line that parts it from its own light. */
  c+=mix(tint,vec3(.75,.88,1.),.3)*pow(turned,9.)*1.8;
  return c+glow*.35;
}
void main(){
  vec3 c=vec3(0);
  /* Below the ground the same room again, upside down and out of focus. */
  float ground=place.y-86.5/place.z;
  float rough=even(gl_FragCoord.xy);
  vec2 mid=(gl_FragCoord.xy-.5*size)/size.y;
  float under=ground-mid.y;
  /* It ends where the glass does, round corners and all. */
  vec2 corner=ledge.z-vec2(min(mid.x-ledge.x,ledge.y-mid.x),under);
  bool mirrored=under>0.&&mid.x>ledge.x&&mid.x<ledge.y&&(min(corner.x,corner.y)<0.||length(corner)<ledge.z);
  if(mirrored&&under>ledge.w&&min(mid.x-ledge.x,ledge.y-mid.x)>.014){pixel=vec4(0);return;}
  if(mirrored){
    float fade=.42*exp(-under*9.);
    if(light)c=PAGE*(1.-fade);
    for(int i=0;i<8;i++){
      float turnBy=(float(i)+rough)*2.39996,far=sqrt((float(i)+.5)/8.);
      vec2 at=vec2(mid.x,ground+under)+vec2(cos(turnBy),sin(turnBy))*far*under*.12;
      c+=tone(shade(at)*fade)/8.;
    }
  }else{
    c=tone(shade(mid));
    /* Fine lines inside the glass are found by how much the next pixel differs. */
    float edge=dot(fwidth(c),vec3(.4));
    if(rim||edge>.035){
      for(int i=0;i<8;i++){
        vec2 o=vec2(fract(float(i)*.375+.0625),(float(i)+.5)/8.)-.5;
        c+=tone(shade(mid+o/size.y));
      }
      c/=9.;
    }
  }
  if(!light)c=pow(max(c,0.),vec3(.4545*1.12));
  c+=(hash(gl_FragCoord.xy)-.5)/170.;
  float a=light?1.:clamp(max(c.r,max(c.g,c.b))*1.6,0.,1.);
  pixel=vec4(max(c,0.),a);
}`;

export interface MarkOptions {
  /** Where the mark stands, for a canvas of this shape. */
  place(width: number, height: number): [x: number, y: number, scale: number];
  /** Of what it stands on, in the same measure as x: both ends, the radius of its corners, and how much of it shows. */
  ledge(width: number, height: number): [left: number, right: number, radius: number, depth: number];
  /** Whether the page is a light one. */
  isLight(): boolean;
  /** Ends it. */
  signal: AbortSignal;
  onFirstFrame?(): void;
  /** It has stopped: this machine cannot keep up, or dropped it. What it drew last stays for a second. */
  onGiveUp?(): void;
}

/** Names that drivers without a graphics card go by. */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/iu;

/** Gives a way to draw it anew at once, on screen or not, for when the page has become light or dark. */
export async function startMark(canvas: HTMLCanvasElement, options: MarkOptions): Promise<(() => void) | undefined> {
  const { place, ledge, isLight, signal } = options;
  let { onFirstFrame } = options;
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    powerPreference: 'high-performance',
    premultipliedAlpha: true,
  });
  if (!gl) return;
  const free = () => gl.getExtension('WEBGL_lose_context')?.loseContext();
  const names = gl.getExtension('WEBGL_debug_renderer_info');
  if (SOFTWARE.test(String(gl.getParameter(names?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)))) {
    free();
    return;
  }
  const program = gl.createProgram();
  for (const [kind, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  // Compiling takes a while. Asking for the result too early would make the page wait for it.
  const aside = gl.getExtension('KHR_parallel_shader_compile');
  while (aside && !signal.aborted && !gl.getProgramParameter(program, aside.COMPLETION_STATUS_KHR)) {
    await new Promise(requestAnimationFrame);
  }
  if (signal.aborted || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    free();
    return;
  }
  gl.useProgram(program);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = {
    size: at('size'),
    time: at('time'),
    look: at('look'),
    place: at('place'),
    ledge: at('ledge'),
    light: at('light'),
  };

  let frame = 0;
  let onScreen = true;
  let slow = 0;
  let last = 0;
  /** Every how many frames of the screen it draws. */
  let pace = 1;
  let turn = 0;
  /** What the screen takes for a frame with nothing to draw. A phone that saves power takes 33. */
  let rest = 0;
  let resting = 0;
  // Where the still picture was taken.
  let clock = 5.2;
  const look = [0, 0];
  const aim = [0, 0];

  let ratio = 0;
  const resize = () => {
    ratio = devicePixelRatio;
    const box = canvas.getBoundingClientRect();
    // As many as the screen has, and two on a phone with three: a soft picture is no picture of glass.
    const density = Math.min(ratio, 2);
    canvas.width = Math.max(1, Math.round(box.width * density));
    canvas.height = Math.max(1, Math.round(box.height * density));
  };
  const draw = (now: number) => {
    frame = 0;
    const passed = last ? now - last : 16;
    last = now;
    clock += Math.min(passed, 50) / 1000;
    if (resting) {
      // The first frame after a drawn one still waits for it.
      if (resting < 6) rest = resting === 5 ? passed : Math.min(rest, passed);
      resting -= 1;
      return wake();
    }
    // Who cannot keep up gets fewer frames, and then the still picture, but never fewer pixels.
    if (passed > Math.max(26, rest * 1.5) && passed < 1000) slow += passed > 60 ? 4 : 1;
    else slow = Math.max(0, slow - 1);
    if (slow > 24) {
      slow = 0;
      if (!rest) resting = 6;
      else if (pace === 1) pace = 2;
      else {
        return giveUp();
      }
    }
    turn = (turn + 1) % pace;
    if (turn) return wake();
    // Moved to another screen, or zoomed: that changes the pixels and not the size.
    if (ratio !== devicePixelRatio) resize();
    for (const i of [0, 1] as const) look[i]! += (aim[i]! - look[i]!) * 0.05;
    paint();
    onFirstFrame?.();
    onFirstFrame = undefined;
    wake();
  };
  const paint = () => {
    if (isOver) return;
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.size, canvas.width, canvas.height);
    gl.uniform1f(uniforms.time, clock);
    gl.uniform2f(uniforms.look, look[0]!, look[1]!);
    gl.uniform3f(uniforms.place, ...place(canvas.clientWidth, canvas.clientHeight));
    gl.uniform4f(uniforms.ledge, ...ledge(canvas.clientWidth, canvas.clientHeight));
    gl.uniform1i(uniforms.light, Number(isLight()));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  let isOver = false;
  const wake = () => {
    if (!frame && !isOver && onScreen && !document.hidden) frame = requestAnimationFrame(draw);
  };
  const point = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    aim[0] = (event.clientX / innerWidth) * 2 - 1;
    aim[1] = (event.clientY / innerHeight) * 2 - 1;
  };
  const show = () => {
    last = 0;
    wake();
  };
  const sizes = new ResizeObserver(() => {
    resize();
    wake();
  });
  const sight = new IntersectionObserver(([entry]) => {
    onScreen = entry!.isIntersecting;
    show();
  });
  sizes.observe(canvas);
  sight.observe(canvas);
  addEventListener('pointermove', point, { passive: true, signal });
  document.addEventListener('visibilitychange', show, { signal });
  // The graphics card has dropped it, as it may after sleep. The still picture takes over.
  canvas.addEventListener('webglcontextlost', giveUp, { signal });
  function giveUp() {
    if (isOver) return;
    options.onGiveUp?.();
    stop();
  }
  const stop = () => {
    if (isOver) return;
    isOver = true;
    cancelAnimationFrame(frame);
    sizes.disconnect();
    sight.disconnect();
    setTimeout(free, 1000);
  };
  signal.addEventListener('abort', stop);
  return paint;
}
