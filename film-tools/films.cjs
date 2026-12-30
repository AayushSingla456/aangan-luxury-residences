'use strict';
const fs = require('node:fs');
const {spawn,execFileSync} = require('node:child_process');
const {once} = require('node:events');
const assert = require('node:assert/strict');
process.chdir(__dirname);

const ffmpeg = 'node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe';
const probe = 'node_modules/@ffprobe-installer/win32-x64/ffprobe.exe';
const fps = 30, length = 132, fade = 24, stride = length-fade;
// Photo number, zoom from/to, then centre X from/to and centre Y from/to.
// Centres are fractions of the original still, before cropping.
const films = [
  [
    [29, 1.014,1.098, .500,.515, .508,.530],
    [28, 1.065,1.039, .490,.504, .515,.573],
    [16, 1.110,1.085, .465,.526, .550,.550],
    [ 3, 1.103,1.075, .469,.527, .537,.524],
    [15, 1.018,1.078, .501,.493, .546,.549],
    [ 9, 1.101,1.010, .510,.500, .537,.523],
  ], [
    [10, 1.005,1.069, .500,.489, .472,.501],
    [ 1, 1.091,1.107, .467,.528, .548,.540],
    [23, 1.085,1.031, .528,.494, .600,.556],
    [26, 1.080,1.009, .483,.500, .555,.537],
  ], [
    [17, 1.014,1.090, .500,.484, .552,.577],
    [ 6, 1.094,1.086, .471,.532, .552,.576],
    [22, 1.010,1.066, .487,.518, .503,.526],
    [24, 1.098,1.012, .529,.503, .560,.538],
  ], [
    [ 2, 1.009,1.084, .500,.511, .570,.565],
    [ 8, 1.082,1.102, .529,.472, .562,.576],
    [21, 1.060,1.016, .482,.498, .576,.633],
    [ 4, 1.088,1.004, .475,.500, .549,.513],
  ],
];
const file = n => '../media/film'+n+'.mp4';
function verify(path, shots) {
  const frames = shots.length*stride+fade;
  const {streams,format} = JSON.parse(execFileSync(probe,[
    '-v','error','-count_frames','-show_streams','-show_format','-of','json',path
  ]));
  assert.equal(streams.length,1);
  const [v] = streams;
  for (const [key,value] of Object.entries({
    codec_type:'video',codec_name:'h264',pix_fmt:'yuv420p',width:1280,height:720,
    color_space:'bt709',avg_frame_rate:fps+'/1',nb_read_frames:String(frames),
    sample_aspect_ratio:'1:1'
  })) assert.equal(v[key],value,key);
  assert(Math.abs(+format.duration-frames/fps)<.002);
  const data = fs.readFileSync(path);
  const boxes = [];
  for(let p=0; p<data.length;) {
    const size=data.readUInt32BE(p);
    assert(size>=8 && p+size<=data.length);
    boxes.push(data.toString('ascii',p+4,p+8));
    p+=size;
  }
  assert(boxes.includes('moov') && boxes.indexOf('moov')<boxes.indexOf('mdat'));
  const times = execFileSync(probe,['-v','error','-show_entries','packet=pts_time',
    '-of','csv=p=0',path],{encoding:'utf8'}).trim().split(/\s+/).map(Number).sort((a,b)=>a-b);
  assert.equal(times.length,frames);
  assert(times.every((t,i)=>Math.abs(t-i/fps)<.00001));
  console.log(path,frames+' frames',format.duration+' s',data.length+' bytes',boxes.join(' '));
}

async function render(n,shots) {
  const tmp='film'+n+'.mp4';
  const encoder = spawn(ffmpeg,[
    '-hide_banner','-loglevel','error','-y','-f','rawvideo','-pixel_format','rgb0',
    '-video_size','1280x720','-framerate',String(fps),'-i','pipe:0',
    '-an','-sn','-dn','-map_metadata','-1',
    '-vf','scale=1280:720:out_color_matrix=bt709:out_range=tv:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p,setsar=1',
    '-c:v','libx264','-preset','slow','-threads','5','-crf','16','-profile:v','high',
    '-pix_fmt','yuv420p','-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709',
    '-g','60','-movflags','+faststart',tmp
  ],{stdio:['pipe','ignore','inherit']});
  const camera=spawn('./track.exe',[String(length),String(fade)],{stdio:['pipe','pipe','inherit']});
  const done = Promise.all([once(camera,'close'),once(encoder,'close')]);
  camera.stdout.pipe(encoder.stdin);
  camera.stdin.end(shots.map(s=>s.join(' ')).join('\n')+'\n');
  for(const [code] of await done) assert.equal(code,0);
  verify(tmp,shots);
  fs.renameSync(tmp,file(n));
}

(async()=>{
  const [mode,...selection] = process.argv.slice(2);
  assert(['render','verify'].includes(mode));
  if (mode==='render') {
    fs.mkdirSync('.cache',{recursive:true});
    const temp=__dirname+'\\.cache';
    execFileSync('g++',['-std=c++17','-O3','-ffast-math','-march=native','-fopenmp',
      '-static','track.cpp','-lgdiplus','-o','track.exe'],
      {stdio:'inherit',env:{...process.env,TMP:temp,TEMP:temp}});
  }
  for(const n of selection.length ? selection.map(Number) : [1,2,3,4]) {
    const shots=films[n-1];
    assert(shots);
    if(mode==='render') await render(n,shots);
    else verify(file(n),shots);
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
