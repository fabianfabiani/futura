import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import EditableField from './EditableField';
let host, root, current;
function Probe({ integer = false }) {
  const [value, setValue] = useState(1.5); current = value;
  return <EditableField type="number" label="Valor" value={value} integer={integer} onChange={e => setValue(Number(e.target.value))} />;
}
beforeEach(() => { global.IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); });
test('permite borrar, escribir coma decimal y guardar al salir', () => {
  act(() => root.render(<Probe />)); const input = host.querySelector('input');
  act(() => Simulate.focus(input));
  act(() => Simulate.change(input, { target: { value: '' } }));
  expect(input.value).toBe(''); expect(current).toBe(1.5);
  act(() => Simulate.change(input, { target: { value: '0,' } })); expect(input.value).toBe('0,');
  act(() => Simulate.change(input, { target: { value: '0,3' } }));
  act(() => Simulate.blur(input, { target: { value: '0,3' } })); expect(current).toBe(0.3);
  act(() => Simulate.keyDown(input, { key: 'ArrowUp' })); expect(current).toBe(0.31);
});
test('enter guarda y campos enteros rechazan fracciones', () => {
  act(() => root.render(<Probe integer />)); const input = host.querySelector('input');
  act(() => Simulate.focus(input)); act(() => Simulate.change(input, { target: { value: '2.3' } }));
  act(() => Simulate.keyDown(input, { key: 'Enter' })); expect(current).toBe(1.5);
  expect(host.textContent).toContain('entero válido');
  act(() => Simulate.change(input, { target: { value: '3' } }));
  act(() => Simulate.keyDown(input, { key: 'Enter' })); expect(current).toBe(3);
});

test('visible arrows respect decimals, bounds and readonly controls',()=>{
 const onChange=jest.fn();act(()=>root.render(<EditableField type="number" label="Valor" value={.65} inputProps={{min:.02,max:.66,step:.01}} onChange={onChange}/>));
 act(()=>host.querySelector('[aria-label="Aumentar Valor"]').click());expect(onChange).toHaveBeenLastCalledWith({target:{value:'0.66'}});
 act(()=>host.querySelector('[aria-label="Aumentar Valor"]').click());expect(onChange).toHaveBeenLastCalledWith({target:{value:'0.66'}});
 act(()=>root.render(<EditableField type="number" value={10} InputProps={{readOnly:true}}/>));expect(host.querySelector('button')).toBe(null);
});
