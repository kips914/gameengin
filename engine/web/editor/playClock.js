// Controls only editor preview time. The authoring project is never changed.
export class PlayClock {
  constructor(stepSeconds=1/60) {
    if(!Number.isFinite(stepSeconds) || stepSeconds<=0 || stepSeconds>0.05)throw Error('Некорректный шаг');
    this.stepSeconds=stepSeconds;this.state='edit';this.pending=0;
  }
  start() {if(this.state!=='edit')throw Error('Игра уже запущена');this.state='running';this.pending=0;}
  pause() {if(this.state!=='running')throw Error('Игра не запущена');this.state='paused';this.pending=0;}
  resume() {if(this.state!=='paused')throw Error('Игра не на паузе');this.state='running';this.pending=0;}
  step() {if(this.state!=='paused')throw Error('Сначала включите паузу');if(this.pending>=60)throw Error('Слишком много шагов в очереди');this.pending++;}
  stop() {this.state='edit';this.pending=0;}
  consume(dt) {
    if(!Number.isFinite(dt) || dt<0)throw Error('Некорректный интервал кадра');
    if(this.state!=='paused')return dt;
    if(!this.pending)return 0;
    this.pending--;return this.stepSeconds;
  }
}
