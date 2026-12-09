import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeQr,qrPath,qrVersionFor,QR_MAX_VERSION} from '../lib/qr.ts';

// Whole symbols produced by an independent encoder (OpenCV's QRCodeEncoder, byte mode, same level), rows as hex with
// the last nibble padded. The encoder here picks the same mask by itself, so every module must match.
const reference=[
 {text:"CampusCare",level:'M',mask:2,size:21,rows:'fe63f8 822208 ba92e8 baa2e8 babae8 82aa08 feabf8 009800 be4be0 54e9a8 87d470 2d84f8 db9700 00b940 fe0a70 82fce8 bacb48 bacca0 baf420 826060 fe9050'},
 {text:"https://campuscare-dln.pages.dev/?at=bsn-block-third-floor-room-301-charles-babbage-lab-von-neumann-lab-000000",level:'M',mask:2,size:45,rows:'fe11d247cbf8 823855b05208 baab588bd2e8 bab56ec41ae8 bad30f863ae8 82f148d84208 feaaaaaaabf8 00d618dcd000 be36df8623e0 8001a5c798f8 ef75d0a86f10 4d3b8192a5a0 175c76ab6008 3c0e825bd848 dbac2fadf770 10a892dbc8a8 3b416d650518 a5de145f1968 9af549b13370 1c248079d6f8 7ff5afa40fd8 58ad18f218f8 da9d2a987ab0 589368fbc8f0 1fb43f911fd0 0de37fc70248 0e622b217c50 e432ebd2b328 b309001302d8 d1c38f121a48 1b4cf4b5e170 950c5f5bd330 c227bc476fd8 853a3f1e1c68 0a6eec346c70 7828899ddaf8 9bcc3fc66f98 00afb89758e8 fe109ac5fab0 82a118fab8e0 ba8ecfa71fd0 baf87d9e06c8 ba951931ad50 8262a86ac4e0 fed6b3d37310'}
];
const unpack=(row,size)=>[...row].flatMap(h=>parseInt(h,16).toString(2).padStart(4,'0').split('')).slice(0,size).map(b=>b==='1');
// ISO/IEC 18004 format strings, most significant bit first, for each level and mask 0 to 7.
const FORMAT={L:['111011111000100','111001011110011','111110110101010','111100010011101','110011000101111','110001100011000','110110001000001','110100101110110'],
 M:['101010000010010','101000100100101','101111001111100','101101101001011','100010111111001','100000011001110','100111110010111','100101010100000'],
 Q:['011010101011111','011000001101000','011111100110001','011101000000110','010010010110100','010000110000011','010111011011010','010101111101101'],
 H:['001011010001001','001001110111110','001110011100111','001100111010000','000011101100010','000001001010101','000110100001100','000100000111011']};
const VERSION={7:'000111110010010100',8:'001000010110111100',9:'001001101010011001',10:'001010010011010011'};
const link='https://campuscare-dln.pages.dev/?at=9f1c2a7e-4b5d-4c3e-8f21-0a1b2c3d4e5f';
const bitString=bits=>bits.map(b=>b?'1':'0').reverse().join('');
function formatCopies({modules:m,size}){
 const first=[...[0,1,2,3,4,5].map(i=>m[i][8]),m[7][8],m[8][8],m[8][7],...[9,10,11,12,13,14].map(i=>m[8][14-i])];
 const second=[...[0,1,2,3,4,5,6,7].map(i=>m[8][size-1-i]),...[8,9,10,11,12,13,14].map(i=>m[size-15+i][8])];
 return [bitString(first),bitString(second)];
}

test('matches an independent encoder module for module, mask included',()=>{
 for(const r of reference){const code=encodeQr(r.text,{level:r.level,boost:false});
  assert.equal(code.size,r.size);assert.equal(code.mask,r.mask);
  assert.deepEqual(code.modules,r.rows.split(' ').map(row=>unpack(row,r.size)),r.text);}
});

