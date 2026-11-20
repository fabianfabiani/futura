import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {MemoryRouter} from 'react-router-dom';
import Help from './Help';
test.each(['backtesting','backtesting-limits'])('research help opens at %s and moves keyboard focus',id=>{
 global.IS_REACT_ACT_ENVIRONMENT=true;
 const previous=HTMLElement.prototype.scrollIntoView,scroll=jest.fn();HTMLElement.prototype.scrollIntoView=scroll;
 const host=document.createElement('div');document.body.appendChild(host);const root=createRoot(host);
 act(()=>root.render(<MemoryRouter initialEntries={['/help#'+id]}><Help/></MemoryRouter>));
 expect(scroll).toHaveBeenCalledWith({block:'start'});expect(scroll.mock.instances[0]).toBe(document.getElementById(id));expect(document.activeElement.id).toBe(id);
 act(()=>root.unmount());host.remove();HTMLElement.prototype.scrollIntoView=previous;
});
