import type {DocumentContent} from './templates';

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
  Table,TableRow,TableCell,WidthType,PageBreak
 }=await import('docx');

 const p=(text:string,bold=false,center=false,size=24)=>
  new Paragraph({
   alignment:center?AlignmentType.CENTER:AlignmentType.LEFT,
   spacing:{after:140,line:300},
   children:[new TextRun({
    text,bold,font:'Times New Roman',size,color:'000000'
   })]
  });

 const cell=(lines:string[])=>new TableCell({
  children:lines.map((line,i)=>p(line,i===0,false,22))
 });

 const row=(items:string[],header=false)=>new TableRow({
  children:items.map(x=>new TableCell({
   children:[p(x,header,false,22)]
  }))
 });

 const children:(InstanceType<typeof Paragraph>|InstanceType<typeof Table>)[]=[
  p(content.title.toUpperCase(),true,true,30),
  p(content.meta),
  p(content.intro)
 ];

 const spec=getSpec(content);
 let number=0;

 content.sections.forEach((s,i)=>{
  if(spec&&i===spec.index)return;
  children.push(p(`${++number}. ${s.title}`,true));
  s.text.split('\n').forEach(line=>children.push(p(line)));
 });

 for(const data of content.tables||[]){
  children.push(p(data.title,true));
  children.push(new Table({width:{size:100,type:WidthType.PERCENTAGE},rows:[row(data.headers,true),...data.rows.map(r=>row(r))]}));
  if(data.total)children.push(p('Итого: '+data.total+' руб.',true));
 }
 if(content.signatures.length){
  children.push(p('РЕКВИЗИТЫ И ПОДПИСИ СТОРОН',true,true,26));
  children.push(new Table({
   width:{size:100,type:WidthType.PERCENTAGE},
   rows:[new TableRow({
    children:content.signatures.map(s=>cell([
     `${s.label}: ${s.name}`,
     ...s.requisites.split('\n').filter(Boolean),
     '',
     'Должность: __________________',
     'ФИО: ______________________',
     'Подпись: ___________________'
    ]))
   })]
  }));
 }

 if(spec){
  children.push(
   new Paragraph({children:[new PageBreak()]}),
   p('ПРИЛОЖЕНИЕ № 1',true,true,26),
   p(content.title,false,true),
   p('СПЕЦИФИКАЦИЯ ТОВАРА',true,true,28)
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
   rows:[new TableRow({
    children:content.signatures.map(s=>cell([
     `${s.label}: ${s.name}`,
     'Подпись: ___________________',
     'ФИО: ______________________'
    ]))
   })]
  }));
 }

 for(const attachment of content.attachments||[]){
  children.push(new Paragraph({children:[new PageBreak()]}),p(attachment.title,true,true,28),...attachment.lines.map(line=>p(line)));
 }
 const doc=new Document({
  title:content.title,
  creator:'Договор.Онлайн',
  sections:[{
   properties:{
    page:{
     size:{width:11906,height:16838},
     margin:{top:1134,bottom:1134,left:1134,right:1134}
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
 const response=await fetch('/dogovor-online/fonts/dejavu-sans.ttf');

 if(!response.ok)throw Error('Шрифт не найден');

 const bytes=new Uint8Array(await response.arrayBuffer());
 let binary='';

 for(let i=0;i<bytes.length;i+=8192){
  binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
 }

 pdf.addFileToVFS('DejaVuSans.ttf',btoa(binary));
 pdf.addFont('DejaVuSans.ttf','DejaVuSans','normal');
 pdf.setFont('DejaVuSans','normal');
 pdf.setTextColor(0,0,0);

 let y=20;

 function ensure(height:number){
  if(y+height>278){
   pdf.addPage();
   y=20;
  }
 }

 function paragraph(text:string,size=10,center=false){
  pdf.setFontSize(size);
  const lines=pdf.splitTextToSize(text,170) as string[];
  const h=size*.43+1.5;

  for(const line of lines){
   ensure(h);
   pdf.text(line,center?105:20,y,{
    align:center?'center':'left'
   });
   y+=h;
  }

  y+=3;
 }

  function columns(groups:string[][]){
  if(!groups.length)return;
  pdf.setFontSize(9);

  const gap=10;
  const width=(170-gap*(groups.length-1))/groups.length;

  const wrapped=groups.map(group=>group.flatMap(line=>
   pdf.splitTextToSize(line,width-4) as string[]
  ));

  const lineCount=Math.max(...wrapped.map(x=>x.length));
  for(let j=0;j<lineCount;j++){
   ensure(5);
   wrapped.forEach((group,i)=>{
    const text=group[j];if(text)pdf.text(text,20+i*(width+gap),y);
   });
   y+=5;
  }
  y+=8;
 }

  function table(rows:string[][]){
  const count=rows[0]?.length||1; const widths=count===5?[10,60,30,35,35]:Array.from({length:count},(_,i)=>count>1?(i===0?9:161/(count-1)):170);
  const pageBottom=278;
  pdf.setFontSize(8);

  for(const row of rows){
   const wrapped=row.map((value,i)=>
    pdf.splitTextToSize(value,widths[i]-4) as string[]
   );

   const height=Math.max(10,...wrapped.map(v=>v.length*4+5));

   if(y+height>pageBottom){
    pdf.addPage();
    y=20;
   }

   let x=20;

   row.forEach((value,i)=>{
    pdf.rect(x,y,widths[i],height);
    wrapped[i].forEach((line,j)=>{
     pdf.text(line,x+2,y+4+j*4);
    });
    x+=widths[i];
   });

   y+=height;
  }

  y+=6;
 }

 const spec=getSpec(content);
 let number=0;

 paragraph(content.title.toUpperCase(),15,true);
 paragraph(content.meta);
 paragraph(content.intro);

 content.sections.forEach((s,i)=>{
  if(spec&&i===spec.index)return;
  paragraph(`${++number}. ${s.title}`,11);
  paragraph(s.text);
 });

 for(const data of content.tables||[]){
  paragraph(data.title,11,true);table([data.headers,...data.rows]);if(data.total)paragraph('Итого: '+data.total+' руб.');
 }
 if(content.signatures.length)paragraph('РЕКВИЗИТЫ И ПОДПИСИ СТОРОН',12,true);

 columns(content.signatures.map(s=>[
  `${s.label}: ${s.name}`,
  ...s.requisites.split('\n').filter(Boolean),
  '',
  'Должность: __________________',
  'ФИО: _______________________',
  'Подпись: ____________________'
 ]));

 if(spec){
  pdf.addPage();
  y=20;

  paragraph('ПРИЛОЖЕНИЕ № 1',13,true);
  paragraph(content.title,10,true);
  paragraph('СПЕЦИФИКАЦИЯ ТОВАРА',14,true);

  table([
   ['№','Наименование','Кол-во','Цена','Сумма'],
   ['1',spec.goods,spec.quantity,spec.unitPrice,spec.total],
   ['','ИТОГО','','',spec.total]
  ]);

  paragraph(`Качество: ${spec.quality}`);
  paragraph(`Срок поставки: ${spec.term}`);
  paragraph('ПОДПИСИ СТОРОН',12,true);

  columns(content.signatures.map(s=>[
   `${s.label}: ${s.name}`,
   'Подпись: ____________________',
   'ФИО: _______________________'
  ]));
 }

 for(const attachment of content.attachments||[]){
  pdf.addPage();y=20;paragraph(attachment.title,13,true);attachment.lines.forEach(line=>paragraph(line));
 }
 for(let i=1;i<=pdf.getNumberOfPages();i++){
  pdf.setPage(i);
  pdf.setFontSize(8);
  pdf.text(`${i} / ${pdf.getNumberOfPages()}`,190,287,{align:'right'});
 }

 pdf.setProperties({
  title:content.title,
  creator:'Договор.Онлайн'
 });

 pdf.save(name+'.pdf');
}
