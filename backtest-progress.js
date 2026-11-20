// Only structured counters emitted by completed worker evaluations are displayed.
function progressSnapshot(input){
 const p=input&&typeof input==='object'?input:{};
 const result={phase:typeof p.phase==='string'?p.phase:'Preparación y descarga',determinate:false};
 if(p.determinate===true&&Number.isSafeInteger(p.completed)&&Number.isSafeInteger(p.total)&&p.total>0&&p.completed>=0&&p.completed<=p.total)Object.assign(result,{determinate:true,completed:p.completed,total:p.total});
 if(Number.isSafeInteger(p.variants)&&p.variants>0&&Number.isSafeInteger(p.completedVariants)&&p.completedVariants>=0&&p.completedVariants<=p.variants)Object.assign(result,{variant:p.variant,variants:p.variants,completedVariants:p.completedVariants,name:String(p.name||'')});
 return result;
}
module.exports={progressSnapshot};
