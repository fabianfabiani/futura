import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { AppBar, Toolbar, Typography, Button, Box } from '@mui/material';
import { styled } from '@mui/material/styles';

const StyledAppBar = styled(AppBar)(({ theme }) => ({
  backgroundColor: theme.palette.background.paper,
  color: theme.palette.text.primary,
}));

const NavButton = styled(Button)(({ theme }) => ({
  color: theme.palette.text.primary,
  '&.active': {
    backgroundColor: theme.palette.action.selected,
  },
}));

function Navigation() {
  const navigate = useNavigate();
  const location = useLocation();

  return (
    <StyledAppBar position="static">
      <Toolbar>
        <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
          Trading Alerts
        </Typography>
        <Box>
          <NavButton
            color="inherit"
            onClick={() => navigate('/')}
            className={location.pathname === '/' ? 'active' : ''}
          >
            Bienvenida
          </NavButton>
          <NavButton
            color="inherit"
            onClick={() => navigate('/settings')}
            className={location.pathname === '/settings' ? 'active' : ''}
          >
            Configuración
          </NavButton>
          <NavButton
            color="inherit"
            onClick={() => navigate('/alerts')}
            className={location.pathname === '/alerts' ? 'active' : ''}
          >
            Alertas
          </NavButton>
        </Box>
      </Toolbar>
    </StyledAppBar>
  );
}

export default Navigation; 