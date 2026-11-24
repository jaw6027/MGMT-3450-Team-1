const menu=document.querySelector('.menu'),nav=document.querySelector('#nav');
function closeMenu(){menu.setAttribute('aria-expanded','false');nav.classList.remove('open')}
menu.addEventListener('click',()=>{const open=menu.getAttribute('aria-expanded')!=='true';menu.setAttribute('aria-expanded',String(open));nav.classList.toggle('open',open)});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',closeMenu));
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&nav.classList.contains('open')){closeMenu();menu.focus()}});
window.matchMedia('(min-width: 801px)').addEventListener('change',e=>{if(e.matches)closeMenu()});
document.querySelectorAll('[data-path]').forEach(el=>el.addEventListener('click',()=>{document.querySelector('#interest').value=el.dataset.path;if(el.tagName==='BUTTON'){document.querySelector('#contact').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});document.querySelector('#interest').focus({preventScroll:true})}}));
document.querySelector('#inquiry-form').addEventListener('submit',e=>{e.preventDefault();const form=e.currentTarget;if(!form.reportValidity())return;const data=new FormData(form);const status=document.querySelector('#form-status');document.querySelector('#form-message').textContent=`Thanks, ${data.get('name')}. This preview would route ${data.get('organization')}’s inquiry about ${String(data.get('interest')).toLowerCase()} to the team, with ${data.get('email')} as the reply address.`;status.hidden=false;status.focus()});
