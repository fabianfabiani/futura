import React from 'react';
import {Button, Box} from '@mui/material';

export default function ScanButton({scanning, disabled, onClick}) {
  return <Button size="small" variant="outlined" color="success" aria-pressed={scanning}
    disabled={disabled} title={scanning?'Detener escaneo':'Iniciar escaneo'} onClick={onClick}
    sx={{position:'relative',isolation:'isolate',overflow:'hidden',minWidth:112,height:34,borderRadius:'9px',
      ...(scanning?{bgcolor:'#061910',color:'#ddffec',borderColor:'#16855c','&:hover':{bgcolor:'#092719',borderColor:'#0ecb81'}}:{}),
      '@keyframes futuraScanSweep':{from:{transform:'translateX(94%)'},to:{transform:'translateX(-3%)'}}}}>
    {scanning&&<Box aria-hidden="true" sx={{position:'absolute',inset:'0 auto 0 0',width:'55%',pointerEvents:'none',opacity:.7,
      background:'linear-gradient(90deg,transparent 0%,#087547 25%,#28ec98 50%,#087547 75%,transparent 100%)',
      animation:'futuraScanSweep 1.5s ease-in-out infinite alternate',
      '@media (prefers-reduced-motion: reduce)':{animation:'none',transform:'translateX(40%)'}}}/>}
    <Box component="span" sx={{position:'relative',zIndex:1,fontWeight:600,...(scanning?{textShadow:'0 1px 3px #001b0f'}:{})}}>{scanning?'Escaneando':'Escanear'}</Box>
  </Button>;
}
