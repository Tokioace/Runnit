// Both the private inbox cursor and the individual receipts need evidence
// that text was on screen. Bubble padding, names and the clock do not count.
export function visibleChatText(text:HTMLElement) {
  const lines=text.getClientRects();
  for(let i=lines.length-1;i>=0;i--){
    const r=lines[i];
    if(!r.width || !r.height)continue;
    // A long message may be taller than the viewport. Wait for its last
    // line, including when a short final word wraps below a long line.
    const hit=text.ownerDocument.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return text.contains(hit);
  }
  return false;
}
