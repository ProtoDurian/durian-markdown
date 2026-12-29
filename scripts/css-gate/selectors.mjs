// Runs inside the page. Keep unchanged declaration/global-rule objects alive; this gate supports selector edits only.
export function applySelectorEdits({css,control=false}){
  if(/@import\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g,'')))throw Error('selector-only gate does not support imports');
  const target=new CSSStyleSheet();target.replaceSync(css);
  const current=document.getElementById('sheet').sheet,changes=[];
  const text=sheet=>[...sheet.cssRules].map(r=>r.cssText).join('\n'),original=text(current);
  const walk=(left,right)=>{
    if(left.length!==right.length)throw Error('selector-only gate: rule count differs');
    for(let i=0;i<left.length;i++){
      const a=left[i],b=right[i];if(a.type!==b.type)throw Error('selector-only gate: rule type differs');
      if(a.type===CSSRule.STYLE_RULE){
        if(a.style.cssText!==b.style.cssText)throw Error('selector-only gate: declarations differ');
        if(a.selectorText!==b.selectorText)changes.push([a,b.selectorText]);
        if(a.cssRules?.length||b.cssRules?.length)walk(a.cssRules,b.cssRules);
      }else if(a.cssRules&&b.cssRules){
        if(a.cssText.slice(0,a.cssText.indexOf('{'))!==b.cssText.slice(0,b.cssText.indexOf('{')))throw Error('selector-only gate: grouping condition differs');
        walk(a.cssRules,b.cssRules);
      }else if(a.cssText!==b.cssText)throw Error('selector-only gate: immutable rule differs');
    }
  };
  walk(current.cssRules,target.cssRules);
  for(const[rule,selector]of changes)rule.selectorText=control?rule.selectorText:selector;
  if(text(current)!==(control?original:text(target)))throw Error('candidate CSSOM mismatch');
  return{verified:true,selectorWrites:changes.length,semanticChanges:control?0:changes.length};
}
