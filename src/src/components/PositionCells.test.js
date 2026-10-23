import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import PositionCells,{positionHeaders} from './PositionCells';
jest.mock('./PositionResult',()=>()=>null);
test('notional size uses absolute executed quantity and mark, not margin or pending grids',()=>{
 for(const quantity of [2,-2]){
 const html=renderToStaticMarkup(<table><tbody><tr><PositionCells real position={{quantity,currentPrice:100,initialMargin:10,leverage:20,side:'SHORT',averagePrice:100}}/></tr></tbody></table>);
 expect(html).toContain('200,00 USDT');expect(html).toContain('10,00 USDT');
 }
 expect(positionHeaders[positionHeaders.indexOf('Margen')+1]).toBe('Tamaño USDT');
});
