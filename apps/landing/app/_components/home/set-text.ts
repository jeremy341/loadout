// Writes text that changes often: a drawing that turns, a line that types itself. It changes the text node that is
// already there. textContent swaps the node for a new one, and the theme rules hang on .home:has(#theme:checked), so
// every swap makes the browser restyle the whole page (about 2,400 elements, 20 times a second for one drawing).
export function setText(element: HTMLElement, text: string) {
  const node = element.firstChild;
  if (!node || node !== element.lastChild || node.nodeType !== 3) element.textContent = text;
  else if (node.nodeValue !== text) node.nodeValue = text;
}
