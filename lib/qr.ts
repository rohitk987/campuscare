/**
 * Dependency-free QR code encoder for the printed room labels (ISO/IEC 18004 model 2): byte mode, versions 1 to 10,
 * error correction L, M, Q or H, and the mask with the lowest standard penalty. Version 10 holds 213 bytes at level M;
 * a CampusCare room link is about 75. The tables below cover versions 1 to 10 only.
 */
export type QrLevel='L'|'M'|'Q'|'H';
export type QrCode={version:number;size:number;level:QrLevel;mask:number;modules:boolean[][]};
export type QrOptions={level?:QrLevel;boost?:boolean;mask?:number};

export const QR_MAX_VERSION=10;
const LEVELS:QrLevel[]=['L','M','Q','H'];
const FORMAT_BITS:Record<QrLevel,number>={L:1,M:0,Q:3,H:2};
// Error-correction codewords per block, and the number of blocks, for versions 1 to 10 (index 0 is version 1).
const ECC_PER_BLOCK:Record<QrLevel,number[]>={L:[7,10,15,20,26,18,20,24,30,18],M:[10,16,26,18,24,16,18,22,22,26],Q:[13,22,18,26,18,24,18,22,20,24],H:[17,28,22,16,22,28,26,26,24,28]};
const BLOCKS:Record<QrLevel,number[]>={L:[1,1,1,1,1,2,2,2,2,4],M:[1,1,1,2,2,4,4,4,5,5],Q:[1,1,2,2,4,4,6,6,8,8],H:[1,1,2,4,4,4,5,6,8,8]};
const MASKS:((x:number,y:number)=>boolean)[]=[(x,y)=>(x+y)%2===0,(_,y)=>y%2===0,x=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,(x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];

/** Modules left for data and error correction once the function patterns are drawn. */
function rawModules(version:number){let n=(16*version+128)*version+64;if(version>=2){const align=Math.floor(version/7)+2;n-=(25*align-10)*align-55;if(version>=7)n-=36;}return n;}
const dataCodewords=(version:number,level:QrLevel)=>Math.floor(rawModules(version)/8)-ECC_PER_BLOCK[level][version-1]*BLOCKS[level][version-1];
const countBits=(version:number)=>version<10?8:16;
const fits=(bytes:number,version:number,level:QrLevel)=>4+countBits(version)+8*bytes<=dataCodewords(version,level)*8;

/** The smallest version that holds `bytes` bytes at `level`, or 0 when none up to version 10 does. */
export function qrVersionFor(bytes:number,level:QrLevel='M'){for(let v=1;v<=QR_MAX_VERSION;v++)if(fits(bytes,v,level))return v;return 0;}

// Reed-Solomon over GF(256) with the polynomial x^8 + x^4 + x^3 + x^2 + 1.
function multiply(x:number,y:number){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11d);z^=((y>>>i)&1)*x;}return z;}
function divisor(degree:number){const result=new Array<number>(degree).fill(0);result[degree-1]=1;let root=1;for(let i=0;i<degree;i++){for(let j=0;j<degree;j++){result[j]=multiply(result[j],root);if(j+1<degree)result[j]^=result[j+1];}root=multiply(root,2);}return result;}
function remainder(data:number[],by:number[]){const result=new Array<number>(by.length).fill(0);for(const b of data){const factor=b^(result.shift() as number);result.push(0);by.forEach((c,i)=>{result[i]^=multiply(c,factor);});}return result;}

/** Splits the data into blocks, adds each block's error correction and interleaves them in reading order. */
function interleave(data:number[],version:number,level:QrLevel){
 const blocks=BLOCKS[level][version-1],ecc=ECC_PER_BLOCK[level][version-1],raw=Math.floor(rawModules(version)/8),short=blocks-raw%blocks,shortLength=Math.floor(raw/blocks),by=divisor(ecc),parts:number[][]=[];
 for(let i=0,k=0;i<blocks;i++){const part=data.slice(k,k+shortLength-ecc+(i<short?0:1));k+=part.length;const check=remainder(part,by);if(i<short)part.push(0);parts.push(part.concat(check));}
 const out:number[]=[];for(let i=0;i<parts[0].length;i++)parts.forEach((part,j)=>{if(i!==shortLength-ecc||j>=short)out.push(part[i]);});return out;
}

function alignmentPositions(version:number){if(version===1)return [];const count=Math.floor(version/7)+2,step=Math.ceil((version*4+4)/(count*2-2))*2,out=[6];for(let pos=version*4+10;out.length<count;pos-=step)out.splice(1,0,pos);return out;}

/** Penalty points from the four standard rules; the mask with the fewest is used. */
function penalty(modules:boolean[][]){
 const n=modules.length;let score=0;
 const line=(get:(i:number)=>boolean)=>{
  let points=0,run=1;for(let i=1;i<=n;i++){if(i<n&&get(i)===get(i-1))run++;else{if(run>=5)points+=run-2;run=1;}}
  const at=(i:number)=>i>=0&&i<n&&get(i),light=(from:number)=>[0,1,2,3].every(k=>!at(from+k));
  for(let i=0;i+7<=n;i++)if(at(i)&&!at(i+1)&&at(i+2)&&at(i+3)&&at(i+4)&&!at(i+5)&&at(i+6))points+=(light(i-4)?40:0)+(light(i+7)?40:0);
  return points;
 };
 for(let y=0;y<n;y++)score+=line(x=>modules[y][x]);
 for(let x=0;x<n;x++)score+=line(y=>modules[y][x]);
 for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const c=modules[y][x];if(c===modules[y][x+1]&&c===modules[y+1][x]&&c===modules[y+1][x+1])score+=3;}
 let dark=0;for(const row of modules)for(const c of row)if(c)dark++;
 return score+(Math.ceil(Math.abs(dark*20-n*n*10)/(n*n))-1)*10;
}

