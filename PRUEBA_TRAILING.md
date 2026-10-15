# Prueba manual del trailing

Configuración de referencia:

- Modo: `SIMULACIÓN`
- Activación: `0.65%`
- Callback / retroceso: `0.02%`
- Entrada de ejemplo: `100`

## SHORT

1. La activación queda en `99.35`.
2. Al tocar o bajar de `99.35`, aparece la línea violeta.
3. Si el precio baja hasta `98`, la línea persigue el mínimo y queda aproximadamente en `98.0196`.
4. Un rebote menor que `0.02%` no cierra.
5. Al alcanzar el retroceso configurado, la posición se cierra por `TRAILING` y las DCA pendientes quedan canceladas.

## LONG

1. La activación queda en `100.65`.
2. Al tocar o superar `100.65`, aparece la línea violeta.
3. Si el precio sube hasta `102`, la línea persigue el máximo y queda aproximadamente en `101.9796`.
4. Una caída menor que `0.02%` no cierra.
5. Al alcanzar el retroceso configurado, la posición se cierra por `TRAILING` y las DCA pendientes quedan canceladas.

La línea verde `ACT` desaparece al activarse el trailing. Desde ese momento se muestran en violeta el precio protegido y la línea móvil de cierre.
