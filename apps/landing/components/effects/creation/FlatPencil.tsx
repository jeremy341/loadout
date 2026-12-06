// The flat pencil: cut-paper facets, drawn upright with its tip at the origin and then leant like a right-handed writer's. The
// tip sits at (12, 84) of a 96px square, the same place the 3D pencil puts it, so both follow the same line.
export function FlatPencil() {
  return (
    <svg className="pf-pencil-flat" viewBox="0 0 96 96" width="96" height="96" aria-hidden="true" focusable="false">
      <g transform="translate(12 84) rotate(40)">
        <path className="pf-pencil-wood" d="M-2.4-7h4.8L7-21H-7z" />
        <path className="pf-pencil-graphite" d="M0 0-2.4-7h4.8z" />
        <path className="pf-pencil-body" d="M-7-82H7v61H-7z" />
        <path className="pf-pencil-shade" d="M-7-82h4.5v61H-7z" />
        <path className="pf-pencil-light" d="M2.5-82H7v61H2.5z" />
        <path className="pf-pencil-ferrule" d="M-7.5-90h15v8h-15z" />
        <path className="pf-pencil-shade" d="M-7.5-87h15v2h-15z" />
        <path className="pf-pencil-eraser" d="M-7-90v-7l3-2h8l3 2v7z" />
      </g>
    </svg>
  );
}
