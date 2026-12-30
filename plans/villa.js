const {
  Cam, fit, proj, facing, rings, prism, solid, put, mk, poly, ringAt, seg,
  rrect, clamp, spring, stepS, register, disposer, pointer, r2
} = HL;

function mount({ stage, svg, read, embedded }, value) {
  const bag = disposer(), C = Cam(45, 0.5, 1.95);
  fit(C, [[0,0,12], [104,76,-3], [104,0,0], [0,76,0]], 200, 160);
  const P = proj(C), front = facing(C);
  const guides = mk("path", { class: "nf lo dash" }, svg);

  function floor(up) {
    const g = mk("g", {}, svg);
    function block(x,y,w,d,z,h,r = 0.8) {
      const el = solid(g);
      const pair = rings(x,y,x+w,y+d,r,Math.min(0.65,r/2,w/4,d/4));
      put(el, prism(P,front,...pair,z,z+h));
      return el.sil;
    }
    function seam(x,y,w,d,z,r) {
      const dPath = poly(ringAt(P,rrect(x,y,x+w,y+d,r,6),z));
      return mk("path", { d: dPath, class: "nf lo" }, g);
    }
    function wall(x,y,w,d,h=12) { return block(x,y,w,d,0,h); }
    const rim = block(0,0,104,76,-3,3,2);
    // Glazing sits between the piers, behind the rooms.
    function windows(start,end,side) {
      const point = (u,z) => side ? P(3,u,z) : P(u,3,z);
      let d = seg(point(start,11),point(end,11));
      for (let i=1;i<4;i++) {
        const u = start+(end-start)*i/4;
        d += seg(point(u,2),point(u,11));
      }
      mk("path", { d, class: "nf" }, g);
      if (side) wall(1,start,2,end-start,2);
      else wall(start,1,end-start,2,2);
    }
    wall(1,1,10,3);
    windows(11,34,false);
    wall(34,1,33,3);
    windows(67,94,false);
    wall(94,1,9,3);
    wall(1,4,3,15);
    windows(19,49,true);
    wall(1,49,3,15);

    function bed(x) {
      seam(x-6,17,35,25,0,2);
      block(x,7,23,2,0,9);
      block(x,9,23,27,0,4,1.8);
      for (const a of [x+1,x+12]) block(a,10,10,6,4,1.8,2);
      block(x,17,23,19,4,1.4,1);
      block(x,18,23,3,5.4,0.6);
      for (const a of [x-6,x+24]) block(a,9,5,6,0,4);
    }
    if (up) {
      bed(11);
      wall(4,44,18,2,8);
      wall(33,44,9,2,8);
    } else {
      block(5,5,34,7,0,6);
      seam(15,6,10,5,6,1);
      block(5,12,7,18,0,6);
      for (let i=0;i<3;i++) block(19+i*7,27,5,5,0,4,2.5);
      block(16,17,24,8,0,6,1);
    }

    // Aligned flights and landing, with the stairwell open on the upper plan.
    wall(41,4,2,26);
    if (up) seam(43,5,13,28,0,1);
    for (let i=0;i<9;i++) {
      const h = (9-i)*(up ? 0.22 : 1.22);
      block(43,5+i*3,13,3,0,h,0.45);
    }
    wall(56,4,2,26,8);
    if (up) {
      bed(68);
      wall(56,30,2,16,8);
      wall(58,44,8,2,8);
      wall(77,44,24,2,8);
    } else {
      seam(62,11,34,47,0,2);
      block(64,11,27,10,0,4,1.6);
      block(64,10,27,3,4,4,1);
      block(88,12,10,32,0,4,1.6);
      block(95,12,3,32,4,4,1);
      for (let i=0;i<3;i++) block(88,13+i*10,7,9.8,4,1,1.2);
      block(69,27,13,13,0,3.4,6.5);
      seam(71,29,9,9,3.4,4.5);
    }
    if (!up) {
      for (const y of [40,59]) {
        for (const x of [12,22,32]) block(x,y,7,6,0,3.5,1.7);
      }
      block(10,47,31,11,0,5.5,3);
    } else {
      for (const x of [14,26]) {
        block(x,50,9,19,0,2,1);
        block(x,50,9,6,2,2,1);
      }
      block(44,55,9,9,0,3,4.5);
    }
    wall(100,4,3,17);
    wall(100,21,3,27,3);
    wall(100,48,3,16,8);
    wall(1,64,3,10,4);
    wall(4,72,36,2,4);
    wall(52,72,51,2,4);
    wall(100,64,3,8,4);
    return { g, rim };
  }
  const ground = floor(false), upper = floor(true);
  if (embedded) {
    // Independent SVG viewports let the compositor translate whole floors.
    // Keep the original viewport stationary for pointer-to-plan coordinates.
    guides.remove();
    const layer = node => {
      const frame = svg.cloneNode(false);
      frame.classList.add('level');
      frame.append(node);
      stage.append(frame);
      return frame;
    };
    const markers = [[1,75],[103,1],[103,75]].map(([x,y]) => {
      const [a,b] = P(x,y,0);
      const line = guides.cloneNode(false);
      line.setAttribute('d',seg([a,b-80.5],[a,b+80.5]));
      return { frame:layer(line), b };
    });
    const lower = layer(ground.g), higher = layer(upper.g);
    let scale=1, height=0, gap=value;
    function draw(){
      const offset=gap*scale/2;
      higher.style.transform='translate3d(0,'+(-offset)+'px,0)';
      lower.style.transform='translate3d(0,'+offset+'px,0)';
      for (const {frame} of markers) frame.style.transform='scaleY('+gap/161+')';
    }
    const size = new ResizeObserver(([entry])=>{
      height=entry.contentRect.height;
      scale=Math.min(entry.contentRect.width/262,height/320);
      for (const {frame,b} of markers) frame.style.transformOrigin='50% '+(height/2+(b-160)*scale)+'px';
      draw();
    });
    size.observe(stage);
    return {
      set(v){ gap=clamp(v,26,161); draw(); },
      destroy(){ size.disconnect(); stage.replaceChildren(); }
    };
  }
  const gap = spring(value);
  let drawn, base = value;
  function draw() {
    const offset = r2(gap.x/2);
    if (offset === drawn) return;
    drawn = offset;
    upper.g.setAttribute("transform", "translate(0 "+(-offset)+")");
    ground.g.setAttribute("transform", "translate(0 "+offset+")");
    guides.setAttribute("d", [[1,75],[103,1],[103,75]].map(([x,y]) => {
      const [a,b] = P(x,y,0);
      return seg([a,b-offset],[a,b+offset]);
    }).join(""));
  }
  draw();
  const loop = register(stage, dt => {
    const moving = stepS(gap,dt);
    draw();
    return moving;
  });
  bag.add(loop.unregister);
  function target(distance,level) {
    gap.t = clamp(distance,26,161);
    if (embedded && (matchMedia('(prefers-reduced-motion:reduce)').matches || document.documentElement.classList.contains('quiet'))) {
      gap.x = gap.t;
      gap.v = 0;
    }
    upper.rim.classList.toggle("hi",level !== "ground");
    ground.rim.classList.toggle("hi",level === "ground");
    read.textContent = level;
    loop.wake();
  }
  target(base,"rest");
  if (!embedded) bag.add(pointer(stage, {
    move: ([x,y]) => {
      if (Math.abs(x-200)>128) return target(base,"rest");
      target(26+Math.abs(y-160)*1.25, y<160 ? "upper" : "ground");
    },
    leave: () => target(base,"rest")
  }));
  bag.add(() => svg.replaceChildren());
  return { set(v) { base = v; target(v,"rest"); }, destroy: bag.dispose };
}

hairline({
  name: "villa",
  means: "Slide the two storeys apart to compare the bedrooms above with the open living spaces below.",
  rules: [1, 3, 5, 6, 8, 9],
  range: [26, 136, 161],
  tour: [[206,148], [177,49], [229,246], null],
  mount,
});
