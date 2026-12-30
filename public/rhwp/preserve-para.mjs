/** Remove spurious paragraph formatting edits caused solely by the rounded
 * values shown in the dialog. Preserve untouched border sides individually.
 * The editor's original collector remains responsible for actual edits. */
export function preserveUnchangedParagraphFields(dialog, modifications){
 const original=dialog.initialProps;
 if(!original || !modifications || typeof modifications!=='object')return modifications;
 const result={...modifications};
 const same=(value,baseline)=>typeof value==='string' && value.trim()!=='' && Number.isFinite(Number(value)) && Number(value)===Number(baseline);
 const displayPt=n=>(n*72/96).toFixed(1);
 for(const [field,input] of [['marginLeft','marginLeftInput'],['marginRight','marginRightInput'],['spacingBefore','spacingBeforeInput'],['spacingAfter','spacingAfterInput']]){
  if(same(dialog[input]?.value,displayPt(original[field]??0)))delete result[field];
 }
 const originalIndent=original.indent??0, mode=originalIndent>0?'indent':originalIndent<0?'hanging':'none';
 const selected=dialog.firstLineRadios?.find(radio=>radio.checked)?.value;
 const active=selected==='indent'||selected==='hanging'?selected:'none';
 if(active===mode && (mode==='none'||same(dialog.indentInput?.value,displayPt(Math.abs(originalIndent)))))delete result.indent;
 const oldType=original.lineSpacingType||'Percent',currentType=dialog.lineSpacingTypeSelect?.value;
 const oldValue=oldType==='Percent'?String(original.lineSpacing??160):displayPt(original.lineSpacing??0);
 const input=dialog.lineSpacingInput?.value;
 if(currentType===oldType && same(input,oldValue))delete result.lineSpacing;
 else if(currentType==='Percent' && typeof input==='string' && input.trim()!=='' && parseInt(input,10)===0)result.lineSpacing=0;
 if(Array.isArray(result.borderSpacing)){
  const old=original.borderSpacing??[0,0,0,0], inputs=dialog.borderResult?.bdSpacingInputs, huPerMm=7200/25.4;
  const uiForStored=[0,2,1,3];
  if(Array.isArray(inputs)&&inputs.length>=4){
   result.borderSpacing=result.borderSpacing.map((v,i)=>same(inputs[uiForStored[i]]?.value,((old[i]??0)/huPerMm).toFixed(2))?(old[i]??0):v);
   if(result.borderSpacing.every((v,i)=>v===(old[i]??0)))delete result.borderSpacing;
  }
 }
 if(!Object.keys(result).some(key=>key!=='borderFillId'&&(key.startsWith('border')||['fillType','fillColor','patternColor','patternType'].includes(key))))delete result.borderFillId;
 return result;
}
