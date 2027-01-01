import type {DocumentContent} from './templates';

// Customer-requested house style (not a universal statutory requirement).
const BODY_PT=14, CELL_PT=12;
const PAGE={width:210,height:297,left:30,right:15,top:20,bottom:20,indent:12.5};
const MM_TO_TWIP=1440/25.4;
const LINE_FACTOR=1.5;
const twip=(mm:number)=>Math.round(mm*MM_TO_TWIP);
// Liberation Serif lacks U+20BD. Preserve the currency in both download
// formats instead of silently dropping the symbol in PDF.
const printable=(text:string)=>text.replace(/(\d)[ \u00a0]*₽\.?/g,'$1 руб.').replace(/₽\.?/g,'руб.');
// Older drafts stored city and date in one string. Normalize them for both exports.
function splitDocumentMeta(meta:string){
 const parts=meta.trim().split(/\\s{2,}/).filter(Boolean);
 if(parts.length>=2){
  const left=parts[0].trim(),right=parts.slice(1).join(' ').trim();
  if(/^г\\./i.test(left))return {date:right,city:left};
  if(/^г\\./i.test(right))return {date:left,city:right};
 }
 return /^г\\./i.test(meta.trim())?{date:'',city:meta.trim()}:{date:meta.trim(),city:''};
}
const signatureGroups=<T,>(items:T[]):T[][]=>Array.from({length:Math.ceil(items.length/2)},(_,i)=>items.slice(i*2,i*2+2));
const signatureLines=(s:DocumentContent['signatures'][number])=>[
 `${s.label}: ${s.name}`,
 ...s.requisites.split('\n').filter(line=>line.trim()),
 'Подпись: ____________________'
];

function download(blob:Blob,name:string){
 const url=URL.createObjectURL(blob);
 const a=document.createElement('a');
 a.href=url;
 a.download=name;
 document.body.appendChild(a);
 a.click();
 a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),5000);
}

function getSpec(content:DocumentContent){
 if(content.tables?.some(t=>t.id==='supply_rows'))return null;
 // Current editor sends a structured annex. Keep the text parser only for
 // documents saved before this schema update; it must never consume
 // numbered body paragraphs as part of a field value.
 if(content.specification)return {index:-1,...content.specification};
 const index=content.sections.findIndex(s=>
  s.title.includes('Спецификация товара')
 );
 if(index<0)return null;

 const section=content.sections[index];
 const text=section.text;

 function field(start:string,end:string){
  const a=text.indexOf(start);
  if(a<0)return '';
  const from=a+start.length;
  const b=text.indexOf(end,from);
  return text.slice(from,b<0?undefined:b).trim();
 }

 return {
  index,
  goods:field('Наименование товара:','Количество:'),
  quantity:field('Количество:','Цена за единицу:'),
  unitPrice:field('Цена за единицу:','Общая стоимость:'),
  total:field('Общая стоимость:','Требования к качеству:'),
  quality:field('Требования к качеству:','Срок поставки:'),
  term:field('Срок поставки:','Поставщик:')
 };
}

