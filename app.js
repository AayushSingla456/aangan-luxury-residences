const $ = (q, el=document) => el.querySelector(q)
const $$ = (q, el=document) => [...el.querySelectorAll(q)]
const [sheet,viewer,booking] = $$('dialog')
const filters = $('#filters'), cover = $('#cover')
const safe = text => String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon = (id,cls='') => '<svg aria-hidden="true" class="'+cls+'"><use href="#'+id+'"/></svg>'
const btn = (act,label,cls='',id='')=>'<button data-act="'+act+'" data-id="'+safe(id)+'" class="'+cls+'">'+label+'</button>'
const num = n=>String(n).padStart(2,'0')
const money = h=>'₹'+Number(h.price).toLocaleString('en-IN')+' Cr'
const closeBtn='<button autofocus class="circle close" data-act="close" aria-label="Close">'+icon('cross')+'</button>'
const more=icon('arrow','up')
let homes=[], current=0, chosen, picture=0
const reel=$('#reel'),cinema=$('#cinema')
let screening, inFrame=false, paused=false
const home = id=>homes.find(h=>h.id===id)
const saved = new Set()
try {for(const id of JSON.parse(localStorage.getItem('aangan')||'[]')) saved.add(id)} catch {}
const prefers=matchMedia('(prefers-reduced-motion:reduce)')
let quiet = prefers.matches
try {quiet = (localStorage.getItem('motion') || (quiet?'off':'on'))==='off'} catch {}
const hero=$('#top'), journey=$('#journey'), masthead=$('h1'), bottom=$('.coverBottom')
const passage=$('.passage'), door=$('.door'), interior=$('.interior'), invitation=$('.invitation')
const timeline=$('#timeline'), room=$('.room'), dusk=$('.dusk'), header=$('header')
const clamp=x=>Math.min(1,Math.max(0,x))
gsap.registerPlugin(ScrollTrigger)
function rise(el,duration=.32,y=8){
  if(!quiet)gsap.fromTo(el,{opacity:0,y},{opacity:1,y:0,duration,ease:'power3.out',overwrite:true,clearProps:'opacity,transform'})
}

// The existing image stays visible until its replacement is decoded.
// A late decode cannot replace a more recent choice.
const pending=new WeakMap()
function photograph(src,alt=''){
  const image=new Image()
  image.alt=alt
  image.draggable=false
  image.decoding='async'
  image.src=src
  return image
}
async function changePhoto(box,src,alt,direction=0,prepared=null){
  const current=box.lastElementChild
  const image=prepared||photograph(src,alt)
  pending.set(box,image)
  if(!box.isConnected)return
  if(current?.getAttribute('src')===src){
    current.alt=alt
    return current
  }
  try{await image.decode()}catch{
    if(!image.naturalWidth)return
  }
  if(!box.isConnected||pending.get(box)!==image)return
  image.alt=alt
  if(!current||quiet){
    box.replaceChildren(image)
    return image
  }
  const old=[...box.children]
  box.append(image)
  const automatic=box===cover&&!direction
  const clean=()=>old.forEach(layer=>{
    gsap.killTweensOf(layer)
    layer.remove()
  })
  gsap.fromTo(image,{opacity:0},{
    opacity:1,duration:automatic? .9:.4,ease:automatic?'sine.inOut':'power2.out',
    onComplete:clean,onInterrupt:clean
  })
  return image
}

