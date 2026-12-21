/** DOM-free history state machine. Browser integration is in browser-navigation.ts. */
export interface NavigationState {
  query: string;
  entryId: number | null;
  sense: number;
  homonym?: string;
  panel: 'results' | 'article';
  listScroll: number;
  articleScroll: number;
  limit: number;
  indexPrefix: string | null;
  grammarTag: string | null;
}
const identityFields: (keyof NavigationState)[] = ['query','entryId','sense','homonym','panel','indexPrefix','grammarTag'];
const copy=(s: NavigationState)=>({...s});
export class Navigation {
 declare states: NavigationState[];
 declare index: number;
 constructor(initial: NavigationState){this.states=[copy(initial)];this.index=0;}
 get current(){return copy(this.states[this.index]);}
 get canBack(){return this.index>0;}
 get canForward(){return this.index<this.states.length-1;}
 update(patch: Partial<NavigationState>){this.states[this.index]={...this.states[this.index],...patch};return this.current;}
 push(state: NavigationState){
  const cur=this.current;
  if(identityFields.every(k=>cur[k]===state[k]))return false;
  this.states.splice(this.index+1);this.states.push(copy(state));this.index++;return true;
 }
 goTo(i: number){if(!Number.isInteger(i)||i<0||i>=this.states.length)return null;this.index=i;return this.current;}
 back(){return this.goTo(this.index-1);}
 forward(){return this.goTo(this.index+1);}
}
