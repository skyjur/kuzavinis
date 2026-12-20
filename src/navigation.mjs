/** DOM-free history state machine. Browser integration is in app/browser-navigation.mjs. */
const copy=s=>({...s});
export class Navigation {
 constructor(initial){this.states=[copy(initial)];this.index=0;}
 get current(){return copy(this.states[this.index]);}
 get canBack(){return this.index>0;}
 get canForward(){return this.index<this.states.length-1;}
 update(patch){this.states[this.index]={...this.states[this.index],...patch};return this.current;}
 push(state){
  const cur=this.current;
  if(['query','entryId','sense','panel','indexPrefix','grammarTag'].every(k=>cur[k]===state[k]))return false;
  this.states.splice(this.index+1);this.states.push(copy(state));this.index++;return true;
 }
 goTo(i){if(!Number.isInteger(i)||i<0||i>=this.states.length)return null;this.index=i;return this.current;}
 back(){return this.goTo(this.index-1);}
 forward(){return this.goTo(this.index+1);}
}
