import React,{useState} from 'react';
import {Box,Paper,Typography} from '@mui/material';
import SectionNavigation from './SectionNavigation';
import MarketSessions from './MarketSessions';
import MarketActivity from './MarketActivity';
import BinanceAnnouncements from './BinanceAnnouncements';
export default function Markets(){const [section,setSection]=useState('Sesiones internacionales');return <Box sx={{p:2}}><Typography variant="h5" sx={{mb:2}}>Mercados</Typography><Box sx={{display:'grid',gridTemplateColumns:{xs:'1fr',md:'210px minmax(0,1fr)'},gap:2}}><SectionNavigation label="Secciones de mercados" value={section} onChange={setSection} items={['Sesiones internacionales','Actividad histórica','Anuncios de Binance Futures'].map(label=>({id:label,label}))}/><Paper sx={{p:2,minWidth:0}}>{section==='Sesiones internacionales'?<MarketSessions/>:section==='Actividad histórica'?<MarketActivity/>:<BinanceAnnouncements/>}</Paper></Box></Box>;}
