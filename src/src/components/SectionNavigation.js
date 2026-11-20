import React from 'react';
import {Box,Button} from '@mui/material';

// Same navigation pattern as Configuration; no routing or form state ownership.
export default function SectionNavigation({items,value,onChange,label}){
 return <Box component="nav" aria-label={label} sx={{display:'flex',flexDirection:{xs:'row',md:'column'},gap:1,flexWrap:'wrap',alignSelf:'start',minWidth:0,position:'sticky',top:'var(--futura-nav-height, 110px)',zIndex:2,bgcolor:'background.default'}}>
  {items.map(({id,label:text})=><Button key={id} aria-pressed={value===id} variant={value===id?'contained':'outlined'} onClick={()=>onChange(id)} sx={{textTransform:'none',justifyContent:'flex-start',py:1.3,whiteSpace:'normal'}}>{text}</Button>)}
 </Box>;
}
