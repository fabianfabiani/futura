import React from 'react';
import {Box,Button,IconButton,Typography} from '@mui/material';
export default function GridPresetList({presets,selected,onSelect,onDelete,disabled=false}) {
 return <Box aria-label="Plantillas Grid" sx={{maxHeight:'100%',overflowY:'auto'}}>
  {!presets.length&&<Typography variant="body2">No hay plantillas Grid guardadas.</Typography>}
  {presets.map(p=><Box key={p.name} sx={{display:'flex',alignItems:'center',gap:.5,mb:.5}}>
   <Button fullWidth disabled={disabled} variant={selected===p.name?'outlined':'text'} onClick={()=>onSelect(p.name)} sx={{justifyContent:'flex-start',textTransform:'none',overflowWrap:'anywhere'}}>{p.name}</Button>
   <IconButton size="small" color="error" disabled={disabled} aria-label={'Eliminar plantilla '+p.name} onClick={()=>onDelete(p.name)}>×</IconButton>
  </Box>)}
 </Box>;
}
