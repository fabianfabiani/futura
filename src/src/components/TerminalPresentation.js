import React, { useState } from 'react';
import { Accordion, AccordionSummary, AccordionDetails, Box, Typography } from '@mui/material';
export const activityTabsSx = { minHeight: 36, '& .MuiTab-root': { minHeight: 36, py: .5, fontSize: 12 } };
export const activityBodySx = {height:'max(280px, 45vh)',minHeight:180,maxHeight:1200,overflow:'auto',resize:'vertical','& td, & th':{px:.8,py:.3,fontSize:11,whiteSpace:'nowrap',lineHeight:'16px'},'& > table > tbody > tr:not(:has(table))':{height:36},'& .MuiTableCell-stickyHeader':{top:0,zIndex:2,bgcolor:'#0b1016'},'& td button':{minHeight:24,py:0,fontSize:10}};
export const openPositionsSx = {'& > thead > tr > th':{fontSize:12},'& > tbody > tr:not(:has(table))':{height:44},'& > tbody > tr:not(:has(table)) > td':{fontSize:13,py:.5},'& > tbody > tr:not(:has(table)) > td button':{fontSize:12}};
export function TicketFrame({ symbol, children }) {
 return <Box sx={{ display:'grid', gridTemplateColumns:'minmax(0,1fr)', minWidth:0, gap:1, '& > *':{minWidth:0,maxWidth:'100%'}, '& button':{whiteSpace:'normal'}, '& .MuiAccordion-root':{bgcolor:'transparent',boxShadow:'none',m:0}, '& .MuiAccordionSummary-root':{minHeight:34,px:.5}, '& .MuiAccordionSummary-content':{my:.5}, '& .MuiAccordionDetails-root':{p:.5}, '& .MuiInputBase-root':{fontSize:14}, '& .MuiFormControl-root':{minWidth:0} }}>
  <Typography variant="subtitle2">Orden manual · {symbol}</Typography>{children}
 </Box>;
}
export function TicketGrid({ children, compact=false }) { return <Box sx={{display:'grid',gridTemplateColumns:'minmax(0,1fr) minmax(0,1fr)',columnGap:compact?.65:1,rowGap:compact?.4:1}}>{children}</Box>; }
export function TicketSection({ title, children, defaultExpanded=false }) { const [expanded,setExpanded]=useState(defaultExpanded); return <Accordion expanded={expanded} onChange={(_,value)=>setExpanded(value)}><AccordionSummary expandIcon="⌄"><Typography variant="body2">{title}</Typography></AccordionSummary><AccordionDetails>{children}</AccordionDetails></Accordion>; }
