import React, { useState } from 'react';
import { Accordion, AccordionSummary, AccordionDetails, Box, Typography } from '@mui/material';
export const activityTabsSx = { minHeight: 36, '& .MuiTab-root': { minHeight: 36, py: .5, fontSize: 12 } };
export const activityBodySx = { height: 'max(280px, 45vh)', minHeight: 180, maxHeight: 1200, overflow: 'auto', resize: 'vertical', '& td, & th': { px: 1, py: .5, fontSize: 11, whiteSpace: 'nowrap' } };
export function TicketFrame({ symbol, children }) {
 return <Box sx={{ display:'grid', gridTemplateColumns:'minmax(0,1fr)', minWidth:0, gap:1, '& > *':{minWidth:0,maxWidth:'100%'}, '& button':{whiteSpace:'normal'}, '& .MuiAccordion-root':{bgcolor:'transparent',boxShadow:'none',m:0}, '& .MuiAccordionSummary-root':{minHeight:34,px:.5}, '& .MuiAccordionSummary-content':{my:.5}, '& .MuiAccordionDetails-root':{p:.5}, '& .MuiInputBase-root':{fontSize:14}, '& .MuiFormControl-root':{minWidth:0} }}>
  <Typography variant="subtitle2">Orden manual · {symbol}</Typography>{children}
 </Box>;
}
export function TicketGrid({ children }) { return <Box sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)',gap:1}}>{children}</Box>; }
export function TicketSection({ title, children, defaultExpanded=false }) { const [expanded,setExpanded]=useState(defaultExpanded); return <Accordion expanded={expanded} onChange={(_,value)=>setExpanded(value)}><AccordionSummary expandIcon="⌄"><Typography variant="body2">{title}</Typography></AccordionSummary><AccordionDetails>{children}</AccordionDetails></Accordion>; }