test('both format copies carry the standard string for every level and mask',()=>{
 for(const level of ['L','M','Q','H'])for(let mask=0;mask<8;mask++){const code=encodeQr(link,{level,boost:false,mask});
  const [first,second]=formatCopies(code);assert.equal(first,FORMAT[level][mask],`${level} mask ${mask}`);assert.equal(second,first);
  assert.equal(code.modules[code.size-8][8],true,'dark module');}
});

test('each of the eight masks is the standard pattern over the same data',()=>{
 const masks=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,x=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
 // Version 1: finders, separators and format areas fill three 9 × 8 corners; the timing lines are row and column 6.
 const size=21,fixed=(x,y)=>x===6||y===6||x<9&&y<9||x<9&&y>=size-8||x>=size-8&&y<9;
 const data=mask=>encodeQr('CampusCare',{level:'M',boost:false,mask}).modules.map((row,y)=>row.map((dark,x)=>fixed(x,y)?null:dark!==masks[mask](x,y)));
 const reference=data(2);for(let mask=0;mask<8;mask++)assert.deepEqual(data(mask),reference,`mask ${mask}`);
});

test('versions 7 to 10 carry the standard version blocks',()=>{
 for(const [version,expected] of Object.entries(VERSION)){
  const bytes=[0,14,26,42,62,84,106,122,152,180,213][Number(version)],code=encodeQr('x'.repeat(bytes),{level:'M',boost:false});
  assert.equal(code.version,Number(version));const s=code.size,bits=[],turned=[];
  for(let i=0;i<18;i++){bits.push(code.modules[Math.floor(i/3)][s-11+i%3]);turned.push(code.modules[s-11+i%3][Math.floor(i/3)]);}
  assert.equal(bitString(bits),expected);assert.equal(bitString(turned),expected);
 }
});

test('picks the smallest version for the byte count, and refuses text past version 10',()=>{
 const limits=[14,26,42,62,84,106,122,152,180,213];
 limits.forEach((max,i)=>{assert.equal(qrVersionFor(max,'M'),i+1);assert.equal(qrVersionFor(max+1,'M'),i===limits.length-1?0:i+2);});
 assert.equal(QR_MAX_VERSION,10);
 assert.throws(()=>encodeQr('x'.repeat(214),{level:'M',boost:false}),/too long/);
 assert.equal(encodeQr('é').version,1,'UTF-8 is counted in bytes');
});

test('a room link is a version 5 symbol, and boosting raises the level only within the same version',()=>{
 const code=encodeQr(link);assert.equal(code.version,5);assert.equal(code.size,37);assert.equal(code.level,'M');
 const short=encodeQr('BSN 301');assert.equal(short.version,1);assert.equal(short.level,'H');
 assert.equal(encodeQr('BSN 301',{boost:false}).level,'M');
 assert.throws(()=>encodeQr(link,{mask:8}),/mask/);
});

test('finders, separators and timing lines sit where readers look for them',()=>{
 const {modules:m,size}=encodeQr(link);
 for(const [x0,y0] of [[0,0],[size-7,0],[0,size-7]])for(let dy=0;dy<7;dy++)for(let dx=0;dx<7;dx++){
  const ring=Math.max(Math.abs(dx-3),Math.abs(dy-3));assert.equal(m[y0+dy][x0+dx],ring!==2,`finder at ${x0},${y0}`);}
 for(let i=0;i<8;i++){assert.equal(m[7][i],false);assert.equal(m[i][7],false);assert.equal(m[7][size-1-i],false);assert.equal(m[size-1-i][7],false);}
 for(let i=8;i<size-8;i++){assert.equal(m[6][i],i%2===0);assert.equal(m[i][6],i%2===0);}
});

test('the SVG path draws exactly the dark modules inside the quiet zone',()=>{
 const code=encodeQr(link),d=qrPath(code,4);let area=0;
 for(const [,x,y,w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)){area+=Number(w);for(let k=0;k<Number(w);k++)assert.equal(code.modules[Number(y)-4][Number(x)-4+k],true);}
 assert.equal(area,code.modules.flat().filter(Boolean).length);
});
