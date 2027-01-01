const db=supabase.createClient('https://jynnylesdvtlsrnxsioo.supabase.co','sb_publishable_T5YhNVGEJ4I0NBzGPANdDg_Sh_be6BO');
const $=id=>document.getElementById(id),TZ={timeZone:'Africa/Lagos'};
const esc=s=>String(s??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const time=v=>v?new Date(v).toLocaleTimeString('en-NG',{...TZ,hour:'2-digit',minute:'2-digit'}):'-';
const today=()=>new Date().toLocaleDateString('en-CA',TZ);
let face=null,rows=[],busy=false,ready;

setTimeout(()=>{$('splash').style.opacity=0;setTimeout(()=>$('splash').hidden=true,500)},3200);
setInterval(()=>{$('clock').textContent=new Date().toLocaleTimeString('en-US',{...TZ,hour:'2-digit',minute:'2-digit',second:'2-digit'});$('today').textContent=new Date().toLocaleDateString('en-GB',{...TZ,dateStyle:'medium'});$('weekday').textContent=new Date().toLocaleDateString('en-GB',{...TZ,weekday:'long'})},1000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js');

function models(){
  const u='https://cdn.jsdelivr.net/npm/@vladmandic/face-api@1.7.13/model/';
  return ready||=Promise.all(['tinyFaceDetector','faceLandmark68Net','faceRecognitionNet','ageGenderNet'].map(n=>faceapi.nets[n].loadFromUri(u))).catch(e=>{ready=null;throw e});
}
async function camera(v){v.hidden=false;v.srcObject=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'}});await v.play()}
function stop(v){v.srcObject?.getTracks().forEach(t=>t.stop());v.hidden=true}
// average of 3 good frames
async function readFace(v){
  const got=[];
  for(let i=0;i<40&&got.length<3;i++){
    const r=await faceapi.detectSingleFace(v,new faceapi.TinyFaceDetectorOptions()).withFaceLandmarks().withAgeAndGender().withFaceDescriptor();
    if(r)got.push(r);
    await new Promise(s=>setTimeout(s,200));
  }
  if(got.length<3)return null;
  return {data:Array.from(got[0].descriptor,(_,i)=>got.reduce((a,r)=>a+r.descriptor[i],0)/3),gender:got[2].gender==='male'?'Male':'Female'};
}
let audio;
// Gemini voice first, phone voice if it fails
async function voice(type,r,text){
  try{
    const {data,error}=await db.functions.invoke('speak',{body:{type,admission_number:r?.admission_number}});
    if(error||!data?.audio)throw error;
    let b=Uint8Array.from(atob(data.audio),c=>c.charCodeAt(0));
    if(String.fromCharCode(...b.slice(0,4))!=='RIFF'){
      const h=new DataView(new ArrayBuffer(44)),w=(o,t)=>[...t].forEach((c,i)=>h.setUint8(o+i,c.charCodeAt(0)));
      w(0,'RIFF');h.setUint32(4,36+b.length,true);w(8,'WAVEfmt ');h.setUint32(16,16,true);h.setUint16(20,1,true);h.setUint16(22,1,true);
      h.setUint32(24,24000,true);h.setUint32(28,48000,true);h.setUint16(32,2,true);h.setUint16(34,16,true);w(36,'data');h.setUint32(40,b.length,true);
      b=new Uint8Array(await new Blob([h,b]).arrayBuffer());
    }
    const src=audio.createBufferSource();src.buffer=await audio.decodeAudioData(b.buffer);src.connect(audio.destination);src.start();
  }catch(e){say(text,r?.gender)}
}
function say(text,gender){
  const u=new SpeechSynthesisUtterance(text),want=gender==='Male'?/\bmale|david|daniel|george/i:/female|zira|samantha|victoria/i;
  u.lang='en-GB';const v=speechSynthesis.getVoices().find(x=>x.lang.startsWith('en')&&want.test(x.name));if(v)u.voice=v;
  speechSynthesis.cancel();speechSynthesis.speak(u);
}
const show=(html,bad)=>{$('msg').innerHTML=html;$('result').classList.toggle('bad',!!bad);page('result')};
const fail=t=>show(`<div class="mark">!</div><h2>${t}</h2><p>Please try again or contact the admin.</p>`,true);
const where=()=>new Promise(res=>navigator.geolocation.getCurrentPosition(p=>res(p.coords),()=>res({}),{enableHighAccuracy:true,timeout:10000}));

let action='in';
const pick=a=>{action=a;$('inBtn').classList.toggle('on',a==='in');$('outBtn').classList.toggle('on',a==='out')};
$('inBtn').onclick=()=>pick('in');$('outBtn').onclick=()=>pick('out');
function outcome(r){
    const errs={not_found:'Sorry, no record found.',not_open:'Attendance is not open yet.',closed:'Attendance is closed.',not_work_day:'Today is not an attendance day.',outside:'You are not inside the college.',no_location:'Please turn on your location.',no_sign_in:'You did not sign in today.'};
    if(errs[r.result]){r.result==='not_found'?voice('not_found',null,'Sorry, there is no record of you in this system.'):say(errs[r.result]);return fail(errs[r.result])}
    const done=r.result==='already';
    show(`<div class="mark">✓</div><h2>${done?'Already Recorded':'Attendance Recorded!'}</h2><div class="info">${[['Name',r.name],['Adm. No',r.admission_number],['Department',r.department],['Date',r.day+', '+r.date],['Time in',time(r.time_in)],['Time out',time(r.time_out)]].map(x=>`<span>${x[0]}:</span><b>${esc(x[1])}</b>`).join('')}</div><h3 class="pill">Status: ${esc(r.status)}</h3><b>${action==='in'?'Welcome to ZACAST!':'Goodbye!'}</b>`);
    voice(done?'already':action,r,done?`${r.name}, you are already recorded.`:action==='in'?`Welcome, ${r.name}.`:`Goodbye, ${r.name}.`);
}
async function attend(){
  if(busy)return;busy=true;
  speechSynthesis.speak(new SpeechSynthesisUtterance(''));
  audio||=new AudioContext();audio.resume();
  try{
    page('scanPage');await camera($('cam'));await models();
    const [f,pos]=await Promise.all([readFace($('cam')),where()]);
    if(!f)return fail('No face seen. Use good light.');
    const {data:r,error}=await db.rpc('record_face',{p_face:f.data,p_action:action,p_lat:pos.latitude??null,p_lng:pos.longitude??null});
    if(error)throw error;
    outcome(r);
  }catch(e){console.error(e);fail('Something went wrong. Check camera and internet.')}
  finally{stop($('cam'));busy=false}
}
$('faceBtn').onclick=attend;

// fingerprint (WebAuthn): the phone checks the finger, the server checks the phone
async function fp(body){
  const {data,error}=await db.functions.invoke('fingerprint',{body});
  if(error||data.error)throw new Error(data?.error||'Fingerprint server not reached.');
  return data;
}
$('fpBtn').onclick=async()=>{
  if(busy)return;busy=true;
  audio||=new AudioContext();audio.resume();
  try{
    const {options,id}=await fp({step:'authOptions'});
    const response=await SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options});
    const pos=await where();
    outcome(await fp({step:'authVerify',id,response,action,lat:pos.latitude??null,lng:pos.longitude??null}));
  }catch(e){console.error(e);fail(e.name==='NotAllowedError'?'Fingerprint cancelled or not registered on this phone.':esc(e.message))}
  finally{busy=false}
};
$('fpReg').onclick=async()=>{
  const admission_number=prompt('Admission number')?.trim(),code=admission_number&&prompt('Code from admin')?.trim();
  if(!code)return;
  try{
    const {options,id}=await fp({step:'regOptions',admission_number,code});
    const response=await SimpleWebAuthnBrowser.startRegistration({optionsJSON:options});
    await fp({step:'regVerify',id,response});alert('Fingerprint registered on this phone.');
  }catch(e){alert(e.message)}
};

// admin
function page(p){
  ['home','scanPage','result','login','dash','reg','rec','set'].forEach(x=>$(x).hidden=x!==p);
  const a=['dash','reg','rec','set'].includes(p);$('nav').hidden=!a;if(!a)stop($('rcam'));
  document.querySelectorAll('[data-t]').forEach(b=>b.classList.toggle('on',b.dataset.t===p));scrollTo(0,0);
}
async function isAdmin(){const {data}=await db.auth.getSession();if(!data.session)return false;return (await db.rpc('is_admin')).data===true}
async function refreshBtn(){$('adminBtn').hidden=!await isAdmin()}
refreshBtn();
let taps=0;$('logo').onclick=()=>{if(++taps>=5){taps=0;page('login')}};
if(location.hash==='#admin')page('login');
document.querySelectorAll('.back').forEach(b=>b.onclick=()=>page('home'));
const must=({data,error})=>{if(error){alert(error.message);throw error}return data};
$('loginBtn').onclick=async()=>{
  must(await db.auth.signInWithPassword({email:$('em').value.trim(),password:$('pw').value}));
  $('pw').value='';
  if(!await isAdmin()){await db.auth.signOut();return alert('You are not an admin.')}
  refreshBtn();open_()
};
async function open_(){page('dash');$('day').value=today();await Promise.all([records(),students(),settings()])}
$('adminBtn').onclick=open_;
$('logout').onclick=async()=>{await db.auth.signOut();refreshBtn();page('home')};
document.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>b.dataset.t==='dash'?open_():page(b.dataset.t));
document.querySelectorAll('.adm').forEach(b=>b.onclick=open_);
async function records(){
  const s=must(await db.from('students').select('id,full_name,admission_number,department').eq('active',true).order('full_name'));
  const a=must(await db.from('attendance').select('*').eq('date',$('day').value));
  rows=s.map(x=>{const r=a.find(y=>y.student_id===x.id)||{};return [x.full_name,x.admission_number,x.department,$('day').value,new Date($('day').value).toLocaleDateString('en-GB',{weekday:'long'}),time(r.time_in),time(r.time_out),r.status||'Absent',r.method_in||'-']});
  const n=t=>rows.filter(r=>r[7]===t).length;
  if($('day').value===today()){
    $('counts').innerHTML=[['Total',rows.length,'var(--g)'],['Early',n('Early'),'#12a321'],['Late',n('Late'),'#b96f00'],['Absent',n('Absent'),'var(--r)']].map(x=>`<div class="stat" style="background:${x[2]}">${x[0]}<b>${x[1]}</b></div>`).join('');
    $('recent').innerHTML=a.sort((x,y)=>y.time_in.localeCompare(x.time_in)).slice(0,5).map(y=>`<div class="item"><span>${esc(s.find(x=>x.id===y.student_id)?.full_name)}</span><span>${time(y.time_in)}</span></div>`).join('')||'No attendance yet today.';
  }
  draw();
}
const head=['Name','Number','Department','Date','Day','In','Out','Status','Method'];
function draw(){const q=$('find').value.toLowerCase();$('recT').innerHTML=rows.filter(r=>(r[0]+r[1]).toLowerCase().includes(q)).map(r=>`<div class="item"><span><b>${esc(r[0])}</b><br>${esc(r[1])}</span><span>${r[5]} to ${r[6]}<br><span class="tag ${r[7]}">${r[7]}</span></span></div>`).join('')||'No students found.'}
$('day').onchange=records;$('find').oninput=draw;
$('csv').onclick=()=>{
  const cell=c=>`"${String(c).replace(/^[=+\-@](?=.)/,"'$&").replace(/"/g,'""')}"`;
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+[head,...rows].map(r=>r.map(cell).join(',')).join('\n')],{type:'text/csv'}));a.download=`attendance-${$('day').value}.csv`;a.click();
};