let cuts=[], shot=0, clock, camera, nextImage, offstage=false, take=0
async function shoot(index,direction=0){
  if(!cuts.length)return
  const id=++take
  clock?.kill()
  const src=cuts[index]
  const ready=nextImage?.getAttribute('src')===src?nextImage:null
  const image=await changePhoto(cover,src,homes[current].name+', photograph '+(index+1),direction,ready)
  if(id!==take||!image)return
  shot=index
  timeline.dataset.shot=num(index+1)
  const meters=$$('i',timeline)
  gsap.set(meters,{scaleX:i=>i<index?1:0,transformOrigin:'left center'})
  if(quiet){
    gsap.set(image,{clearProps:'transform,opacity'})
    return
  }
  const next=(index+1)%cuts.length
  camera=gsap.fromTo(image,{scale:index%2?1:1.075},
    {scale:index%2?1.075:1,duration:7,ease:'none',force3D:true,overwrite:'auto'})
  clock=gsap.to(meters[index],{scaleX:1,duration:6,ease:'none',onComplete:()=>{
    if(cuts.length>1&&id===take)shoot(next)
  }})
  if(cuts.length>1){
    nextImage=photograph(cuts[next])
    nextImage.decode().catch(()=>{})
  }
  syncCover()
}
function syncCover(){
  const freeze=offstage||document.hidden||!!$('dialog[open]')
  camera?.paused(freeze)
  clock?.paused(freeze)
}
function stageHome(h,direction){
  const photos=h.images
  const room=photos.find(src=>['/media/3.webp','/media/1.webp','/media/22.webp','/media/8.webp'].includes(src))||photos[1]||photos[0]
  cuts=[...new Set([photos[0],photos.at(-2),photos[1],room,...photos].filter(Boolean))].slice(0,4)
  timeline.innerHTML=cuts.map(()=>'<span><i></i></span>').join('')
  const inside=$('img',door)
  inside.src=room
  inside.decode().catch(()=>{})
  $('#address').textContent=h.name+'  /  '+h.location
  $('#rooms').textContent=h.beds+' bedrooms, '+h.area.toLocaleString('en-IN')+' sq ft'
  shoot(0,direction)
}
// A detented wheel sends large discrete deltas. Feed one continuous path to
// ScrollTrigger. Leave fine scrolling, touch, zoom and nested controls native.
let wheelMotion
function stopWheel(){
  gsap.ticker.remove(advanceWheel)
  wheelMotion=null
}
function advanceWheel(_,ms){
  const w=wheelMotion
  if(!w)return
  if(Math.abs(scrollY-w.last)>1.5)return stopWheel()
  // Analytic critically damped spring. Preserve velocity across wheel events
  // and integrate in seconds so that 60 Hz and 144 Hz travel the same path.
  const dt=Math.min(ms,32)/1000, rate=19
  const gap=w.y-w.goal, slope=w.velocity+rate*gap, decay=Math.exp(-rate*dt)
  w.y=w.goal+(gap+slope*dt)*decay
  w.velocity=(w.velocity-rate*slope*dt)*decay
  const settled=Math.abs(w.goal-w.y)<.45&&Math.abs(w.velocity)<9
  const next=settled?w.goal:Math.round(w.y)
  if(next!==w.last){
    w.last=next
    window.scrollTo({top:next,behavior:'instant'})
    ScrollTrigger.update()
  }
  if(settled)stopWheel()
}
function smoothWheel(e){
  if(quiet||!e.cancelable||e.defaultPrevented||e.ctrlKey||e.shiftKey||e.metaKey||
    e.deltaX||!e.deltaY||sheet.open||viewer.open||booking.open||
    e.target.closest?.('input,select,textarea,video,[contenteditable]'))return stopWheel()
  const units=e.deltaMode
  if(!units&&(Math.abs(e.deltaY)<80||!Number.isInteger(e.deltaY)))return stopWheel()
  const delta=e.deltaY*(units===1?32:units===2?innerHeight:1)
  const y=scrollY
  const w=wheelMotion||{last:y,y,goal:y,velocity:0}
  if(delta*(w.goal-w.y)<0){w.goal=w.y;w.velocity=0}
  w.goal=Math.max(0,Math.min(document.documentElement.scrollHeight-innerHeight,w.goal+delta))
  if(!wheelMotion&&w.goal===y)return
  e.preventDefault()
  if(!wheelMotion){
    wheelMotion=w
    gsap.ticker.add(advanceWheel)
  }
}
window.addEventListener('wheel',smoothWheel,{passive:false})
for(const event of ['pointerdown','keydown','touchstart','resize','hashchange','blur'])
  window.addEventListener(event,stopWheel,{passive:true})
