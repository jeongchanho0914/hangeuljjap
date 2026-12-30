// Experimental binding transform for a future WASM exposing nested-structure APIs.
// Never use without checking that the matching WASM exports all four methods.
const insertNames=['insertTableRowByPath','insertTableColumnByPath'];
const deleteNames=['deleteTableRowByPath','deleteTableColumnByPath'];
function uniqueReplace(src,anchor,replacement){if(src.split(anchor).length!==2)throw Error(`binding anchor not unique: ${anchor}`);return src.replace(anchor,replacement)}
export function bindingMethods(){return [...insertNames,...deleteNames].map(name=>{
 const hasFlag=insertNames.includes(name),args=hasFlag?'e,t,n,r,i':'e,t,n,r',suffix=hasFlag?',r,i':',r';
 return `${name}(${args}){if(typeof z.hwpdocument_${name}!==\`function\`)throw Error(\`현재 문서 엔진은 중첩 표 구조 편집을 지원하지 않습니다\`);let a,o;try{let l=I(n,z.__wbindgen_malloc,z.__wbindgen_realloc),u=R,d=z.hwpdocument_${name}(this.__wbg_ptr,e,t,l,u${suffix});var f=d[0],p=d[1];if(d[3])throw f=0,p=0,L(d[2]);return a=f,o=p,M(f,p)}finally{z.__wbindgen_free(a,o,1)}}`;
}).join('')}
export function serviceMethods(){return [...insertNames,...deleteNames].map(name=>{
 const args=insertNames.includes(name)?'e,t,n,r,i':'e,t,n,r',suffix=insertNames.includes(name)?',r,i':',r';
 return `${name}(${args}){if(!this.doc)throw Error(\`문서가 로드되지 않았습니다\`);if(typeof this.doc.${name}!==\`function\`)throw Error(\`현재 문서 엔진은 중첩 표 구조 편집을 지원하지 않습니다\`);return JSON.parse(this.doc.${name}(e,t,JSON.stringify(n)${suffix}))}`;
}).join('')}
export function patchBundle(src){
 for(const name of [...insertNames,...deleteNames])if(src.includes(`hwpdocument_${name}`))throw Error(`binding already exists: ${name}`);
 const bindAnchor='insertTableRow(e,t,n,r,i){let a,o;try{let l=z.hwpdocument_insertTableRow';
 const serviceAnchor='insertTableRow(e,t,n,r,i){if(!this.doc)throw Error(`문서가 로드되지 않았습니다`);return JSON.parse(this.doc.insertTableRow(e,t,n,r,i))}';
 src=uniqueReplace(src,bindAnchor,bindingMethods()+bindAnchor);
 return uniqueReplace(src,serviceAnchor,serviceMethods()+serviceAnchor);
}

export function glueMethods(){return [...insertNames,...deleteNames].map(name=>{
 const flag=insertNames.includes(name), args=flag?'section_idx, parent_para_idx, path_json, index, after':'section_idx, parent_para_idx, path_json, index';
 const suffix=flag?', index, after':', index';
 return `    ${name}(${args}) {\n        if (typeof wasm.hwpdocument_${name} !== 'function') throw Error('현재 문서 엔진은 중첩 표 구조 편집을 지원하지 않습니다');\n        let outPtr, outLen;\n        try {\n            const ptr = passStringToWasm0(path_json, wasm.__wbindgen_malloc, wasm.__wbindgen_realloc);\n            const len = WASM_VECTOR_LEN;\n            const ret = wasm.hwpdocument_${name}(this.__wbg_ptr, section_idx, parent_para_idx, ptr, len${suffix});\n            let resultPtr = ret[0], resultLen = ret[1];\n            if (ret[3]) { resultPtr = 0; resultLen = 0; throw takeFromExternrefTable0(ret[2]); }\n            outPtr = resultPtr; outLen = resultLen;\n            return getStringFromWasm0(resultPtr, resultLen);\n        } finally { wasm.__wbindgen_free(outPtr, outLen, 1); }\n    }\n`;
}).join('')}
export function patchGlue(src){
 for(const name of [...insertNames,...deleteNames])if(src.includes(`hwpdocument_${name}`))throw Error(`glue already exists: ${name}`);
 const anchor='    insertTableRow(section_idx, parent_para_idx, control_idx, row_idx, below) {';
 return uniqueReplace(src,anchor,glueMethods()+anchor);
}
