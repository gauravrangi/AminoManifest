// Optional build step for new share assets. The site serves the checked-in JPEGs directly.
// npm install --no-save sharp@0.35 fontkit@2 wawoff2@2
const {readFileSync,mkdirSync,writeFileSync}=require('node:fs');
const {join}=require('node:path');
const {runInNewContext}=require('node:vm');
const sharp=require('sharp');
const fontkit=require('fontkit');
const woff=require('wawoff2');
const root=join(__dirname,'../AminoAuditor-Draft-10/assets');
const dir=join(root,'share');
const read=name=>readFileSync(join(root,name));
const {products,vendors}=runInNewContext(read('catalog.js')+'\n;({products,vendors})');
const identity=read('favicon.svg').toString();
const w=1200,h=630;
const logo=read('../index.html').toString().match(/<a class="brand"[^>]*>(<svg.*?<\/svg>)/)[1];
function mark(x,y,width){
  return logo.replace('<svg ',`<svg x="${x}" y="${y}" width="${width}" height="${width*36/53}" `).replaceAll('currentColor','#00f0b5');
}
// Embed the site's exact type outlines. This keeps typography independent of host fonts.
function typeface(font,value,cx,cy,maxWidth,maxEm,fill,tracking=-45){
  const run=font.layout(value);
  let x=0;
  const glyphs=run.glyphs.map((g,i)=>{
    if(!g.id)throw new Error('Missing glyph in '+value);
    const p=run.positions[i];
    const item=`<path transform="translate(${x+p.xOffset} ${p.yOffset})" d="${g.path.toSVG()}"/>`;
    x+=p.xAdvance+tracking;
    return item;
  });
  x-=tracking;
  const scale=Math.min(maxWidth/x,maxEm/font.unitsPerEm);
  return `<g fill="${fill}" transform="translate(${cx-x*scale/2} ${cy+font.capHeight*scale/2}) scale(${scale} ${-scale})">${glyphs.join('')}</g>`;
}
async function jpeg(name,base,parts=''){
  const src=sharp(base);
  if(parts){
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630">${parts}</svg>`;
    src.composite([{input:Buffer.from(svg)}]);
  }
  const buf=await src.jpeg({quality:85,mozjpeg:true,chromaSubsampling:'4:4:4'}).toBuffer();
  if(buf.length>300000)throw new Error(name+' exceeds share image budget');
  writeFileSync(join(dir,name+'-v1.jpg'),buf);
}
async function build(){
  mkdirSync(dir,{recursive:true});
  const font=fontkit.create(Buffer.from(await woff.decompress(read('unbounded.woff2'))));
  const bold=font.getVariation({wght:830});
  const white='#f5f5f0';
  const photo=await sharp(read('hero.webp')).resize(w,h).png().toBuffer();
  const home=await sharp(read('hero.webp')).resize(w,530,{fit:'cover'}).extend({top:100,background:'#070809'}).png().toBuffer();
  const shade=`<defs><linearGradient id="v" x2="0" y2="1"><stop stop-color="#070809"/><stop offset=".32" stop-color="#070809"/><stop offset="1" stop-color="#070809" stop-opacity="0"/></linearGradient></defs><rect width="1200" height="332" fill="url(#v)"/>`;
  await jpeg('home',home,shade+mark(314,93,80)+typeface(bold,'AMINOAUDITOR',649,120,474,50,white));
  for(const item of products){
    const vial=await sharp(read('specimen-'+item.num+'.webp')).resize(w,h,{fit:'cover',position:'center'}).png().toBuffer();
    await jpeg('specimen-'+item.num,vial);
  }
  async function section(id,name){
    const cover=`<rect width="1200" height="630" fill="#070809" opacity=".79"/>`;
    const brand=mark(451,184,42)+typeface(bold,'AMINOAUDITOR',628,198,241,25,white);
    // Allow space on either side for apps that show square thumbnails.
    const words=name.split(' ');
    const split=words.slice(1).map((_,i)=>[words.slice(0,i+1).join(' '),words.slice(i+1).join(' ')])
      .sort((a,b)=>Math.max(...a.map(s=>s.length))-Math.max(...b.map(s=>s.length)))[0];
    const title=name.length>15 && split
      ? split.map((text,i)=>typeface(bold,text,600,278+i*72,564,64,white)).join('')
      : typeface(bold,name,600,315,564,79,white);
    const stripe=`<path d="M549 423h34v10h-34z" fill="#00f0b5"/><path d="M583 423h34v10h-34z" fill="#ff5733"/><path d="M617 423h34v10h-34z" fill="#2750ff"/>`;
    await jpeg(id,photo,cover+brand+title+stripe);
  }
  for(const vendor of vendors.filter(v=>v.status==='live'))await section('vendor-'+vendor.slug,vendor.name);
  for(const [id,title] of Object.entries({peptides:'Peptide Index',vendors:'Vendor Index',methodology:'Pricing Method',articles:'The Vial Report'})){
    await section(id,title);
  }
  await sharp(Buffer.from(identity),{density:720}).resize(180,180).png().toFile(join(dir,'touch-v1.png'));
}
build().catch(error=>{console.error(error);process.exitCode=1});
