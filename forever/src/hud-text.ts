// Updating a counter must not replace DOM children at playback frequency.
// Keep the existing Text node, but preserve :empty for badges without text.
export function setLabel(el:Element,value:string){
  const first=el.firstChild;
  if(first?.nodeType===3 && !first.nextSibling && value){
    if(first.nodeValue!==value)first.nodeValue=value;
  }else if(el.textContent!==value)el.textContent=value;
}
