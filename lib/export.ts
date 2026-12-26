import type {DocumentContent} from './templates';
const warning='Р”Р•РњРћРќРЎРўР РђР¦РРћРќРќР«Р™ Р§Р•Р РќРћР’РРљ. РџСЂРѕРІРµСЂСЊС‚Рµ СѓСЃР»РѕРІРёСЏ РїРµСЂРµРґ РїРѕРґРїРёСЃР°РЅРёРµРј.';
function download(blob:Blob,name:string){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000)}
export async function exportDocx(content:DocumentContent,name:string){
 const {Document,Packer,Paragraph,TextRun,AlignmentType}=await import('docx');
 const p=(text:string,bold=false,center=false)=>new Paragraph({alignment:center?AlignmentType.CENTER:AlignmentType.LEFT,spacing:{after:150,line:300},children:[new TextRun({text,bold,font:'Times New Roman',size:24})]});
 const children=[p(warning,true,true),p(content.title.toUpperCase(),true,true),p(content.meta),p(content.intro)];
 content.sections.forEach((s,i)=>{children.push(p((i+1)+'. '+s.title,true),...s.text.split('\n').map(line=>p(line)))});
 children.push(p('Р РµРєРІРёР·РёС‚С‹ Рё РїРѕРґРїРёСЃРё СЃС‚РѕСЂРѕРЅ',true));
 content.signatures.forEach(s=>children.push(p(s.label+': '+s.name,true),...s.requisites.split('\n').filter(Boolean).map(x=>p(x)),p('РџРѕРґРїРёСЃСЊ: __________________')));
 const doc=new Document({title:content.title,creator:'Р”РѕРіРѕРІРѕСЂ.РћРЅР»Р°Р№РЅ',sections:[{properties:{page:{size:{width:11906,height:16838},margin:{top:1134,bottom:1134,left:1134,right:1134}}},children}]});
 download(await Packer.toBlob(doc),name+'.docx');
}
export async function exportPdf(content:DocumentContent,name:string){
 const {jsPDF}=await import('jspdf');const pdf=new jsPDF({unit:'mm',format:'a4'});const response=await fetch('/dogovor-online/fonts/dejavu-sans.ttf');if(!response.ok)throw Error('РЁСЂРёС„С‚ РЅРµ РЅР°Р№РґРµРЅ');const bytes=new Uint8Array(await response.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));pdf.addFileToVFS('DejaVuSans.ttf',btoa(binary));pdf.addFont('DejaVuSans.ttf','DejaVuSans','normal');pdf.setFont('DejaVuSans','normal');
 let y=20;const width=170;
 function paragraph(text:string,size=10,align:'left'|'center'='left',color:[number,number,number]=[30,36,45],space=3){pdf.setFontSize(size);pdf.setTextColor(...color);const lines=pdf.splitTextToSize(text,width) as string[];const lineHeight=size*.43+1.4;for(const line of lines){if(y>275){pdf.addPage();y=20;}pdf.text(line,align==='center'?105:20,y,{align});y+=lineHeight;}y+=space;}
 paragraph(warning,9,'center',[170,35,45],5);paragraph(content.title.toUpperCase(),15,'center',[20,35,60],5);paragraph(content.meta);paragraph(content.intro);
 content.sections.forEach((s,i)=>{paragraph((i+1)+'. '+s.title,11,'left',[20,35,60],1);paragraph(s.text);});
 paragraph('Р РµРєРІРёР·РёС‚С‹ Рё РїРѕРґРїРёСЃРё СЃС‚РѕСЂРѕРЅ',11,'left',[20,35,60]);for(const s of content.signatures){paragraph(s.label+': '+s.name);if(s.requisites)paragraph(s.requisites);paragraph('РџРѕРґРїРёСЃСЊ: __________________',10);}
 for(let i=1;i<=pdf.getNumberOfPages();i++){pdf.setPage(i);pdf.setFontSize(8);pdf.setTextColor(100,110,130);pdf.text(String(i)+' / '+pdf.getNumberOfPages(),190,287,{align:'right'});}
 pdf.setProperties({title:content.title,creator:'Р”РѕРіРѕРІРѕСЂ.РћРЅР»Р°Р№РЅ'});pdf.save(name+'.pdf');
}


