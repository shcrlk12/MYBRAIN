const {Plugin, ItemView, Notice} = require('obsidian');
const VIEW = 'karden-calculator';
// Dimensions in volts, amperes and seconds.
const units = {V:[1,0,0], A:[0,1,0], s:[0,0,1], Hz:[0,0,-1],
  Ω:[1,-1,0], W:[1,1,0], J:[1,1,1], C:[0,1,1], H:[1,-1,1], F:[-1,1,1]};
const prefixes = {p:-12,n:-9,u:-6,m:-3,'':0,k:3,M:6,G:9,T:12};
const scalar = n => ({n,d:[0,0,0]});
function fail(msg){throw new Error(msg)}
function calculate(source){
  if(source.length>512)fail('식을 더 짧게 입력해 주세요.');
  const src=source.replace(/[µμ]/g,'u').replace(/ohm/gi,'Ω').replace(/×|·/g,'*')
    .replace(/÷/g,'/').replace(/−/g,'-').replace(/²/g,'^2').replace(/π/g,'pi');
  const tokens=src.match(/\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?|[a-zA-ZΩ]+|\S/g)||[];
  let i=0;
  const take=t=>tokens[i]===t && (++i>0);
  function power(a,b){
    if(b.d.some(Boolean))fail('지수에는 단위를 쓸 수 없어요.');
    return {n:a.n**b.n,d:a.d.map(x=>x*b.n)};
  }
  function atom(){
    let a;
    if(take('(')){
      a=sum();if(!take(')'))fail('닫는 괄호가 필요해요.');
    }else if(take('sqrt')){
      if(!take('('))fail('sqrt(값) 형태로 입력하세요.');
      a=power(sum(),scalar(.5));if(!take(')'))fail('닫는 괄호가 필요해요.');
    }else if(take('pi'))a=scalar(Math.PI);
    else if(/^[\d.]/.test(tokens[i]||'') && Number.isFinite(Number(tokens[i])))a=scalar(Number(tokens[i++]));
    else fail('숫자 또는 괄호로 시작하는 식을 입력하세요.');
    const u=/^([pnumkMGT]?)(Hz|[VAsΩWJCHF])$/.exec(tokens[i]||'');
    if(u){
      i++;a.n*=10**prefixes[u[1]];a.d=a.d.map((v,j)=>v+units[u[2]][j]);
    }
    if(take('%'))a.n/=100;
    return a;
  }
  function unary(){
    if(take('-')){const a=unary();a.n=-a.n;return a}
    if(take('+'))return unary();
    const a=atom();return take('^')?power(a,unary()):a;
  }
  function product(){
    const a=unary();
    while(tokens[i]==='*'||tokens[i]==='/'){
      const div=tokens[i++]==='/', b=unary();
      if(div&&b.n===0)fail('0으로 나눌 수 없어요.');
      a.n=div?a.n/b.n:a.n*b.n;
      a.d=a.d.map((x,j)=>x+(div?-1:1)*b.d[j]);
    }
    return a;
  }
  function sum(){
    const a=product();
    while(tokens[i]==='+'||tokens[i]==='-'){
      const sign=tokens[i++]==='+'?1:-1,b=product();
      if(a.d.some((x,j)=>x!==b.d[j]))fail('같은 종류의 단위끼리만 더하거나 뺄 수 있어요.');
      const next=a.n+sign*b.n;
      a.n=Math.abs(next)<=Number.EPSILON*Math.max(Math.abs(a.n),Math.abs(b.n))?0:next;
    }
    return a;
  }
  const result=sum();
  if(i!==tokens.length)fail('연산자나 단위를 확인하세요. 예) 24 V * 2 us / 10 uH');
  if(!Number.isFinite(result.n)||result.d.some(x=>!Number.isFinite(x)))fail('실수 계산 범위를 벗어났어요.');
  const {n,d}=result;
  const fmt=x=>String(Number(x.toPrecision(11)));
  if(!d.some(Boolean))return fmt(n);
  const unit=Object.keys(units).find(k=>units[k].every((x,j)=>x===d[j]));
  if(!unit)return fmt(n)+' '+d.map((x,j)=>!x?'':'VAs'[j]+(x===1?'':'^'+x)).filter(Boolean).join('·');
  const exponent=n?Math.max(-12,Math.min(12,3*Math.floor(Math.log10(Math.abs(Number(fmt(n))))/3))):0;
  const prefix=Object.keys(prefixes).find(p=>prefixes[p]===exponent);
  return fmt(n/10**exponent)+' '+(prefix==='u'?'µ':prefix)+unit;
}
function draw(host, initial){
  host.empty();
  const el=host.createDiv({cls:'karden-calc'});
  const title=el.createDiv({cls:'kc-row'});
  title.createEl('strong',{text:'계산기'});
  const input=el.createEl('input',{type:'text',attr:{'aria-label':'계산식',placeholder:'예) 12 V / 4 Ω',spellcheck:'false',maxlength:'512'}});
  const result=el.createDiv({cls:'kc-row kc-result'});
  const out=result.createEl('output',{attr:{'aria-live':'polite'}});
  let answer='';
  function refresh(){
    answer='';
    try{if(input.value.trim())answer=calculate(input.value);out.textContent=answer||'식을 입력하세요'}
    catch(e){out.textContent=e.message}
    result.classList.toggle('kc-muted',!answer);
  }
  function button(parent,text,action){
    const btn=parent.createEl('button',{text,type:'button'});
    btn.onclick=e=>{e.preventDefault();action()};
  }
  function set(s){input.value=s;refresh()}
  function copy(){
    if(!answer)return;
    navigator.clipboard.writeText(answer).then(()=>new Notice('결과를 복사했어요.'),()=>new Notice('결과를 선택해 복사해 주세요.'));
  }
  button(title,'초기화',()=>{set('');input.focus()});
  button(result,'복사',copy);
  const examples=el.createDiv({cls:'kc-examples'});
  for(const [label,s] of [['옴의 법칙','12 V / 4 Ω'],['주기','1 / 200 kHz'],['전류 변화','24 V * 2 us / 10 uH'],['전압 변화','5 A * 2 us / 470 uF'],['듀티','1 - 24 V / 40 V']]){
    button(examples,label,()=>{set(s);input.focus()});
  }
  const keys=el.createDiv({cls:'kc-keys'});
  for(const k of ['(',')','^','⌫','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','%','+']){
    button(keys,k,()=>{
      let start=input.selectionStart,end=input.selectionEnd;
      if(k==='⌫'&&start===end)start=Math.max(0,start-1);
      input.setRangeText(k==='⌫'?'':k,start,end,'end');input.focus();refresh();
    });
  }
  input.oninput=refresh;
  input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter'){e.preventDefault();copy()}};
  el.onclick=e=>e.stopPropagation();
  set(initial);
  return {set,input};
}
class CalcView extends ItemView{
  getViewType(){return VIEW}
  getDisplayText(){return '계산기'}
  getIcon(){return 'calculator'}
  async onOpen(){this.calc=draw(this.contentEl,'')}
}
module.exports=class Calculator extends Plugin{
  onload(){
    this.registerView(VIEW,leaf=>new CalcView(leaf));
    this.addRibbonIcon('calculator','계산기 열기',()=>this.openCalc());
    this.addCommand({id:'open',name:'계산기 열기',callback:()=>this.openCalc()});
    this.addCommand({id:'selection',name:'선택한 식 계산하기',editorCallback:editor=>this.openCalc(editor.getSelection())});
    this.registerMarkdownCodeBlockProcessor('karden-calc',(source,el)=>{draw(el,source.trim())});
  }
  async openCalc(source){
    const ws=this.app.workspace;
    let leaf=ws.getLeavesOfType(VIEW)[0];
    if(!leaf){
      leaf=ws.getRightLeaf(true)||ws.getLeaf('tab');
      await leaf.setViewState({type:VIEW,active:true});
    }
    await ws.revealLeaf(leaf);
    const calc=leaf.view.calc;
    if(calc){if(source)calc.set(source);calc.input.focus();calc.input.select()}
  }
};