export async function exportDocx(content:DocumentContent,name:string){
 const {
  Document,Packer,Paragraph,TextRun,AlignmentType,
  Table,TableRow,TableCell,WidthType,PageBreak,BorderStyle
 }=await import('docx');

 const p=(text:string,bold=false,center=false,size=BODY_PT,body=!bold&&!center)=>
  new Paragraph({
   alignment:center?AlignmentType.CENTER:body?AlignmentType.JUSTIFIED:AlignmentType.LEFT,
   spacing:{after:body?0:100,line:360},
   indent:body?{firstLine:twip(PAGE.indent)}:undefined,
   keepNext:bold,
   children:[new TextRun({
    text:printable(text),bold,font:'Times New Roman',size:size*2,color:'000000'
   })]
  });

 const cell=(lines:string[])=>new TableCell({
  children:lines.map((line,i)=>p(line,i===0,false,CELL_PT,false))
 });

 const row=(items:string[],header=false)=>new TableRow({
  children:items.map(x=>new TableCell({
   children:[p(x,header,false,CELL_PT,false)]
  }))
 });

 const meta=content.metaLeft||content.metaRight?{date:content.metaLeft||'',city:content.metaRight||''}:splitDocumentMeta(content.meta);
 const children:(InstanceType<typeof Paragraph>|InstanceType<typeof Table>)[]=[
  p(content.title.toUpperCase(),true,true,16),
  (meta.date||meta.city)?new Table({
   width:{size:twip(PAGE.width-PAGE.left-PAGE.right),type:WidthType.DXA},
   columnWidths:[twip((PAGE.width-PAGE.left-PAGE.right)/2),twip((PAGE.width-PAGE.left-PAGE.right)/2)],
   borders:{top:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},bottom:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},left:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},right:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},insideVertical:{style:BorderStyle.NIL,size:0,color:'FFFFFF'}},
   rows:[new TableRow({children:[
    new TableCell({width:{size:twip((PAGE.width-PAGE.left-PAGE.right)/2),type:WidthType.DXA},margins:{top:0,bottom:0,left:0,right:0},borders:{top:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},bottom:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},left:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},right:{style:BorderStyle.NIL,size:0,color:'FFFFFF'}},children:[new Paragraph({spacing:{after:100,line:360},children:[new TextRun({text:printable(meta.date),font:'Times New Roman',size:BODY_PT*2,color:'000000'})]})]}),
    new TableCell({width:{size:twip((PAGE.width-PAGE.left-PAGE.right)/2),type:WidthType.DXA},margins:{top:0,bottom:0,left:0,right:0},borders:{top:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},bottom:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},left:{style:BorderStyle.NIL,size:0,color:'FFFFFF'},right:{style:BorderStyle.NIL,size:0,color:'FFFFFF'}},children:[new Paragraph({alignment:AlignmentType.RIGHT,spacing:{after:100,line:360},children:[new TextRun({text:printable(meta.city),font:'Times New Roman',size:BODY_PT*2,color:'000000'})]})]})
   ]})]
  }):p('',false,false,BODY_PT,false),
  ...content.intro.split('\n').map(line=>p(line))
 ];

 const spec=getSpec(content);
 let number=0;

 content.sections.forEach((s,i)=>{
  if(spec&&i===spec.index)return;
  children.push(p(`${++number}. ${s.title}`,true,true));
  s.text.split('\n').forEach(line=>children.push(p(line)));
 });

 for(const data of content.tables||[]){
  children.push(p(data.title,true));
  children.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[row(data.headers,true),...data.rows.map(r=>row(r))]}));
  if(data.total)children.push(p('Итого: '+data.total+' руб.',true));
 }
 if(content.signatures.length){
  children.push(p((content.signatureHeading||'Реквизиты и подписи сторон').toUpperCase(),true,true));
  children.push(new Table({
   width:{size:100,type:WidthType.PERCENTAGE},
   rows:signatureGroups(content.signatures).map((group)=>new TableRow({
    cantSplit:true,
    children:[...group.map(s=>cell(signatureLines(s))),...(content.signatures.length>1&&group.length===1?[cell([''])]:[])]
   }))
  }));
 }

 if(spec){
  children.push(
   new Paragraph({children:[new PageBreak()]}),
   p('ПРИЛОЖЕНИЕ № 1',true,true),
   p(content.title,false,true),
   p('СПЕЦИФИКАЦИЯ ТОВАРА',true,true)
  );

  children.push(new Table({
   width:{size:100,type:WidthType.PERCENTAGE},
   rows:[
    row(['№','Наименование','Кол-во','Цена','Сумма'],true),
    row(['1',spec.goods,spec.quantity,spec.unitPrice,spec.total]),
    row(['','','','ИТОГО',spec.total],true)
   ]
  }));

  children.push(
   p(`Качество: ${spec.quality}`),
   p(`Срок поставки: ${spec.term}`),
   p('ПОДПИСИ СТОРОН',true,true)
  );

  children.push(new Table({
   width:{size:100,type:WidthType.PERCENTAGE},
   rows:signatureGroups(content.signatures).map(group=>new TableRow({
    cantSplit:true,
    children:[...group.map(s=>cell([
     `${s.label}: ${s.name}`,
     'Подпись: ___________________'
    ])),...(content.signatures.length>1&&group.length===1?[cell([''])]:[])]
   }))
  }));
 }

 for(const attachment of content.attachments||[]){
  children.push(new Paragraph({children:[new PageBreak()]}),p(attachment.title,true,true),...attachment.lines.map(line=>p(line)));
 }
 const doc=new Document({
  title:content.title,
  creator:'Договор.Онлайн',
  sections:[{
   properties:{
    page:{
     size:{width:11906,height:16838},
     margin:{top:twip(PAGE.top),bottom:twip(PAGE.bottom),left:twip(PAGE.left),right:twip(PAGE.right)}
    }
   },
   children
  }]
 });

 download(await Packer.toBlob(doc),name+'.docx');
}

