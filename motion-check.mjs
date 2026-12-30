import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
const root='.impeccable/review/'
await mkdir(root,{recursive:true})
const browser=await chromium.launch({channel:'chrome'})
try{
await Promise.all([[774,686],[390,844],[1440,900]].map(async ([width,height])=>{
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'no-preference'})
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const shot=label=>page.screenshot({path:root+width+'-'+label+'.jpg',quality:85})
 await page.goto('http://127.0.0.1:4545/')
 await page.locator('.card').first().waitFor()
 await page.waitForTimeout(1900)
 await shot('start')
 const transform=()=>page.locator('#cover img').last().evaluate(el=>getComputedStyle(el).transform)
 const t=await transform()
 await page.waitForTimeout(600)
 assert.notEqual(t,await transform())
 await page.waitForFunction(()=>document.querySelector('#timeline').dataset.shot==='02',null,{timeout:8000})
 await page.waitForTimeout(1200)
 await shot('cut')
 for(const n of [25,45,66,98]){
   await page.evaluate(n=>scrollTo({top:(document.querySelector('#journey').offsetHeight-document.querySelector('#top').offsetHeight)*n/100,behavior:'instant'}),n)
   await page.waitForTimeout(480)
   const geometry=await page.evaluate(()=>{
     const door=document.querySelector('.door').getBoundingClientRect()
     const photo=document.querySelector('.room').getBoundingClientRect()
     const hero=document.querySelector('#top').getBoundingClientRect()
     return {openness:door.width/hero.width,photoWidth:photo.width/hero.width,
       photoHeight:photo.height/hero.height,caption:Number(getComputedStyle(document.querySelector('.invitation')).opacity)}
   })
   assert(Math.abs(geometry.photoWidth-1)<.01 && Math.abs(geometry.photoHeight-1)<.01,'Interior must stay undistorted')
   if(n===45)assert(geometry.openness<.7 && geometry.caption>.95,'Arch is framed at mid-scroll')
   if(n===98)assert(geometry.openness>=1,'Arch fills the window')
   await shot(n)
 }
 await page.locator('[data-act=floor]').click({timeout:3000})
 await page.waitForTimeout(1150)
 await shot('floor')
 assert(await page.locator('iframe').evaluate(el=>el.getBoundingClientRect().top<innerHeight-180))
 await page.keyboard.press('Escape')
 await page.waitForTimeout(500)
 await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}))
 await page.locator('#motion').click()
 await page.waitForTimeout(200)
 assert(await page.locator('html').evaluate(e=>e.classList.contains('quiet')))
 assert.equal(await page.locator('#journey').evaluate(e=>e.offsetHeight),height)
 const still=await transform()
 await page.waitForTimeout(320)
 assert.equal(await transform(),still,'Motion paused')
 await page.locator('#motion').click()
 await page.waitForTimeout(750)
 await shot('restart')
 if(width===774){
   await page.locator('.scroll').click()
   await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.interior')).opacity)>.96,null,{timeout:3000})
   await page.locator('#places').evaluate(el=>el.scrollIntoView({behavior:'instant'}))
   await page.mouse.move(0,0)
   const first=await page.locator('.area.viewing').textContent()
   await page.waitForFunction(first=>document.querySelector('.area.viewing').textContent!==first,first,{timeout:6000})
   await page.waitForTimeout(950)
   await shot('places')
 }
 assert.deepEqual(errors,[])
 console.log(width,'cover, auto-cut, doorway, floor plan and motion toggle OK')
 await page.close()
}))
}finally{await browser.close()}