async function students(){
  const d=must(await db.from('departments').select('name').order('name'));
  $('deps').textContent=d.map(x=>x.name).join(', ');
  $('dep').innerHTML=d.map(x=>`<option>${esc(x.name)}</option>`).join('');
  const s=must(await db.from('students').select('id,full_name,admission_number,active').order('full_name'));
  $('stuT').innerHTML=s.map(x=>`<tr><td>${esc(x.full_name)}<br>${esc(x.admission_number)}</td><td><button data-id="${x.id}" data-a="${x.active}">${x.active?'Disable':'Enable'}</button> <button data-id="${x.id}" data-del="1">Delete</button> <button data-id="${x.id}" data-fp="1">Fingerprint code</button></td></tr>`).join('');
}
$('stuT').onclick=async e=>{
  const {id,a,del}=e.target.dataset;if(!id)return;
  if(e.target.dataset.fp){try{const {code}=await fp({step:'code',student_id:id});alert('Code: '+code+'\nValid for 30 minutes. The student enters it on their own phone.')}catch(x){alert(x.message)}return}
  if(del){if(!confirm('Delete this student and all attendance?'))return;must(await db.from('students').delete().eq('id',id))}
  else must(await db.from('students').update({active:a!=='true'}).eq('id',id));
  students();records();
};
$('addDep').onclick=async()=>{const name=$('newDep').value.trim();if(!name)return;must(await db.from('departments').insert({name}));$('newDep').value='';students()};
$('scan').onclick=async()=>{
  $('scan').disabled=true;face=null;$('scan').textContent='Look at the camera…';
  try{await camera($('rcam'));await models();face=await readFace($('rcam'));if(face)$('sex').value=face.gender}
  catch(e){console.error(e)}
  stop($('rcam'));$('scan').disabled=false;$('scan').textContent=face?'Face captured. Capture again':'Failed. Capture again';
};
$('save').onclick=async()=>{
  const v={admission_number:$('adm').value.trim(),full_name:$('nm').value.trim(),department:$('dep').value,level:$('lvl').value.trim(),phone:$('ph').value.trim(),gender:$('sex').value,consent:$('ok').checked};
  if(!v.admission_number||!v.full_name||!v.gender||!face||!v.consent)return alert('Fill number, name and gender, scan the face and tick the consent box.');
  must(await db.from('students').upsert({...v,face_data:face.data},{onConflict:'admission_number'}));
  alert('Saved');lastAdm=v.admission_number;face=null;['adm','nm','lvl','ph','sex'].forEach(i=>$(i).value='');$('ok').checked=false;$('scan').textContent='Capture Face';students();records();
};

