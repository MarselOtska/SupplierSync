import Papa from "papaparse";


export type Sheet = {headers:string[],rows:string[][],pdf:boolean};
export async function inspect(file:File):Promise<Sheet>{
  if(file.size>12_000_000) throw Error("Split files larger than 12 MB before mapping or PDF review.");
  if(!/\.pdf$/i.test(file.name)){
    const result=Papa.parse<string[]>(await file.text(),{skipEmptyLines:true,delimitersToGuess:[",",";","\t"]});
    const [headers,...rows]=result.data;
    if(result.errors.length||!headers||!rows.length||rows.some(r=>r.length!==headers.length))throw Error("Check the delimiter, quotes and column count on every row.");
    return {headers,rows,pdf:false};
  }
  const pdf=await import("pdfjs-dist");
  pdf.GlobalWorkerOptions.workerSrc=(await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const task=pdf.getDocument({data:await file.arrayBuffer()}); const doc=await task.promise;
  const rows:string[][]=[];
  try{
    if(doc.numPages>10)throw Error("Review up to 10 pages at a time.");
    for(let i=1;i<=doc.numPages;i++){
      const page=await doc.getPage(i);
      const lines=new Map<number,string[]>();
      for(const item of (await page.getTextContent()).items){
        if(!("str" in item))continue;
        const key=Math.round(item.transform[5]);
        lines.set(key,[...(lines.get(key)??[]),item.str]);
      }
      for(const line of lines.values()){
        const value=line.join(" ").trim();
        if(value)rows.push(value.split(/[,;\s]+/));
      }
    }
  }finally{await task.destroy();}
  if(!rows.length||rows.length>200)throw Error("Use a text PDF with 1–200 lines. Scanned images need OCR first.");
  return {headers:["SKU","Quantity","Version"],rows,pdf:true};
}