document.addEventListener('visibilitychange',stopWheel)
function motion(){
  stopWheel()
  const before=journey.offsetHeight
  const y=scrollY
  document.documentElement.classList.toggle('quiet',quiet)
  const control=$('#motion')
  $('.scroll').href=quiet?'#collection':'#inside'
  $('.scroll').firstChild.nodeValue=quiet?'Residences':'Scroll to enter'
  control.title=quiet?'Play motion':'Pause motion'
  control.setAttribute('aria-label',control.title)
  control.innerHTML=quiet?icon('play'):'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>'
  $('footer [data-act=motion]').textContent=quiet?'Enable motion':'Reduce motion'
  if(quiet){
    clock?.kill()
    camera?.kill()
    nextImage=null
    camera=null
    clock=null
    for(const el of $$('#cover img,.stage img,#destination img,dialog[open]')){
      gsap.getTweensOf(el).forEach(t=>t.progress(1))
    }
  }
  if(cuts.length)shoot(shot)
  if(y>=before)scrollTo({top:y+journey.offsetHeight-before,behavior:'instant'})
  else if(y&&before!==journey.offsetHeight)scrollTo({top:0,behavior:'instant'})
  syncFilm()
  measure()
}
prefers.onchange=()=>{quiet=prefers.matches;motion()}
// A single reversible timeline owns the entrance. The scroll distance comes
// from the sticky section, so anchors, touch and keyboard stay native.
let archTimeline, archTrigger, headerTrigger
function measure(){
  archTrigger?.kill()
  archTimeline?.kill()
  headerTrigger?.kill()
  const height=hero.offsetHeight
  const distance=journey.offsetHeight-height
  const headerState=fixed=>{
    header.classList.toggle('stuck',fixed)
    gsap.killTweensOf(header)
    if(fixed)rise(header,.3,-8)
    else gsap.set(header,{clearProps:'opacity,transform'})
  }
  headerTrigger=ScrollTrigger.create({
    trigger:journey,start:'bottom 80px',end:()=>ScrollTrigger.maxScroll(window)+1,
    onToggle:self=>headerState(self.isActive)
  })
  headerState(scrollY>=journey.offsetHeight-80)
  const reset=quiet||distance<=0
  passage.hidden=reset
  bottom.inert=false
  passage.inert=true
  offstage=reset?scrollY>=height:scrollY>distance*.02
  syncCover()
  if(reset){
    gsap.set([masthead,bottom],{clearProps:'opacity,transform'})
    return
  }

  const width=Math.min(hero.clientWidth*.66,height*.52)
  const sx=width/hero.clientWidth
  const sy=1/(1-width/(1.7*height))+.01
  const frame={x:sx,y:.85,offset:86}
  function shape(){
    // Counter-scale only the photograph. No frame changes the layout box.
    const {x,y,offset}=frame
    door.style.transform='translate3d(0,'+offset+'%,0) scale('+x+','+y+')'
    room.style.transform='scale('+(1/x)+','+(1/y)+') translate3d(0,'+(-offset)+'%,0)'
  }
  shape()
  const state=()=>{
    const p=archTimeline.progress()
    if(bottom.inert!==(p>.2))bottom.inert=p>.2
    if(passage.inert!==(p<.8))passage.inert=p<.8
    if(offstage!==(p>.02)){offstage=p>.02;syncCover()}
  }
  archTimeline=gsap.timeline({paused:true,defaults:{ease:'sine.inOut'}})
    .fromTo(masthead,{opacity:1,yPercent:0},{opacity:0,yPercent:-14,duration:.22},0)
    .fromTo(bottom,{opacity:1,y:0},{opacity:0,y:10,duration:.2},0)
    .fromTo(dusk,{opacity:0},{opacity:.72,duration:.34},0)
    .to(frame,{offset:0,duration:.42,onUpdate:shape},0)
    .fromTo(invitation,{opacity:0},{opacity:1,duration:.23},.1)
    .to(invitation,{opacity:0,duration:.2},.485)
    .to(frame,{x:1.002,y:sy,duration:.45,onUpdate:shape},.42)
    .fromTo(interior,{opacity:0,y:12},{opacity:1,y:0,duration:.23},.74)
    .set(interior,{opacity:1},1)
  archTimeline.eventCallback('onUpdate',state)
  archTrigger=ScrollTrigger.create({
    trigger:journey,start:'top top',end:'+='+distance,
    animation:archTimeline,scrub:true
  })
  archTimeline.progress(clamp(scrollY/distance))
  state()
}
if(innerWidth>document.documentElement.clientWidth)document.documentElement.style.scrollbarGutter='stable'
let lastBox=''
new ResizeObserver(([entry])=>{
  const box=entry.contentRect.width+'x'+entry.contentRect.height
  if(lastBox&&lastBox!==box)measure()
  lastBox=box
}).observe(journey)
motion()
if(!quiet){
  gsap.timeline({defaults:{ease:'power3.out'}})
    .from(masthead.querySelector('svg'),{opacity:0,y:12,duration:.52,clearProps:'opacity,transform'},0)
    .from('.identity',{opacity:0,y:8,duration:.44,clearProps:'opacity,transform'},.08)
}
function showCover(delta=0){
  if(!homes.length)return
  current=(current+delta+homes.length)%homes.length
  const h=homes[current], next=homes[(current+1)%homes.length]
  stageHome(h,delta)
  $('#homeName').textContent=h.name
  $('#location').textContent=h.location
  $('#position').textContent=num(current+1)
  $('#total').textContent=num(homes.length)
  gsap.to('.track i',{scaleX:(current+1)/homes.length,duration:quiet?0:.4,overwrite:true,ease:'power2.out'})
  $('#peek').innerHTML='<span><small>Up next</small>'+safe(next.name)+'</span><img alt="" src="'+safe(next.images[0])+'">'
  for(const el of $$('.pager,#peek'))el.hidden=homes.length===1
  screenFilm(h)
  queueDetails(h)
  if(delta)rise($('.caption'))
}
let filmStart
function syncFilm(){
  syncCover()
  $('#pause').hidden=quiet||!screening
  if(!screening||quiet||paused||!inFrame||document.hidden||document.querySelector('dialog[open]')){
    reel.pause()
    return
  }
  if(reel.dataset.home!==screening.id){
    reel.src='/media/film'+screening.film+'.mp4'
    reel.dataset.home=screening.id
  }
  reel.play().catch(()=>{if(reel.error)$('#pause').hidden=true})
}
function screenFilm(h){
  const list=homes.filter(x=>x.film)
  screening=list.includes(h)?h:list[0]
  cinema.hidden=!screening
  if(!screening)return
  reel.pause()
  gsap.set(reel,{opacity:0,overwrite:true})
  $('#filmName').textContent=screening.name+' — '+screening.location
  $('.feature img').src=screening.images[3]||screening.images[0]
  $('.feature img').alt=screening.name
  if(!$('#playlist').children.length)$('#playlist').innerHTML=list.map(x=>'<button data-act="screen" data-id="'+x.id+'">'+safe(x.name)+'<i></i></button>').join('')
  for(const b of $$('#playlist button')){
    b.setAttribute('aria-pressed',b.dataset.id===screening.id)
    gsap.set($('i',b),{scaleX:0,overwrite:true})
  }
  if(reel.dataset.home===screening.id)reel.currentTime=0
  syncFilm()
}
// Don't start the decoder while scrolling past the preview.
function startWhenSettled(){
  clearTimeout(filmStart)
  filmStart=setTimeout(()=>{filmStart=null;syncFilm()},140)
}
new IntersectionObserver(([entry])=>{
  inFrame=entry.intersectionRatio>=.18
  if(inFrame)startWhenSettled()
  else{clearTimeout(filmStart);filmStart=null;syncFilm()}
},{threshold:.18}).observe(cinema)
addEventListener('scroll',()=>{if(filmStart)startWhenSettled()},{passive:true})
document.addEventListener('visibilitychange',syncFilm)
reel.onplaying=()=>gsap.to(reel,{opacity:1,duration:quiet?0:.4,ease:'power2.out',overwrite:true})
reel.ontimeupdate=()=>{
  const line=$('#playlist [aria-pressed=true] i')
  if(line&&reel.duration)gsap.to(line,{scaleX:reel.currentTime/reel.duration,duration:quiet?0:.24,ease:'none',overwrite:true})
}
reel.onended=()=>{
  const list=homes.filter(x=>x.film)
  screenFilm(list[(list.indexOf(screening)+1)%list.length])
}
function swipe(el,move){
  let drag
  el.onpointerdown=e=>{
    if((el===hero&&bottom.inert)||e.button!==0||!e.isPrimary||e.target.closest('button:not(.stage),a'))return
    drag={x:e.clientX,y:e.clientY,t:e.timeStamp}
    el.setPointerCapture(e.pointerId)
  }
  el.onpointermove=e=>{
    if(!drag)return
    const dx=e.clientX-drag.x
    if(Math.abs(dx)>10&&Math.abs(dx)>Math.abs(e.clientY-drag.y))drag.active=true
    const image=(el===hero?cover:el).lastElementChild
    if(drag.active&&image&&!quiet){
      const shift=Math.tanh(dx/250)
      image.style.scale=1+.04*Math.abs(shift)
      image.style.translate=shift*1.8+'% 0'
    }
  }
  el.onpointercancel=el.onpointerup=e=>{
    if(!drag)return
    const image=(el===hero?cover:el).lastElementChild
    if(image&&drag.active&&!quiet){
      gsap.to(image.style,{scale:'1',translate:'0% 0',duration:.28,ease:'power2.out',overwrite:true})
    }
    if(drag.active&&e.type==='pointerup'){
      const dx=e.clientX-drag.x
      if(Math.abs(dx)>48||Math.abs(dx)/(e.timeStamp-drag.t)>.35)move(dx<0?1:-1)
      const eventX=e.clientX
      if(el.matches('button'))el.addEventListener('click',e=>{
        if(e.detail&&Math.abs(e.clientX-eventX)<8)e.stopPropagation()
      },{once:true,capture:true,signal:AbortSignal.timeout(200)})
    }
    drag=null
  }
}
swipe($('#top'),showCover)
const like=h=>'<button class="circle like" data-act="like" data-id="'+safe(h.id)+'" aria-label="Save '+safe(h.name)+'" aria-pressed="'+saved.has(h.id)+'">'+icon('heart')+'</button>'
function saveUI(){
  const count=homes.filter(h=>saved.has(h.id)).length
  $('#savedCount').textContent=count?'('+count+')':''
  for(const el of $$('.like'))el.setAttribute('aria-pressed',saved.has(el.dataset.id))
}
function previewCard(photo,show){
  const alternate=$('.alternate',photo)
  const label=$('.discover',photo)
  const opacity=show?1:0
  if(alternate)gsap.to(alternate,{opacity,duration:quiet?0:.4,ease:'sine.inOut',overwrite:true})
  gsap.to(label,{opacity,duration:quiet?0:.18,ease:'power2.out',overwrite:true})
}
function render(){
  const f=Object.fromEntries(new FormData(filters))
  const matches=homes.filter(h=>(h.name+' '+h.location+' '+h.type).toLowerCase().includes(f.q.trim().toLowerCase())&&(!f.place||h.location.endsWith(f.place))&&h.beds>=Number(f.beds)&&(!f.price||h.price<=Number(f.price)))
  $('#status').textContent=matches.length?matches.length+(matches.length===1?' home':' homes'):'No homes match. Try a different location or reset the filters.'
  $('#results').innerHTML=matches.map(h=>`<article class="card">
    ${btn('open','<img loading="lazy" src="'+safe(h.images[0])+'" alt="Explore '+safe(h.name)+'">'+(h.images[1]?'<img class="alternate" loading="lazy" alt="" src="'+safe(h.images[1])+'">':'')+'<span class="discover">Explore '+more+'</span>','photo',h.id)}
    ${like(h)}<div class="row"><h3>${btn('open',safe(h.name),'',h.id)}</h3><strong>${money(h)}</strong></div>
    <div class="secondary"><span>${safe(h.location)}</span><span>${h.beds} beds</span><span>${h.area.toLocaleString('en-IN')} sq ft</span></div></article>`).join('')

  for(const photo of $$('.card .photo')){
    photo.onpointerdown=e=>{
      if(e.pointerType==='touch')queueDetails(home(photo.dataset.id))
    }
    photo.onpointerenter=e=>{
      queueDetails(home(photo.dataset.id))
      if(e.pointerType==='mouse')previewCard(photo,true)
    }
    photo.onpointerleave=()=>previewCard(photo,false)
    photo.onfocus=()=>{
      if(photo.matches(':focus-visible')){
        queueDetails(home(photo.dataset.id))
        previewCard(photo,true)
      }
    }
    photo.onblur=()=>previewCard(photo,false)
  }
  saveUI()
}
filters.oninput=render
filters.onsubmit=e=>{e.preventDefault();render()}
filters.onreset=()=>requestAnimationFrame(render)
function areas(){
  const places=[...new Set(homes.map(h=>h.location.split(', ').pop()))]
  $('#areas').innerHTML=''
  for(const place of places){
    const items=homes.filter(h=>h.location.endsWith(place))
    filters.elements.place.add(new Option(place,place))
    const b=document.createElement('button')
    b.className='area';b.innerHTML=safe(place)+'<small>'+items.length+(items.length===1?' home':' homes')+'</small>'+more
    b.onmouseenter=b.onfocus=()=>{
      for(const row of $$('.area'))row.classList.toggle('viewing',b===row)
      changePhoto($('#destination'),items[0].images[0],place)
    }
    b.onclick=()=>{filters.reset();filters.elements.place.value=place;render();location.hash='collection'}
    $('#areas').append(b)
  }
  $('#areas button')?.onmouseenter()
  const locations=$('#places')
  let timer
  new IntersectionObserver(([entry])=>{
    clearInterval(timer)
    if(!entry.isIntersecting||places.length<2)return
    timer=setInterval(()=>{
      if(quiet||document.hidden||$('dialog[open]')||locations.matches(':focus-within')||
         (matchMedia('(hover:hover)').matches&&$('#areas').matches(':hover')))return
      const next=$('.area.viewing')?.nextElementSibling||$('.area')
      next.onmouseenter()
    },4000)
  },{threshold:.22}).observe(locations)
}
const sheetContent=$('#sheetContent'), split=$('.split',sheet), overview=$('#overview')
const gallery=$('.gallery',sheet)
gallery.innerHTML='<button class="stage" data-act="expand" aria-label="Expand photograph"></button>'+controls()
const galleryStage=$('.stage',gallery)
swipe(galleryStage,photo)
// Keep the floor drawing off the mobile compositor until the visitor
// approaches it. The frame is loaded once, with its full keyboard support.
const study=$('iframe',sheet)
const revealStudy=()=>{
  if(sheet.open&&sheet.classList.contains('detail'))sheet.classList.add('plan-ready')
}
const approachStudy=new IntersectionObserver(([entry])=>{
  if(entry.isIntersecting)revealStudy()
},{root:sheet,rootMargin:'180px 0px'})
study.addEventListener('focus',revealStudy)
function panel(dialog,content,style=''){
  stopWheel()
  const details=style==='detail'
  gsap.killTweensOf(dialog)
  dialog.className=style
  if(details&&quiet)dialog.classList.add('plan-ready')
  if(dialog===sheet){
    split.hidden=!details
    if(content!==null)sheetContent.innerHTML=content
  }else dialog.innerHTML=content
  const wasOpen=dialog.open
  const fromCover=!wasOpen&&document.activeElement?.closest('.coverBottom')
  if(dialog===sheet)sheet.inert=false
  if(!wasOpen&&!quiet)gsap.set(dialog,details?{opacity:.001}:{opacity:0,y:10,force3D:true})
  if(!wasOpen)dialog.showModal()
  if(fromCover&&scrollY>0)window.scrollTo({top:0,behavior:'instant'})
  syncFilm()
  dialog.scrollTop=0
  const close=$('.close',dialog)
  if(close&&document.activeElement!==close)close.focus({preventScroll:true})
  if(quiet){
    gsap.set(dialog,{clearProps:'transform,opacity'})
    return
  }
  // Fade the prepared surface in place. Only the small text block travels,
  // so the photograph and floor study can stay on their existing layers.
  if(wasOpen)gsap.set(dialog,{opacity:.75})
  if(details){
    if(matchMedia('(max-width:980px)').matches)approachStudy.observe(study)
    else revealStudy()
    gsap.to(dialog,{opacity:1,duration:.4,ease:'sine.out'})
    gsap.fromTo(overview,{y:15},{y:0,duration:.5,ease:'power3.out',overwrite:true})
  }else gsap.to(dialog,{opacity:1,y:0,duration:.28,ease:'power2.out',force3D:true})
  if(!details&&$('.menu',dialog)){
    gsap.from($$('.menu > *',dialog).slice(0,6),{
      opacity:0,y:6,duration:.24,stagger:.035,ease:'power2.out',clearProps:'transform,opacity'
    })
  }
}
function dismiss(dialog){
  if(!dialog?.open||dialog.classList.contains('closing'))return
  $('video',dialog)?.pause()
  dialog.classList.add('closing')
  const done=()=>{
    if(dialog===sheet)approachStudy.disconnect()
    dialog.close()
    dialog.classList.remove('plan-ready')
    if(dialog===sheet)sheet.inert=true
    if(dialog===sheet&&!dialog.classList.contains('detail')){
      sheetContent.replaceChildren()
      split.hidden=true
    }else if(dialog!==sheet)dialog.replaceChildren()
    dialog.classList.remove('closing')
    gsap.set(dialog,{clearProps:'opacity,transform'})
    syncFilm()
  }
  gsap.killTweensOf(dialog)
  if(quiet)done()
  else {
    const details=dialog.classList.contains('detail')
    gsap.to(dialog,{opacity:0,...(details?{}:{y:8}),duration:.21,ease:'power2.inOut',onComplete:done})
  }
}
for(const d of $$('dialog')){
  d.oncancel=e=>{e.preventDefault();dismiss(d)}
  d.onclick=e=>{if(e.clientX<d.getBoundingClientRect().left)dismiss(d)}
}
const bar=(title,h)=>'<div class="bar">'+title+(h?like(h):'')+closeBtn+'</div>'
function savedPanel(){
  const list=homes.filter(h=>saved.has(h.id))
  panel(sheet,bar('Your shortlist')+'<div class="info"><h2>Saved homes</h2>'+list.map(h=>'<div class="savedItem">'+btn('open','<img alt="" src="'+safe(h.images[0])+'">'+safe(h.name)+'<br>'+money(h),'',h.id)+like(h)+'</div>').join('')+(list.length?'':'<p>Use the heart on a residence to save it here.</p>')+'<a class="under" href="#collection">Browse residences</a></div>','saved')
}
function controls(){return '<div class="row"><button class="circle" data-act="left" aria-label="Previous photo">'+icon('arrow','back')+'</button><span class="number" aria-live="polite"></span><button class="circle" data-act="right" aria-label="Next photo">'+icon('arrow')+'</button></div>'}
function photo(delta=0){
  picture=(picture+chosen.images.length+delta)%chosen.images.length
  for(const stage of [sheet.open&&sheet.classList.contains('detail')&&galleryStage,$('.stage',viewer)].filter(Boolean)){
    changePhoto(stage,chosen.images[picture],chosen.name+' view '+(picture+1),delta)
    $('.number',stage.parentElement).textContent=num(picture+1)+' / '+num(chosen.images.length)
    if(stage!==galleryStage)swipe(stage,photo)
  }
}
// Keep only one preview warm. A fast click always wins over queued work.
let preparedHome, preparation=0
function queueDetails(h){
  const ticket=++preparation
  const prepare=()=>{
    if(h&&ticket===preparation&&!sheet.open&&!viewer.open)prepareDetails(h)
  }
  if(window.requestIdleCallback)requestIdleCallback(prepare,{timeout:700})
  else setTimeout(prepare,120)
}
function prepareDetails(h){
  if(preparedHome===h&&sheet.classList.contains('detail')&&galleryStage.childElementCount===1&&
     galleryStage.firstElementChild.getAttribute('src')===h.images[0]&&!pending.has(galleryStage))return
  preparedHome=h
  sheet.className='detail'
  split.hidden=false
  sheetContent.innerHTML=bar('Residence',h)
  overview.innerHTML=`<p>${safe(h.location)}</p><h2>${safe(h.name)}</h2>
  <strong>${money(h)}</strong><div class="facts"><span>${h.beds} bedrooms</span><span>${h.baths} bathrooms</span><span>${h.area.toLocaleString('en-IN')} sq ft</span></div>
  <p>${safe(h.description)}</p>
  ${btn('book','Request a viewing '+more,'primary',h.id)}<br>
  ${btn('film',icon('play')+' Play film','under',h.id)}
  `
  pending.delete(galleryStage)
  const first=photograph(h.images[0],h.name+' view 1')
  first.decode().catch(()=>{})
  galleryStage.replaceChildren(first)
  $('.number',gallery).textContent='01 / '+num(h.images.length)
}
function detail(h){
  preparation++
  chosen=h;picture=0
  prepareDetails(h)
  panel(sheet,null,'detail')
}
function film(h){
  if(!h.film){chosen=h;picture=0;expand();return}
  panel(viewer,closeBtn+'<video playsinline autoplay controls aria-label="'+safe(h.name)+' silent photo film" poster="'+safe(h.images[0])+'" src="/media/film'+h.film+'.mp4"></video>')
  $('video',viewer).onerror=()=>{chosen=h;picture=0;expand()}
}
function expand(){panel(viewer,closeBtn+'<div class="stage"></div>'+controls());photo()}
function book(h){
  const min=new Date(Date.now()+86400000+19800000).toISOString().slice(0,10)
  panel(booking,bar('Aangan')+`<form id="request">
    <h2>Private viewing</h2>
    <p>Portfolio demo with fictional guests only. Requests stay on the demo server for 30 days. No messages are sent. <a href="/privacy" target="_blank" rel="noopener"><u>Privacy &amp; terms</u></a></p>
    <label>Residence<select name="homeId">${homes.map(x=>'<option value="'+safe(x.id)+'" '+(x===h?'selected':'')+'>'+safe(x.name)+'</option>').join('')}</select></label>
    <label>Demo guest<select name="name"><option>Demo Guest</option><option>Sample Visitor</option><option>Portfolio Guest</option></select></label>
    <label>Preferred date<input type="date" required name="date" min="${min}"></label>
    <label>Time in India<select name="time"><option value="10:00">10 am</option><option value="13:00">1 pm</option><option value="16:00">4 pm</option></select></label>
    <label><span id="question">Loading check…</span><input inputmode="numeric" autocomplete="off" required maxlength="2" name="answer" pattern="[0-9]{1,2}"></label>
    <div role="alert" class="error"></div><button class="primary" disabled>Request viewing ${more}</button></form>`)
  const form=$('#request'), submit=$('button',form)
  let challenge
  async function refresh(){
    challenge=null
    submit.disabled=true
    form.elements.answer.value=''
    try {
      const response=await fetch('/api/challenge',{method:'POST'})
      const result=await response.json()
      if(!response.ok)throw Error(result.error)
      challenge=result.id
      $('#question',form).textContent=result.question
      submit.textContent='Request viewing'
      form.elements.answer.required=true
    }catch(err){
      $('.error',form).textContent=err.message
      form.elements.answer.required=false
      submit.textContent='Reload check'
    }finally{submit.disabled=false}
  }
  refresh()
  form.onsubmit=async e=>{
    e.preventDefault()
    if(!challenge)return refresh()
    const data={...Object.fromEntries(new FormData(form)),challenge}
    submit.disabled=true;submit.textContent='Saving…'
    try{
      const response=await fetch('/api/viewings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
      const result=await response.json()
      if(!response.ok)throw Error(result.error||'Check the details and try again.')
      if(!form.isConnected)return
      panel(booking,bar('Aangan')+'<div class="info"><h2>Request saved</h2><p>'+safe(home(data.homeId).name)+' on '+safe(new Date(data.date+'T12:00').toLocaleDateString('en-IN',{dateStyle:'long'}))+' at '+safe(data.time)+' IST.</p><p>This demo request is available in Management. No appointment has been confirmed.</p><p>Request reference<br>'+safe(result.id)+'</p>'+btn('close','Done','primary')+'</div>')
    }catch(err){
      $('.error',form).textContent=err instanceof TypeError?'Connection lost. Reconnect and try again.':err.message
      if(form.isConnected)await refresh()
    }
  }
}
document.addEventListener('click',e=>{
  const a=e.target.closest('a'), b=e.target.closest('button[data-act]')
  if(a?.closest('dialog'))dismiss(a.closest('dialog'))
  if(!b)return
  const h=home(b.dataset.id)||homes[current]
  const actions={
    watch:()=>film(screening),screen:()=>screenFilm(h),
    floor:()=>{
      detail(h)
      sheet.classList.add('plan-ready')
      const section=$('.info section',split)
      let position=0
      for(let node=section;node&&node!==sheet;node=node.offsetParent)position+=node.offsetTop
      sheet.scrollTop=position-76
    },
    pause:()=>{
      paused=!paused
      b.innerHTML=paused?icon('play'):'<svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14"/></svg>'
      b.setAttribute('aria-label',paused?'Resume preview':'Pause preview')
      syncFilm()
    },
    prev:()=>showCover(-1),next:()=>showCover(1),left:()=>photo(-1),right:()=>photo(1),
    saved:savedPanel,open:()=>detail(h),film:()=>film(h),expand,book:()=>book(h),
    close:()=>dismiss(b.closest('dialog')),
    like:()=>{
      saved.has(h.id)?saved.delete(h.id):saved.add(h.id)
      try{localStorage.setItem('aangan',JSON.stringify([...saved]))}catch{}
      saveUI()
      if(!quiet)gsap.fromTo($('svg',b),{scale:1},{scale:1.1,duration:.12,yoyo:true,repeat:1,overwrite:true,clearProps:'transform'})
      if(sheet.classList.contains('saved')&&sheet.open)savedPanel()
    },
    menu:()=>panel(sheet,bar('Aangan')+'<div class="menu"><a href="#collection">Residences</a><a href="#cinema">House films</a><a href="#places">Locations</a>'+btn('saved','Saved homes')+btn('about','About')+'<a href="#visit">Private viewing</a><a class="under" href="/admin">Management</a></div>'),
    about:()=>panel(sheet,bar('About')+'<div class="menu"><h2>Aangan</h2><p>Aangan means courtyard. This collection looks at how Indian homes open to the outdoors, from a shaded garden in Alibaug to poolside terraces in Goa.</p><p>This independent portfolio demo uses fictional homes and sample prices. Unsplash photographs illustrate the settings. The films are silent photo sequences and the floor studies are conceptual.</p><a href="#collection" class="under">Browse residences</a></div>'),
    motion:()=>{quiet=!quiet;motion();try{localStorage.setItem('motion',quiet?'off':'on')}catch{}},
    retry:()=>location.reload()
  }
  actions[b.dataset.act]?.()
})
document.addEventListener('keydown',e=>{
  if(!['ArrowLeft','ArrowRight'].includes(e.key)||/INPUT|SELECT|VIDEO/.test(e.target.tagName)||booking.open||$('video',viewer))return
  const d=e.key==='ArrowRight'?1:-1
  if(viewer.open||sheet.open&&sheet.classList.contains('detail'))photo(d)
  else if(!sheet.open&&scrollY<innerHeight*.65)showCover(d)
})
async function loadHomes(){
  const enable=on=>$$('[data-act="open"],[data-act="book"],[data-act="film"],[data-act="next"],[data-act="prev"]').forEach(el=>el.disabled=!on)
  enable(false)
  try{
    let page=1
    do{
      const r=await fetch('/api/homes?page='+page,{cache:'no-store'})
      if(!r.ok)throw Error('load')
      homes.push(...await r.json())
      page=Number(r.headers.get('X-Next-Page'))
    }while(page)
    for(const h of homes){
      if(h.film&&saved.delete(String(h.film)))saved.add(h.id)
    }
    try{localStorage.setItem('aangan',JSON.stringify([...saved]))}catch{}
    if(!homes.length)throw Error('empty')
    showCover();areas();render();enable(true)
    // Headings enter once. Large photos remain still while the page moves.
    for(const title of $$('#collection h2,#cinema h2,#places h2,#visit h2')){
      ScrollTrigger.create({trigger:title,start:'top 96%',once:true,onEnter:()=>rise(title,.42,8)})
    }
    ScrollTrigger.refresh()

  }catch(err){
    $('#homeName').textContent=err.message==='empty'?'No homes available':'Collection unavailable'
    $('#location').textContent='Private homes in India'
    $('#status').innerHTML='No residences available. '+btn('retry','Try again','under')
    journey.classList.add('unavailable')
    measure()
    $('#cover').replaceChildren()
    $('#cinema').hidden=true
    $('#places').hidden=true
  }
}
loadHomes()

