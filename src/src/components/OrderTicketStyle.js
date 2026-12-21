export const ticketStyle = {
  height: '100%', minHeight: 0, display: 'flex', flexDirection: 'column',
  gap: .45, bgcolor: '#101820', borderRadius: 3, px: .75, py: .5,
  '& .MuiInputBase-root': { fontSize: 13, borderRadius: 6 },
  '& .MuiInputBase-input': { py: .35 },
  '& .MuiInputLabel-root': {
    fontSize: 11, position: 'static', transform: 'none', mb: .15,
    maxWidth: '100%', whiteSpace: 'normal', lineHeight: 1.15
  },
  '& legend': { display: 'none' },
  '& .MuiOutlinedInput-notchedOutline': { top: 0 },
  '& .MuiFormControl-root': { minWidth: 0 },
  '& .MuiButton-contained': { boxShadow: 'none' },
  '& .MuiButton-root': { py: .35, lineHeight: 1.4, minHeight: 26 },
  '& .MuiToggleButton-root': { lineHeight: 1.4, minHeight: 24 }
};

export const ticketCard = { bgcolor: '#1e2730', borderRadius: 2, px: .85, py: .6 };
export const ticketHeading = {
  display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: .3,
  '& .MuiTypography-caption': { fontSize: 11, lineHeight: '15px' }
};
export const ticketMarginLabel = { display: 'block', mt: .4, fontSize: 11, lineHeight: '14px' };
export const ticketTabs = {
  flexShrink: 0, minHeight: 27,
  '& .MuiTabs-flexContainer': { gap: .35 },
  '& .MuiTabs-indicator': { display: 'none' },
  '& .MuiTab-root': {
    minWidth: 0, minHeight: 27, px: .2, py: .2, fontSize: 10, lineHeight: 1.1,
    textTransform: 'none', border: '1px solid #3b4a56', borderRadius: '9px 9px 0 0'
  },
  '& .Mui-selected': { borderColor: 'primary.main', boxShadow: 'inset 0 0 0 1px currentColor', bgcolor: '#24363d' }
};

export const ticketShortcuts = {
  display: 'grid', gridTemplateColumns: 'repeat(4,minmax(0,1fr)) minmax(51px,1.15fr)', gap: .4,
  '& .MuiButton-root': { minWidth: 0, minHeight: 24, p: 0, fontSize: 11, lineHeight: 1.2 }
};