export async function exportPdf(content:DocumentContent,name:string){
 const {jsPDF}=await import('jspdf');
 const pdf=new jsPDF({unit:'mm',format:'a4'});
 // Liberation Serif is an OFL-licensed, Cyrillic-capable substitute for Times New Roman.
 // Bundle the actual fonts so the PDF looks consistent on desktop and mobile.
 for(const style of ['regular','bold'] as const){
  const filename='liberation-serif-'+style+'.ttf';
  const response=await fetch('/dogovor-online/fonts/'+filename);
  if(!response.ok)throw Error('Шрифт не найден');
  const bytes=new Uint8Array(await response.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
  pdf.addFileToVFS(filename,btoa(binary));
  pdf.addFont(filename,'LiberationSerif',style==='bold'?'bold':'normal');
 }
 const width=PAGE.width-PAGE.left-PAGE.right;
 const bottom=PAGE.height-PAGE.bottom;
 const lineHeight=(size:number)=>size*25.4/72*LINE_FACTOR;
 const style=(size:number,bold=false)=>{pdf.setFont('LiberationSerif',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(0,0,0);};
 let y=PAGE.top;
 function newPage(){pdf.addPage();y=PAGE.top;}
 function ensure(height:number){if(y+height>bottom)newPage();}
 function paragraph(text:string,size=BODY_PT,center=false,bold=false,body=!center&&!bold){
  style(size,bold);
  const h=lineHeight(size);
  const chunks=printable(text).split('\n');
  if(bold)ensure(h*2);
  for(const chunk of chunks){
   if(!chunk.trim())continue;
   const indent=body?PAGE.indent:0;
   const lines=pdf.splitTextToSize(chunk,width,{textIndent:indent}) as string[];
   lines.forEach((line,i)=>{
    ensure(h);
    const left=PAGE.left+(i===0?indent:0);
    const baseline=y+size*25.4/72;
    if(center)pdf.text(line,PAGE.left+width/2,baseline,{align:'center'});
    else if(body&&i<lines.length-1){
     const words=line.trim().split(/\s+/);
     if(words.length>1){
      const spaces=(width-(i===0?indent:0)-words.reduce((total,w)=>total+pdf.getTextWidth(w),0))/(words.length-1);
      let x=left;
      for(let j=0;j<words.length;j++){
       pdf.text(words[j]+(j<words.length-1?' ':''),x,baseline);
       x+=pdf.getTextWidth(words[j])+spaces;
      }
     }else pdf.text(line,left,baseline);
    }else pdf.text(line,left,baseline);
    y+=h;
   });
  }
  if(bold||center)y+=1.7;
 }
 function columns(groups:string[][],heading:string){
  if(!groups.length)return;
  const gap=6,colWidth=(width-gap*(Math.min(groups.length,2)-1))/Math.min(groups.length,2),h=lineHeight(CELL_PT);
  const wrapped=signatureGroups(groups).map(row=>row.map(group=>group.flatMap((line,i)=>{
   style(CELL_PT,i===0);
   return (pdf.splitTextToSize(printable(line),colWidth) as string[]).map(text=>({text,bold:i===0}));
  })));
  const rowSizes=wrapped.map(row=>Math.max(...row.map(x=>x.length)));
  style(BODY_PT,true);
  const headingHeight=(pdf.splitTextToSize(heading,width) as string[]).length*lineHeight(BODY_PT)+1.7;
  const needed=headingHeight+rowSizes.reduce((n,count)=>n+count*h+3,0);
  // Keep ordinary signature blocks together; for many or very long
  // participants paginate by complete pairs whenever possible.
  if(needed<=bottom-PAGE.top)ensure(Math.max(needed,lineHeight(BODY_PT)*2));
  else ensure(headingHeight+Math.min(rowSizes[0],2)*h);
  paragraph(heading,BODY_PT,true,true);
  for(const [rowIndex,row] of wrapped.entries()){
   const count=rowSizes[rowIndex],rowHeight=count*h+3;
   if(rowIndex>0&&rowHeight<=bottom-PAGE.top)ensure(rowHeight);
   for(let j=0;j<count;j++){
    ensure(h);
    row.forEach((group,i)=>{const part=group[j];if(part){style(CELL_PT,part.bold);pdf.text(part.text,PAGE.left+i*(colWidth+gap),y+CELL_PT*25.4/72);}});
    y+=h;
   }
   y+=3;
  }
 }
 function table(rows:string[][],title?:string){
  const count=rows[0]?.length||1;
  // Give descriptive columns more room than numbers. In a six-column
  // specification equal widths split even the standard 'Наименование' header.
  const ordinal=rows[0]?.[0]==='№'&&count>1;
  const labels=(rows[0]||[]).slice(ordinal?1:0);
  const weights=labels.map(label=>/наименование|описание|характеристик/i.test(label)?1.5:/^ед\. изм\./i.test(label)?0.65:/^(кол-во|количество)/i.test(label)?1.1:1);
  const available=width-(ordinal?12:0);
  const totalWeight=weights.reduce((sum,w)=>sum+w,0)||1;
  const widths=[...(ordinal?[12]:[]),...weights.map(w=>available*w/totalWeight)];
  const size=CELL_PT,h=lineHeight(size),pageCapacity=bottom-PAGE.top;
  const wrappedRows=rows.map((row,ri)=>{
   style(size,ri===0);
   return row.map((value,i)=>pdf.splitTextToSize(printable(value),widths[i]-4) as string[]);
  });
  const heights=wrappedRows.map(row=>Math.max(1,...row.map(v=>v.length))*h+4);
  // Keep the table title, headings and first ordinary row together.
  // A row taller than an entire page still has to split without truncation.
  let titleHeight=0;
  if(title){
   style(BODY_PT,true);
   titleHeight=(pdf.splitTextToSize(printable(title),width) as string[]).length*lineHeight(BODY_PT)+1.7;
  }
  const firstBlock=titleHeight+(heights[0]||0)+(heights[1]||0);
  const canKeepFirst=firstBlock<=pageCapacity;
  if(title){
   ensure(canKeepFirst?Math.max(firstBlock,lineHeight(BODY_PT)*2):titleHeight+(heights[0]||0)+h+4);
   paragraph(title,BODY_PT,true,true);
  }else if(canKeepFirst)ensure(firstBlock);
  for(let ri=0;ri<rows.length;ri++){
   style(size,ri===0);
   const wrapped=wrappedRows[ri];
   const length=Math.max(1,...wrapped.map(v=>v.length));
   if(heights[ri]<=pageCapacity&&(ri!==1||canKeepFirst))ensure(heights[ri]);
   let offset=0;
   // Split rows that cannot fit on one physical page, rather than clipping them.
   while(offset<length){
    ensure(h+4);
    const countHere=Math.max(1,Math.min(length-offset,Math.floor((bottom-y-4)/h)));
    const height=countHere*h+4;
    let x=PAGE.left;
    wrapped.forEach((lines,i)=>{
     pdf.rect(x,y,widths[i],height);
     lines.slice(offset,offset+countHere).forEach((line,j)=>pdf.text(line,x+2,y+2+size*25.4/72+j*h));
     x+=widths[i];
    });
    y+=height;offset+=countHere;
    if(offset<length)newPage();
   }
  }
  y+=3;
 }
 const spec=getSpec(content);
 let number=0;
 paragraph(content.title.toUpperCase(),16,true,true);
 const meta=content.metaLeft||content.metaRight?{date:content.metaLeft||'',city:content.metaRight||''}:splitDocumentMeta(content.meta);
 if(meta.date||meta.city){
  style(BODY_PT);
  const baseline=y+BODY_PT*25.4/72;
  if(meta.date)pdf.text(printable(meta.date),PAGE.left,baseline);
  if(meta.city){const city=printable(meta.city);pdf.text(city,PAGE.width-PAGE.right-pdf.getTextWidth(city),baseline);}
  y+=lineHeight(BODY_PT);
 }else paragraph(content.meta,BODY_PT,false,false,false);
 paragraph(content.intro);
 content.sections.forEach((s,i)=>{
  if(spec&&i===spec.index)return;
  paragraph(`${++number}. ${s.title}`,BODY_PT,true,true);
  paragraph(s.text);
 });
 for(const data of content.tables||[]){
  table([data.headers,...data.rows],data.title);if(data.total)paragraph('Итого: '+data.total+' руб.',BODY_PT,false,true);
 }
 if(content.signatures.length){
  columns(content.signatures.map(signatureLines),(content.signatureHeading||'Реквизиты и подписи сторон').toUpperCase());
 }
 if(spec){
  newPage();
  paragraph('ПРИЛОЖЕНИЕ № 1',BODY_PT,true,true);
  paragraph(content.title,BODY_PT,true);
  paragraph('СПЕЦИФИКАЦИЯ ТОВАРА',BODY_PT,true,true);
  table([
   ['№','Наименование','Кол-во','Цена','Сумма'],
   ['1',spec.goods,spec.quantity,spec.unitPrice,spec.total],
   ['','','','ИТОГО',spec.total]
  ]);
  paragraph(`Качество: ${spec.quality}`);
  paragraph(`Срок поставки: ${spec.term}`);
  if(content.signatures.length){
   columns(content.signatures.map(s=>[`${s.label}: ${s.name}`,'Подпись: ____________________']),'ПОДПИСИ СТОРОН');
  }
 }
 for(const attachment of content.attachments||[]){
  newPage();paragraph(attachment.title,BODY_PT,true,true);attachment.lines.forEach(line=>paragraph(line));
 }
 for(let i=1;i<=pdf.getNumberOfPages();i++){
  pdf.setPage(i);style(10);pdf.text(`${i} / ${pdf.getNumberOfPages()}`,PAGE.width-PAGE.right,PAGE.height-10,{align:'right'});
 }
 pdf.setProperties({title:content.title,creator:'Договор.Онлайн'});
 pdf.save(name+'.pdf');
}
