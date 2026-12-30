import PDFDocument from 'pdfkit';
import * as fontkit from 'fontkit';
import {fileURLToPath} from 'node:url';
const path=fileURLToPath(new URL('./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf',import.meta.url));
const bold=fileURLToPath(new URL('./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf',import.meta.url));
const glyphs=fontkit.openSync(path);
const printable=v=>Array.from(String(v??'').normalize('NFC')).map(c=>c==='\n'||c==='\t'||glyphs.hasGlyphForCodePoint(c.codePointAt(0))?c:'[U+'+c.codePointAt(0).toString(16).toUpperCase()+']').join('');
const types={assessment:'Evaluación inicial',evolution:'Informe de evolución',discharge:'Informe de alta'};
const dmy=v=>String(v).slice(0,10).split('-').reverse().join('/');
export async function renderClinicalPdf(r){
 if(r.status!=='final'||!r.reportSnapshot)throw Error('Informe no finalizado');
 return new Promise((resolve,reject)=>{
  const doc=new PDFDocument({size:'A4',margin:52,bufferPages:true,info:{Title:'Informe clínico - Kine Total',Author:'Kine Total',CreationDate:new Date(r.finalizedAt),ModDate:new Date(r.finalizedAt)}});
  const chunks=[];doc.on('data',c=>chunks.push(c));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);
  try{
   doc.registerFont('Noto',path);doc.registerFont('NotoBold',bold);
   doc.font('NotoBold').fontSize(24).fillColor('#164E63').text('KINE TOTAL');
   doc.font('Noto').fontSize(11).fillColor('#475569').text('Kinesiología a domicilio · Documento clínico confidencial');
   doc.moveDown(1.1);doc.font('NotoBold').fontSize(18).fillColor('#0F172A').text(printable(r.reportName));
   doc.font('Noto').fontSize(11).fillColor('#334155').text(types[r.reportType]+' | Finalizado');
   doc.moveDown(1);
   for(const [k,v] of [['Paciente',r.reportSnapshot.patient],['Kinesiólogo responsable',r.reportSnapshot.professional],['RUT profesional',r.reportSnapshot.professionalRut],['Período',dmy(r.startDate)+' al '+dmy(r.endDate)],['Fecha de cierre',new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',dateStyle:'medium',timeStyle:'short'}).format(new Date(r.finalizedAt))],['Identificador',r.id]]){
    doc.font('NotoBold').fontSize(10).text(k);doc.font('Noto').fontSize(11).text(printable(v));doc.moveDown(.35);
   }
   doc.moveDown(.4).font('NotoBold').fontSize(14).fillColor('#164E63').text('Contenido clínico');
   doc.moveDown(.4).font('Noto').fontSize(11).fillColor('#0F172A').text(printable(r.description),{lineGap:4});
   doc.moveDown(1).fontSize(9).fillColor('#64748B').text('Registro finalizado en el sistema. No constituye una firma electrónica avanzada. Uso reservado para destinatarios autorizados.');
   const pages=doc.bufferedPageRange();
   for(let i=0;i<pages.count;i++){
     doc.switchToPage(pages.start+i);
     doc.page.margins.bottom=0;doc.save();doc.moveTo(52,780).lineTo(543,780).strokeColor('#CBD5E1').stroke();
     doc.font('Noto').fontSize(8).fillColor('#475569').text('Kine Total · Confidencial',52,786,{lineBreak:false});doc.text('Página '+(i+1)+' de '+pages.count,440,786,{lineBreak:false});doc.restore();doc.page.margins.bottom=52;
   }
   doc.end();
  }catch(e){doc.end();reject(e)}
 });
}
