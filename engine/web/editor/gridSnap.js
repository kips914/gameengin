// Optional snapping of an entered local translation; no scene settings change.
export function snapLocalPosition(value,spacing) {
  if(!Number.isFinite(value))throw Error('Введите конечную позицию');
  if(!Number.isFinite(spacing) || spacing<0.01 || spacing>100)throw Error('Шаг сетки должен быть от 0.01 до 100');
  const snapped=Number((Math.round(value/spacing)*spacing).toPrecision(15));
  if(!Number.isFinite(snapped) || snapped<-1000 || snapped>1000)throw Error('Позиция после привязки вне диапазона сцены');
  return Object.is(snapped,-0)?0:snapped;
}
