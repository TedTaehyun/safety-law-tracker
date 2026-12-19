/* language switch, shared by both pages */
{
  const root=document.documentElement;
  const be=document.getElementById('b-en'),bk=document.getElementById('b-ko');
  const setLang=l=>{root.dataset.lang=l;root.lang=l;be.setAttribute('aria-pressed',l==='en');bk.setAttribute('aria-pressed',l==='ko');try{localStorage.setItem('lang',l)}catch(e){}};
  const swap=l=>{
    if(root.dataset.lang===l)return;
    setLang(l);
    if(matchMedia('(prefers-reduced-motion: reduce)').matches||!Element.prototype.animate)return;
    let k=0;
    document.querySelectorAll('.intro .wrap > div,.tabbar,[role=tabpanel]:not([hidden]) .cover .wrap,[role=tabpanel]:not([hidden]) .kpis,[role=tabpanel]:not([hidden]) .prize,[role=tabpanel]:not([hidden]) .split > *,#tracker .th,#tracker .funnel,#tracker .tm > *,.end .wrap > div').forEach(el=>{
      const r=el.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;
      el.animate([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:520,delay:k++*50,easing:'cubic-bezier(.2,.7,.2,1)',fill:'backwards'});
    });
  };
  be.addEventListener('click',()=>swap('en'));
  bk.addEventListener('click',()=>swap('ko'));
  let l='en';try{l=localStorage.getItem('lang')||'en'}catch(e){}
  setLang(l);
}
