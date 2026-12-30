import {planFontLanguageRuns} from './font-language-runs.mjs';
import {requireCellFormatSuccess} from './require-cell-result.mjs';

// Called inside the cell block snapshot and batch; a failure must escape to rollback.
export function applyCellFontLanguages(wasm, block, props) {
 const updates=props.fontLanguageChanges;
 const common={...props};delete common.fontLanguageChanges;delete common.fontIds;
 for (const cellIndex of block.cellIndices) {
  const base=block.cellPath?.length ? block.cellPath : [{controlIndex:block.ci,cellIndex,cellParaIndex:0}];
  const path=base.map((part,i)=>i===base.length-1?{...part,cellIndex}:part);
  const count=wasm.getCellParagraphCountByPath(block.sec,block.ppi,JSON.stringify(path));
  for(let paragraph=0;paragraph<count;paragraph++){
   const current=path.map((part,i)=>i===path.length-1?{...part,cellParaIndex:paragraph}:part),pathJson=JSON.stringify(current);
   const length=wasm.getCellParagraphLengthByPath(block.sec,block.ppi,pathJson);if(length<=0)continue;
   const beforeRuns=wasm.getCharShapeRunsInCellByPath(block.sec,block.ppi,pathJson,0,length);
   const entry={beforeRuns,cellPathJson:pathJson};
   const position={sectionIndex:block.sec,parentParaIndex:block.ppi,cellPath:current,charOffset:0};
   const jobs=planFontLanguageRuns(wasm,position,{...position,charOffset:length},[entry],updates).get(entry);
   for(const job of jobs)requireCellFormatSuccess(wasm.applyCharFormatInCellByPath(block.sec,block.ppi,pathJson,job.startOffset,job.endOffset,JSON.stringify({...common,fontIds:job.fontIds})));
  }
 }
}
