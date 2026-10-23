import React, { useRef } from 'react';
import { Box } from '@mui/material';
export default function ResizeGrip({ label, value, min, max, onChange, horizontal = false, reverse = false }) {
  const drag = useRef(null);
  const update = n => onChange(Math.max(min, Math.min(max, Math.round(n))));
  return <Box role="separator" tabIndex={0} aria-label={label} aria-orientation={horizontal ? 'vertical' : 'horizontal'} aria-valuenow={value} aria-valuemin={min} aria-valuemax={max}
    title={`${label} · arrastrá o usá las flechas`}
    onKeyDown={e => { if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); update(value + (['ArrowUp','ArrowLeft'].includes(e.key) ? -20 : 20)); } }}
    onPointerDown={e => { if(e.button !== 0) return; e.preventDefault(); drag.current = { start: horizontal ? e.clientX : e.clientY, value }; e.currentTarget.setPointerCapture(e.pointerId); }}
    onPointerMove={e => { if(drag.current) update(drag.current.value + ((horizontal ? e.clientX : e.clientY) - drag.current.start) * (reverse ? -1 : 1)); }}
    onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
    sx={{ flexShrink: 0, height: horizontal ? '100%' : 4, width: horizontal ? 10 : '100%', cursor: horizontal ? 'col-resize' : 'row-resize', touchAction: 'none', bgcolor: 'action.hover', borderRadius: 1, '&:hover, &:focus': { bgcolor: 'primary.main' } }} />;
}
