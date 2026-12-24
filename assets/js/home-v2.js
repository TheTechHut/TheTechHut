
/* V2 motion layer: progressive enhancement, no dependencies. */
(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 var track=document.getElementById('v2-signal-track');
 if(track&&!reduce){[].slice.call(track.children).forEach(function(item){var clone=item.cloneNode(true);clone.setAttribute('aria-hidden','true');track.appendChild(clone);});}
 if(reduce)return;
 var revealSelectors=[
   '.hero-grid > div:first-child','.hero .art','.pillar-grid > *',
   '.events .event-grid > *','.careers .career-grid > *',
   '.stories .story-grid > *','.knowledge .knowledge-grid > *',
   '.bottom-cta', '.voices > *'
 ];
 var revealNodes=[].slice.call(document.querySelectorAll(revealSelectors.join(',')));
 if('IntersectionObserver' in window){
   document.documentElement.classList.add('js-motion');
   revealNodes.forEach(function(node){node.setAttribute('data-v2-reveal','');});
   var observer=new IntersectionObserver(function(entries){
     entries.forEach(function(entry){
       if(entry.isIntersecting){
         entry.target.classList.add('v2-in-view');
         observer.unobserve(entry.target);
       }
     });
   },{threshold:0.01,rootMargin:'0px 0px 20px 0px'});
   revealNodes.forEach(function(node,i){
     node.style.transitionDelay=Math.min(i%4,3)*70+'ms';
     observer.observe(node);
   });
 }
 var lastScroll=0,scheduled=false;
 function scrollProgress(){
   var max=document.documentElement.scrollHeight-window.innerHeight;
   var progress=max>0?Math.min(1,Math.max(0,window.scrollY/max)):0;
   document.body.style.setProperty('--scroll-progress',progress);
   scheduled=false;
 }
 window.addEventListener('scroll',function(){
   if(!scheduled){scheduled=true;requestAnimationFrame(scrollProgress);}
 },{passive:true});
 scrollProgress();
 if(!window.matchMedia('(hover:hover) and (pointer:fine)').matches)return;
 document.querySelectorAll('.pillars .card,.events .feature,.story-card,.knowledge .article,.job-card').forEach(function(card){
   var frame=0;
   card.addEventListener('pointermove',function(e){
     if(frame)return;
     frame=requestAnimationFrame(function(){
       var r=card.getBoundingClientRect();
       var px=Math.min(1,Math.max(0,(e.clientX-r.left)/r.width));
       var py=Math.min(1,Math.max(0,(e.clientY-r.top)/r.height));
       card.style.setProperty('--spot-x',(px*100).toFixed(1)+'%');
       card.style.setProperty('--spot-y',(py*100).toFixed(1)+'%');
       if(card.classList.contains('card')){
         card.style.setProperty('--v2-rx',((.5-py)*4).toFixed(2)+'deg');
         card.style.setProperty('--v2-ry',((px-.5)*4).toFixed(2)+'deg');
       }
       frame=0;
     });
   },{passive:true});
   card.addEventListener('pointerleave',function(){
     if(frame){cancelAnimationFrame(frame);frame=0;}
     card.style.removeProperty('--v2-rx');
     card.style.removeProperty('--v2-ry');
     card.style.removeProperty('--spot-x');
     card.style.removeProperty('--spot-y');
   });
 });
})();