const keys=['start_time','late_time','closing_time','radius_m'];
async function settings(){
  const s=must(await db.from('settings').select('*').single());keys.forEach(k=>$(k).value=String(s[k]).slice(0,k==='radius_m'?9:5));
  $('lat').value=s.latitude??'';$('lng').value=s.longitude??'';$('loc').textContent=s.latitude==null?'Location check is off.':'Location check is on.';
}
$('gps').onclick=async()=>{const p=await where();if(!p.latitude)return alert('Turn on location.');$('lat').value=p.latitude;$('lng').value=p.longitude;$('loc').textContent='Location captured. Press Save.'};
$('noloc').onclick=()=>{$('lat').value=$('lng').value='';$('loc').textContent='Press Save to turn it off.'};
$('saveSet').onclick=async()=>{
  const a=$('lat').value,o=$('lng').value;
  if(!a!==!o||Math.abs(a)>90||Math.abs(o)>180)return alert('Enter a correct latitude and longitude.');
  must(await db.from('settings').update({...Object.fromEntries(keys.map(k=>[k,$(k).value])),latitude:a?+a:null,longitude:o?+o:null}).eq('id',1));alert('Saved');settings();
};

let lastAdm='';
$('filter').onclick=records;
$('capFp').onclick=async()=>{
  const number=$('adm').value.trim()||lastAdm;
  if(!number)return alert('Register the student first.');
  const {data}=await db.from('students').select('id').eq('admission_number',number).maybeSingle();
  if(!data)return alert('Register the student first.');
  try{const {code}=await fp({step:'code',student_id:data.id});alert('Admission number: '+number+'\nCode: '+code+'\nThe student enters these on their own phone.')}catch(e){alert(e.message)}
};