/**
 * Encodes `text` (as UTF-8) in the smallest version that holds it. With `boost` (the default), the error correction is
 * raised as far as that version allows, which helps a printed label survive scuffs. `mask` forces a mask (0 to 7).
 */
export function encodeQr(text:string,{level='M',boost=true,mask}:QrOptions={}):QrCode{
 const bytes=Array.from(new TextEncoder().encode(text)),version=qrVersionFor(bytes.length,level);
 if(!version)throw new Error(`This text is too long for a QR code label (${bytes.length} bytes).`);
 if(mask!==undefined&&!(Number.isInteger(mask)&&mask>=0&&mask<=7))throw new Error('The QR mask must be a whole number from 0 to 7.');
 if(boost)for(const next of LEVELS.slice(LEVELS.indexOf(level)+1))if(fits(bytes.length,version,next))level=next;
 const bits:number[]=[],put=(value:number,length:number)=>{for(let i=length-1;i>=0;i--)bits.push((value>>>i)&1);};
 put(4,4);put(bytes.length,countBits(version));for(const b of bytes)put(b,8);
 const capacity=dataCodewords(version,level)*8;put(0,Math.min(4,capacity-bits.length));put(0,(8-bits.length%8)%8);
 const data:number[]=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a<<1|b,0));
 for(let pad=0xec;data.length<capacity/8;pad^=0xec^0x11)data.push(pad);
 const codewords=interleave(data,version,level),size=version*4+17;
 const modules=Array.from({length:size},()=>new Array<boolean>(size).fill(false)),fixed=Array.from({length:size},()=>new Array<boolean>(size).fill(false));
 const set=(x:number,y:number,dark:boolean)=>{modules[y][x]=dark;fixed[y][x]=true;};
 const drawFormat=(m:number)=>{
  const value=FORMAT_BITS[level]<<3|m;let rem=value;for(let i=0;i<10;i++)rem=(rem<<1)^((rem>>>9)*0x537);
  const format=(value<<10|rem)^0x5412,bit=(i:number)=>((format>>>i)&1)!==0;
  for(let i=0;i<=5;i++)set(8,i,bit(i));set(8,7,bit(6));set(8,8,bit(7));set(7,8,bit(8));for(let i=9;i<15;i++)set(14-i,8,bit(i));
  for(let i=0;i<8;i++)set(size-1-i,8,bit(i));for(let i=8;i<15;i++)set(8,size-15+i,bit(i));set(8,size-8,true);
 };
 // Function patterns: timing lines, the three finders with their light separators, alignment patterns, format and version areas.
 for(let i=0;i<size;i++){set(6,i,i%2===0);set(i,6,i%2===0);}
 for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const x=cx+dx,y=cy+dy,d=Math.max(Math.abs(dx),Math.abs(dy));if(x>=0&&x<size&&y>=0&&y<size)set(x,y,d!==2&&d!==4);}
 const align=alignmentPositions(version),last=align.length-1;
 align.forEach((ax,i)=>align.forEach((ay,j)=>{if(i===0&&j===0||i===0&&j===last||i===last&&j===0)return;for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(ax+dx,ay+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1);}));
 drawFormat(0);
 if(version>=7){let rem=version;for(let i=0;i<12;i++)rem=(rem<<1)^((rem>>>11)*0x1f25);const info=version<<12|rem;for(let i=0;i<18;i++){const dark=((info>>>i)&1)!==0,a=size-11+i%3,b=Math.floor(i/3);set(a,b,dark);set(b,a,dark);}}
 // Data, in two-module columns from the bottom right, alternating up and down and skipping the vertical timing line.
 let i=0;
 for(let right=size-1;right>=1;right-=2){if(right===6)right=5;for(let step=0;step<size;step++)for(let j=0;j<2;j++){const x=right-j,y=((right+1)&2)===0?size-1-step:step;if(!fixed[y][x]&&i<codewords.length*8){modules[y][x]=((codewords[i>>>3]>>>(7-(i&7)))&1)!==0;i++;}}}
 const flip=(m:number)=>{for(let y=0;y<size;y++)for(let x=0;x<size;x++)if(!fixed[y][x]&&MASKS[m](x,y))modules[y][x]=!modules[y][x];};
 let chosen=mask??-1;
 if(chosen<0){let best=Infinity;for(let m=0;m<8;m++){flip(m);drawFormat(m);const score=penalty(modules);if(score<best){best=score;chosen=m;}flip(m);}}
 flip(chosen);drawFormat(chosen);
 return {version,size,level,mask:chosen,modules};
}

/** SVG path data for the dark modules, one rectangle per horizontal run, inside a quiet zone of `margin` modules. */
export function qrPath(code:QrCode,margin=4){
 let d='';code.modules.forEach((row,y)=>{for(let x=0;x<code.size;){if(!row[x]){x++;continue;}let end=x;while(end<code.size&&row[end])end++;d+=`M${x+margin} ${y+margin}h${end-x}v1h-${end-x}z`;x=end;}});return d;
}
