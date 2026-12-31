// Standard MIDI format 0/1, PPQ timing. Parse notes and tempo; ignore instrument and controller automation intentionally.
(function(root){
function parseMidi(buf){
const v=new DataView(buf),len=v.byteLength;let p=0;
const need=n=>{if(p+n>len)throw Error('Truncated MIDI file')};
const u8=()=>{need(1);return v.getUint8(p++)},u16=()=>{need(2);let n=v.getUint16(p);p+=2;return n},u32=()=>{need(4);let n=v.getUint32(p);p+=4;return n},tag=()=>String.fromCharCode(u8(),u8(),u8(),u8());
function vlq(end){let n=0;for(let j=0;j<4;j++){if(p>=end)throw Error('Truncated MIDI event');let b=u8();n=(n<<7)|(b&127);if(!(b&128))return n}throw Error('Invalid MIDI delta')}
if(tag()!=='MThd')throw Error('Not a Standard MIDI File');const head=u32();if(head<6||8+head>len)throw Error('Invalid MIDI header');const format=u16(),tracks=u16(),division=u16();if(format>1||division&32768||!division)throw Error('Only MIDI format 0/1 with PPQ timing is supported');p=8+head;
let events=[],maxTick=0,order=0;for(let k=0;k<tracks;k++){if(tag()!=='MTrk')throw Error('Missing MIDI track');const size=u32(),end=p+size;if(end>len)throw Error('Truncated MIDI track');let tick=0,running=0;while(p<end){tick+=vlq(end);if(p>=end)throw Error('Truncated MIDI status');let s=u8();if(s<128){if(!running)throw Error('Invalid running status');p--;s=running}else if(s<240)running=s;else running=0;
if(s===255){if(p>=end)throw Error('Truncated MIDI meta');const type=u8(),n=vlq(end);if(p+n>end)throw Error('Invalid MIDI meta');if(type===81&&n===3){const tempo=v.getUint8(p)*65536+v.getUint8(p+1)*256+v.getUint8(p+2);if(tempo>0)events.push({tick,tempo,order:order++})}p+=n;if(type===47)break;
}else if(s===240||s===247){const n=vlq(end);if(p+n>end)throw Error('Truncated SysEx');p+=n;
}else if(s>=128&&s<240){const type=s>>4,ch=s&15,n=type===12||type===13?1:2;if(p+n>end)throw Error('Truncated MIDI channel event');const a=u8(),b=n===2?u8():0;if(a>127||b>127)throw Error('Invalid MIDI data');if(type===8||type===9)events.push({tick,note:a,velocity:b,on:type===9&&b>0,ch,order:order++});
}else throw Error('Unsupported MIDI event');
}maxTick=Math.max(maxTick,tick);p=end}
events.sort((a,b)=>a.tick-b.tick||a.order-b.order);let tempo=500000,last=0,time=0,notes=[];for(const e of events){time+=(e.tick-last)*tempo/division/1e6;last=e.tick;if(e.tempo)tempo=e.tempo;else notes.push({...e,time})}time+=(maxTick-last)*tempo/division/1e6;return {events:notes,duration:time,format,tracks,division}
}
root.parseMidi=parseMidi;if(typeof module!=='undefined')module.exports={parseMidi};
})(typeof window!=='undefined'?window:globalThis);
